export type Channel = 'manual' | 'chat' | 'mcp';

export type Ctx = {
  userId: number;
  userName: string;
  role: 'manager' | 'worker';
  channel: Channel;
  /** Câu lệnh gốc của người dùng (chat) — ghi vào AuditLog. */
  sourceText?: string;
};

export const systemCtx = (channel: Channel = 'manual'): Ctx => ({ userId: 0, userName: 'system', role: 'manager', channel });
