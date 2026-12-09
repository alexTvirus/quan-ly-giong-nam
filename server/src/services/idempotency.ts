import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { idempotencyKeys } from '../db/schema';

/** Cùng (scope, key) gửi lại => trả đúng kết quả lần đầu, không ghi thêm dòng nào. */
export class Idempotency {
  constructor(private db: Db) {}

  find<T>(scope: string, key?: string | null): T | null {
    if (!key) return null;
    const row = this.db.select().from(idempotencyKeys).where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key))).get();
    return row ? (JSON.parse(row.resultJson) as T) : null;
  }

  /** Gọi TRONG transaction của thao tác ghi để key và dữ liệu cùng commit / cùng rollback. */
  store(tx: Pick<Db, 'insert'>, scope: string, key: string | null | undefined, result: unknown) {
    if (!key) return;
    tx.insert(idempotencyKeys).values({ scope, key, resultJson: JSON.stringify(result), createdAt: new Date().toISOString() }).run();
  }
}
