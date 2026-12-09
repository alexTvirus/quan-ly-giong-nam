// Lớp HTTP duy nhất của frontend. Frontend chỉ gọi App Server — KHÔNG có API key LLM ở đây.
// Dev: '' (Vite proxy /api, /agent sang :3001). Prod 1 container: cùng origin. Tách riêng: VITE_API_BASE=https://...
const BASE = ((import.meta.env.VITE_API_BASE as string | undefined) || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

function authHeaders(): Record<string, string> {
  try {
    const token = localStorage.getItem('qlgn_token');
    if (token) return { authorization: `Bearer ${token}` };
    const uid = localStorage.getItem('qlgn_user_id'); // chỉ có tác dụng khi server AUTH_MODE=dev
    if (uid) return { 'x-user-id': uid };
  } catch { /* localStorage không dùng được */ }
  return {};
}

export async function api<T>(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...authHeaders(), ...extraHeaders },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Không kết nối được máy chủ. Kiểm tra lại mạng hoặc App Server.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'ERROR', e.message ?? 'Máy chủ trả lỗi.', e.details);
  }
  return json as T;
}

export const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : 'Đã có lỗi xảy ra.');
