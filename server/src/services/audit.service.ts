import { desc } from 'drizzle-orm';
import type { Db } from '../db/client';
import { auditLogs } from '../db/schema';
import { AppError } from './errors';
import type { Ctx } from './context';

export class AuditService {
  constructor(private db: Db) {}

  /** Ghi 1 dòng. Không bao giờ làm hỏng thao tác chính. */
  record(ctx: Ctx, action: string, input: unknown, result: unknown, ok: boolean) {
    try {
      this.db.insert(auditLogs).values({
        userId: ctx.userId || null,
        channel: ctx.channel,
        action,
        input: JSON.stringify(input ?? null),
        result: JSON.stringify(result ?? null),
        ok,
        sourceText: ctx.sourceText ?? '',
        createdAt: new Date().toISOString(),
      }).run();
    } catch (e) {
      console.error('[audit] ghi log thất bại', e);
    }
  }

  /** Chạy fn rồi ghi audit cả khi thành công lẫn khi bị chặn. */
  async wrap<T>(ctx: Ctx, action: string, input: unknown, fn: () => Promise<T> | T): Promise<T> {
    try {
      const out = await fn();
      this.record(ctx, action, input, out, true);
      return out;
    } catch (e) {
      this.record(ctx, action, input, e instanceof AppError ? { code: e.code, message: e.message } : { message: String(e) }, false);
      throw e;
    }
  }

  list(limit = 100) {
    return this.db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(Math.min(limit, 500)).all().map((r) => ({
      ...r,
      input: safeParse(r.input),
      result: safeParse(r.result),
    }));
  }
}

function safeParse(s: string) {
  try { return JSON.parse(s); } catch { return s; }
}
