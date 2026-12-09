import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import type { Config } from '../config';

/** Ngữ cảnh gắn vào mỗi lần gọi LLM để log biết đó là câu chat nào, bước nào (router / execute). */
export const llmLogContext = new AsyncLocalStorage<{ conversationId?: string; stage?: string }>();

type LlmCfg = Config['llm'];

const SECRET_KEYS = /^(authorization|api[-_]?key|x-api-key)$/i;

function truncate(s: string, max: number) {
  return s.length > max ? `${s.slice(0, max)}…[cắt, tổng ${s.length} ký tự]` : s;
}

/** Tóm tắt request (chế độ basic): không lộ nội dung hội thoại. */
function summarizeRequest(body: any) {
  if (!body || typeof body !== 'object') return {};
  return {
    model: body.model ?? '(không gửi)',
    messages: Array.isArray(body.messages) ? body.messages.length : undefined,
    tools: Array.isArray(body.tools) ? body.tools.map((t: any) => t?.function?.name) : undefined,
    tool_choice: body.tool_choice,
  };
}
function summarizeResponse(body: any) {
  if (!body || typeof body !== 'object') return {};
  const msg = body.choices?.[0]?.message;
  return {
    model: body.model,
    finish_reason: body.choices?.[0]?.finish_reason,
    tool_calls: msg?.tool_calls?.map((c: any) => c.function?.name),
    text_chars: typeof msg?.content === 'string' ? msg.content.length : 0,
    usage: body.usage,
    error: body.error,
  };
}

function write(cfg: LlmCfg, entry: Record<string, unknown>) {
  const line = JSON.stringify(entry);
  console.log(`[llm] ${line}`);
  if (cfg.logFile) {
    try {
      fs.mkdirSync(path.dirname(path.resolve(cfg.logFile)), { recursive: true });
      fs.appendFileSync(cfg.logFile, line + '\n');
    } catch (e) {
      console.error('[llm] không ghi được file log:', e);
    }
  }
}

/**
 * Bọc fetch của AI SDK — điểm DUY NHẤT thấy toàn bộ request/response gửi tới LLM.
 *  - LLM_OMIT_MODEL / LLM_MODEL rỗng: xoá trường `model` khỏi body (endpoint tự quyết định model).
 *  - LLM_LOG=basic|full: ghi log request/response (không bao giờ ghi header, nên không lộ API key).
 * Muốn đổi cách gọi LLM (thêm header, sửa body, đổi URL, đổi cách đọc response) thì sửa ở đây.
 */
export function makeLlmFetch(cfg: LlmCfg, baseFetch: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    // ---- 1) KIỂM SOÁT HEADER ----
    const headers = new Headers(init?.headers);
    if (cfg.auth === 'none') headers.delete('authorization');
    else if (cfg.auth.startsWith('header:')) {
      const name = cfg.auth.slice(7).trim();
      const bearer = headers.get('authorization');
      headers.delete('authorization');
      if (name && bearer) headers.set(name, bearer.replace(/^Bearer\s+/i, ''));
    }
    for (const [k, v] of Object.entries(cfg.headers)) headers.set(k, String(v));

    // ---- 2) KIỂM SOÁT BODY ----
    let bodyObj: any;
    let body = init?.body;
    if (typeof body === 'string') {
      try { bodyObj = JSON.parse(body); } catch { /* không phải JSON thì để nguyên */ }
      if (bodyObj && typeof bodyObj === 'object') {
        if (cfg.omitModel) delete bodyObj.model;
        for (const f of cfg.bodyOmit) delete bodyObj[f];
        Object.assign(bodyObj, cfg.bodyExtra);
        body = JSON.stringify(bodyObj);
      }
    }
    const nextInit: RequestInit = { ...init, headers, body };

    if (cfg.log === 'off') return baseFetch(input, nextInit);

    const ctx = llmLogContext.getStore() ?? {};
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const started = Date.now();
    const base = { ts: new Date().toISOString(), conversation_id: ctx.conversationId, stage: ctx.stage, method: init?.method ?? 'GET', url };
    const max = cfg.logMaxChars;
    // Log đúng những gì THỰC SỰ gửi đi. Chỉ ghi TÊN header (không ghi giá trị) nên không lộ API key.
    write(cfg, {
      ...base, dir: 'request', header_names: [...headers.keys()].sort(),
      ...(cfg.log === 'full' ? { body: truncate(JSON.stringify(bodyObj ?? body ?? null), max) } : { summary: summarizeRequest(bodyObj) }),
    });
    try {
      const res = await baseFetch(input, nextInit);
      const text = await res.clone().text();
      let parsed: any;
      try { parsed = JSON.parse(text); } catch { /* không phải JSON */ }
      write(cfg, {
        ...base, dir: 'response', status: res.status, ms: Date.now() - started,
        ...(cfg.log === 'full' ? { body: truncate(text, max) } : { summary: summarizeResponse(parsed) }),
        // Lỗi (4xx/5xx) luôn kèm đoạn đầu body để biết gateway phàn nàn gì (vd 415 Unsupported Media Type).
        ...(!res.ok && cfg.log !== 'full' ? { error_body: truncate(text, 500) } : {}),
      });
      return res;
    } catch (e) {
      write(cfg, { ...base, dir: 'error', ms: Date.now() - started, error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  };
}

export { SECRET_KEYS };
