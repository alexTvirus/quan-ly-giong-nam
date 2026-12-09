import 'dotenv/config';

function num(v: string | undefined, d: number) {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== '' ? n : d;
}

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const apiKey = env.LLM_API_KEY ?? '';
  const providerSetting = (env.LLM_PROVIDER ?? 'auto') as 'auto' | 'llm' | 'rule';
  const authNone = (env.LLM_AUTH ?? 'bearer') === 'none';
  const json = (v: string | undefined, name: string): Record<string, any> => {
    if (!v || !v.trim()) return {};
    try { const o = JSON.parse(v); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { /* rơi xuống lỗi bên dưới */ }
    throw new Error(`${name} phải là 1 object JSON, ví dụ {"x-team":"abc"}`);
  };
  return {
    port: num(env.PORT, 3001),
    host: env.HOST ?? '0.0.0.0',
    tz: env.TZ_NAME ?? 'Asia/Ho_Chi_Minh',
    databaseUrl: env.DATABASE_URL || './data/app.db',
    corsOrigin: (env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    authMode: (env.AUTH_MODE ?? 'dev') as 'dev' | 'token',
    llm: {
      baseUrl: env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
      apiKey,
      // LLM_MODEL để TRỐNG hoặc LLM_OMIT_MODEL=true => không gửi trường `model` trong request.
      model: env.LLM_MODEL ?? 'gpt-4o-mini',
      omitModel: env.LLM_OMIT_MODEL === 'true' || (env.LLM_MODEL !== undefined && env.LLM_MODEL.trim() === ''),
      log: (['off', 'basic', 'full'].includes(env.LLM_LOG ?? '') ? env.LLM_LOG : 'off') as 'off' | 'basic' | 'full',
      logFile: env.LLM_LOG_FILE ?? '',
      logMaxChars: num(env.LLM_LOG_MAX_CHARS, 20000),
      maxRetries: num(env.LLM_MAX_RETRIES, 2),
      timeoutMs: num(env.LLM_TIMEOUT_MS, 30000),
      // auto: có API key, hoặc không dùng key (LLM_AUTH=none) nhưng đã khai báo LLM_BASE_URL => dùng LLM thật
      provider: (providerSetting === 'auto' ? (apiKey || (authNone && env.LLM_BASE_URL) ? 'llm' : 'rule') : providerSetting) as 'llm' | 'rule',
      // Kiểm soát request: bearer (mặc định) | none (KHÔNG gửi Authorization) | header:<Tên> (gửi key ở header khác, vd header:x-api-key)
      // native = tool calling của API; json = KHÔNG gửi tools, model trả chữ/JSON, backend tự phân tích (cho model nhỏ/local);
      // auto = thử native, nếu model không gọi được tool thì tự chuyển sang json (nhớ lựa chọn trong suốt phiên chạy)
      toolMode: (['native', 'json'].includes(env.LLM_TOOL_MODE ?? '') ? env.LLM_TOOL_MODE : 'auto') as 'auto' | 'native' | 'json',
      auth: env.LLM_AUTH ?? 'bearer',
      headers: json(env.LLM_HEADERS, 'LLM_HEADERS') as Record<string, string>,
      bodyOmit: (env.LLM_BODY_OMIT ?? '').split(',').map((x) => x.trim()).filter(Boolean),
      bodyExtra: json(env.LLM_BODY_EXTRA, 'LLM_BODY_EXTRA'),
    },
    agent: {
      rateLimitMax: num(env.AGENT_RATE_LIMIT_MAX, 20),
      rateLimitWindow: env.AGENT_RATE_LIMIT_WINDOW ?? '1 minute',
    },
    staticDir: env.STATIC_DIR ?? '',
    // Địa chỉ web để Agent/MCP trả link tuyệt đối tới lô, vd https://giong.example.com. Trống = link tương đối (#/kho/<mã lô>).
    appBaseUrl: (env.APP_BASE_URL ?? '').replace(/\/$/, ''),
  };
}
