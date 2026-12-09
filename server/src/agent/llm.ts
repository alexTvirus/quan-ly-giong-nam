import { createOpenAI } from '@ai-sdk/openai';
import { generateText, stepCountIs, tool } from 'ai';
import { z } from 'zod';
import type { Config } from '../config';
import { TOOLS, type ToolName } from '../tools';
import { llmLogContext, makeLlmFetch } from './llmLog';
import { EXEC_JSON_PROTOCOL, EXEC_SYSTEM, ROUTER_SYSTEM, ROUTER_SYSTEM_TEXT } from './prompts';
import { agentShape, isValidSelection, LARGE_GROUPS, SMALL_GROUPS, TOOL_TREE, type GroupSel, type LargeGroup, type SmallGroup } from './toolTree';

export type ChatMsg = { role: 'user' | 'assistant'; content: string };
export type UsageSink = (stage: 'router' | 'execute', model: string, inputTokens: number, outputTokens: number) => void;

export type RouteInput = { history: ChatMsg[]; message: string; current: GroupSel | null; today: string };
export type ExecInput = {
  group: GroupSel;
  tools: ToolName[];
  history: ChatMsg[];
  message: string;
  today: string;
  user: { name: string; role: string };
  /** Trạng thái slot hiện tại dạng chữ — phần ĐỘNG, đặt cuối prompt. */
  slotsContext: string;
  /** Lệnh ghi đang điền dở (nếu có) để provider luật hiểu câu trả lời cụt như "30 ký". */
  ongoing: { tool: ToolName; args: Record<string, any> } | null;
  runRead: (name: ToolName, args: any) => Promise<unknown>;
};
export type ExecOutput =
  | { kind: 'text'; text: string }
  | { kind: 'write'; tool: ToolName; args: Record<string, any>; text?: string };

export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  route(input: RouteInput, usage: UsageSink): Promise<GroupSel | null>;
  execute(input: ExecInput, usage: UsageSink): Promise<ExecOutput>;
}

// ---------- phân tích response dạng chữ (chế độ json) ----------

/** Lấy nhóm từ câu trả lời tự do của model: tìm tên nhóm nhỏ xuất hiện sớm nhất. */
export function parseGroupText(text: string): GroupSel | null {
  const t = text.toLowerCase();
  let best: { idx: number; small: SmallGroup } | null = null;
  for (const small of SMALL_GROUPS) {
    const idx = t.search(new RegExp(`(^|[^a-z_])${small}([^a-z_]|$)`));
    if (idx >= 0 && (!best || idx < best.idx)) best = { idx, small };
  }
  if (best) {
    const large = LARGE_GROUPS.find((l) => best!.small in TOOL_TREE[l].groups)!;
    return { large_group: large, small_group: best.small } as GroupSel;
  }
  // model chỉ nói nhóm lớn: chấp nhận nếu nhóm đó chỉ có 1 nhóm nhỏ
  for (const l of LARGE_GROUPS) {
    const smalls = Object.keys(TOOL_TREE[l].groups);
    if (new RegExp(`(^|[^a-z_])${l}([^a-z_]|$)`).test(t) && smalls.length === 1) return { large_group: l as LargeGroup, small_group: smalls[0] } as GroupSel;
  }
  return null;
}

/** Tìm đối tượng JSON đầu tiên trong văn bản (chịu được ```json … ``` và chữ thừa). */
export function extractJsonObject(text: string): any | null {
  const s = text.replace(/```(?:json)?/gi, '');
  for (let start = s.indexOf('{'); start >= 0; start = s.indexOf('{', start + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { return JSON.parse(s.slice(start, i + 1)); } catch { break; }
      }
    }
  }
  return null;
}

function toolsDoc(names: ToolName[]): string {
  return names.map((n) => {
    const schema: any = z.toJSONSchema(z.object(agentShape(n)));
    const props = Object.entries(schema.properties ?? {}).map(([k, v]: [string, any]) => `${k}: ${v.type ?? 'string'}${v.enum ? ` (${v.enum.join('|')})` : ''}${v.description ? ` — ${v.description}` : ''}`);
    return `- ${n}: ${TOOLS[n].description}\n  args: ${props.length ? props.join('; ') : '(không có)'}`;
  }).join('\n');
}

const isNativeUnsupported = (e: any) => {
  const msg = String(e?.message ?? '');
  return /did not contain a call|no such tool|tool|function/i.test(msg) && !/ECONNREFUSED|fetch failed|timeout|abort/i.test(msg)
    || [400, 422, 501].includes(e?.statusCode ?? e?.status);
};

/** LLM thật: 1 endpoint tương thích OpenAI, cấu hình qua LLM_BASE_URL / LLM_API_KEY / LLM_MODEL. */
export class AiSdkProvider implements LlmProvider {
  readonly name = 'llm';
  readonly model: string;
  private lm;
  private opts: { maxRetries: number; timeoutMs: number };
  private mode: 'auto' | 'native' | 'json';
  constructor(cfg: Config['llm']) {
    this.opts = { maxRetries: cfg.maxRetries, timeoutMs: cfg.timeoutMs };
    this.mode = cfg.toolMode;
    const provider = createOpenAI({ baseURL: cfg.baseUrl, apiKey: cfg.apiKey || 'unused', fetch: makeLlmFetch(cfg) }); // SDK bắt buộc có apiKey; makeLlmFetch quyết định header thật sự gửi đi
    this.model = cfg.omitModel ? 'default' : cfg.model;
    this.lm = provider.chat(cfg.model || 'default');
  }

  private track(stage: 'router' | 'execute', usage: UsageSink, u: any) {
    usage(stage, this.model, Number(u?.inputTokens ?? u?.promptTokens ?? 0) || 0, Number(u?.outputTokens ?? u?.completionTokens ?? 0) || 0);
  }
  private common() {
    return { maxRetries: this.opts.maxRetries, abortSignal: AbortSignal.timeout(this.opts.timeoutMs) };
  }
  private stage<T>(stage: string, fn: () => Promise<T>) {
    return llmLogContext.run({ ...llmLogContext.getStore(), stage }, fn);
  }
  /** Chạy native; nếu model không hỗ trợ tool (mode auto) thì chuyển sang json và nhớ lại. */
  private async withMode<T>(native: () => Promise<T>, json: () => Promise<T>): Promise<T> {
    if (this.mode === 'json') return json();
    if (this.mode === 'native') return native();
    try { return await native(); } catch (e) {
      if (!isNativeUnsupported(e)) throw e;
      console.warn('[llm] model không hỗ trợ tool calling, chuyển sang chế độ json:', (e as Error).message);
      this.mode = 'json';
      return json();
    }
  }

  // ---------- Router ----------
  async route(i: RouteInput, usage: UsageSink): Promise<GroupSel | null> {
    const hist = i.history.slice(-4).map((m) => `${m.role === 'user' ? 'Người dùng' : 'Trợ lý'}: ${m.content.slice(0, 200)}`).join('\n');
    const userContent = `Nhóm hiện tại: ${i.current ? `${i.current.large_group}/${i.current.small_group}` : 'chưa có'}\nLịch sử rút gọn:\n${hist || '(trống)'}\n\nTin nhắn mới: <user>${i.message}</user>`;
    return this.withMode(async () => {
      const select_group = tool({
        description: 'Chọn nhóm tool cần dùng cho tin nhắn này.',
        inputSchema: z.object({
          large_group: z.enum(['none', ...LARGE_GROUPS] as unknown as [string, ...string[]]),
          small_group: z.enum(['none', ...SMALL_GROUPS] as unknown as [string, ...string[]]),
        }),
      });
      const res = await this.stage('router', () => generateText({
        model: this.lm, system: ROUTER_SYSTEM, messages: [{ role: 'user', content: userContent }],
        tools: { select_group }, toolChoice: { type: 'tool', toolName: 'select_group' }, ...this.common(),
      }));
      this.track('router', usage, (res as any).totalUsage ?? res.usage);
      const sel = (res.toolCalls?.[0] as any)?.input;
      return sel && isValidSelection(sel) ? sel : null;
    }, async () => {
      const res = await this.stage('router', () => generateText({
        model: this.lm, system: ROUTER_SYSTEM_TEXT(SMALL_GROUPS), messages: [{ role: 'user', content: userContent }], ...this.common(),
      }));
      this.track('router', usage, (res as any).totalUsage ?? res.usage);
      return parseGroupText(res.text ?? '');
    });
  }

  // ---------- Thực thi ----------
  private context(i: ExecInput) {
    return `[Ngữ cảnh]\nHôm nay: ${i.today}\nNgười dùng: ${i.user.name} (${i.user.role})\nTrạng thái các trường đang thu thập:\n${i.slotsContext || '(chưa có lệnh ghi nào đang điền)'}`;
  }

  async execute(i: ExecInput, usage: UsageSink): Promise<ExecOutput> {
    return this.withMode(() => this.executeNative(i, usage), () => this.executeJson(i, usage));
  }

  private async executeNative(i: ExecInput, usage: UsageSink): Promise<ExecOutput> {
    const tools: Record<string, any> = {};
    for (const name of i.tools) {
      const def = TOOLS[name];
      const inputSchema = z.object(agentShape(name));
      tools[name] = def.write
        ? tool({ description: def.description, inputSchema }) // không có execute: vòng lặp dừng, backend tự xử lý
        : tool({ description: def.description, inputSchema, execute: async (args: any) => i.runRead(name, args) });
    }
    const res = await this.stage('execute', () => generateText({
      model: this.lm, system: EXEC_SYSTEM, tools, stopWhen: stepCountIs(5), ...this.common(),
      messages: [
        ...i.history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: `${this.context(i)}\n\n[Tin nhắn]\n<user>${i.message}</user>` },
      ],
    }));
    this.track('execute', usage, (res as any).totalUsage ?? res.usage);
    for (const step of (res as any).steps ?? []) {
      for (const c of step.toolCalls ?? []) {
        if (TOOLS[c.toolName as ToolName]?.write) return { kind: 'write', tool: c.toolName, args: c.input ?? {}, text: res.text || undefined };
      }
    }
    return { kind: 'text', text: res.text?.trim() || 'Mình chưa rõ ý bạn, bạn nói lại giúp mình nhé.' };
  }

  /** Không dùng tool calling của API: model trả {"tool","args"} hoặc {"reply"} dạng chữ, backend tự chạy vòng lặp. */
  private async executeJson(i: ExecInput, usage: UsageSink): Promise<ExecOutput> {
    const system = EXEC_SYSTEM + EXEC_JSON_PROTOCOL(toolsDoc(i.tools));
    const msgs: { role: 'user' | 'assistant'; content: string }[] = [
      ...i.history.slice(-8),
      { role: 'user', content: `${this.context(i)}\n\n[Tin nhắn]\n<user>${i.message}</user>` },
    ];
    for (let step = 0; step < 4; step++) {
      const res = await this.stage('execute', () => generateText({ model: this.lm, system, messages: msgs, ...this.common() }));
      this.track('execute', usage, (res as any).totalUsage ?? res.usage);
      const text = (res.text ?? '').trim();
      const obj = extractJsonObject(text);
      if (!obj) return { kind: 'text', text: text || 'Mình chưa rõ ý bạn, bạn nói lại giúp mình nhé.' };
      if (typeof obj.reply === 'string') return { kind: 'text', text: obj.reply };
      const name = obj.tool as ToolName;
      if (!i.tools.includes(name)) {
        msgs.push({ role: 'assistant', content: text }, { role: 'user', content: `Tool "${obj.tool}" không có trong danh sách. Chỉ dùng: ${i.tools.join(', ')}. Trả lại 1 JSON.` });
        continue;
      }
      const args = obj.args && typeof obj.args === 'object' ? obj.args : {};
      if (TOOLS[name].write) return { kind: 'write', tool: name, args };
      const out = await i.runRead(name, args);
      msgs.push({ role: 'assistant', content: text }, { role: 'user', content: `[Kết quả tool ${name}]\n${JSON.stringify(out).slice(0, 6000)}\nGiờ trả lời người dùng bằng {"reply":"..."} (hoặc gọi tool khác).` });
    }
    return { kind: 'text', text: 'Mình chưa xử lý xong yêu cầu này, bạn nói rõ hơn giúp mình nhé.' };
  }
}
