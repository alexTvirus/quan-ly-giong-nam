import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { allocations, batches, strains } from '../db/schema';
import { addDaysISO, type Clock } from '../domain/dates';
import { readinessOf, stockOf, type AllocStatus, type Readiness } from '../domain/inventory';
import { removeDiacritics } from '../domain/text';
import { AppError, invalid, notFound, rule } from './errors';
import type { Ctx } from './context';
import type { AuditService } from './audit.service';
import type { Idempotency } from './idempotency';
import {
  batchFilter, cancelBatchInput, createBatchInput, parseOrThrow, splitBatchInput, updateBatchInput,
  type BatchFilter,
} from './schemas';

export type BatchDto = {
  id: number; code: string; strain_id: number; strain_name: string; strain_code: string;
  total_kg: number; quantity: number; production_date: string; ready_date: string | null;
  planter: string; note: string; status: 'ACTIVE' | 'CANCELLED'; cancel_reason: string;
  sold: number; reserved: number; stock: number; readiness: Readiness; link: string;
  created_by: number | null; created_at: string; updated_at: string;
};
export type AllocationDto = {
  id: number; batch_id: number; batch_code: string; customer: string; quantity: number; status: AllocStatus;
  order_date: string; pickup_date: string; sold_date: string; note: string; created_by: number | null; created_at: string;
};
export type BatchDetailDto = BatchDto & { allocations: AllocationDto[] };

const CODE_RE = /^\d{8}-\d{2}$/;

export class BatchService {
  constructor(private db: Db, private clock: Clock, private audit: AuditService, private idem: Idempotency, private appBaseUrl = '') {}

  /** Link tới vị trí lô trong web. Web đọc #/kho/<mã lô> để mở thẳng chi tiết lô. */
  linkOf(code: string) { return `${this.appBaseUrl}/#/kho/${code}`; }

  // ---------- đọc ----------
  private sums(batchIds: number[]) {
    const map = new Map<number, { sold: number; reserved: number }>();
    if (!batchIds.length) return map;
    const rows = this.db
      .select({ batchId: allocations.batchId, status: allocations.status, total: sql<number>`coalesce(sum(${allocations.quantity}),0)` })
      .from(allocations).where(inArray(allocations.batchId, batchIds)).groupBy(allocations.batchId, allocations.status).all();
    for (const r of rows) {
      const cur = map.get(r.batchId) ?? { sold: 0, reserved: 0 };
      if (r.status === 'DA_BAN') cur.sold += r.total;
      if (r.status === 'DAT_TRUOC') cur.reserved += r.total;
      map.set(r.batchId, cur);
    }
    return map;
  }

  private toDtos(rows: { b: typeof batches.$inferSelect; strainName: string; strainCode: string }[]): BatchDto[] {
    const today = this.clock();
    const sums = this.sums(rows.map((r) => r.b.id));
    return rows.map(({ b, strainName, strainCode }) => {
      const s = sums.get(b.id) ?? { sold: 0, reserved: 0 };
      const stock = stockOf(b, s.sold, s.reserved);
      return {
        id: b.id, code: b.code, strain_id: b.strainId, strain_name: strainName, strain_code: strainCode, total_kg: b.totalKg, quantity: b.quantity,
        production_date: b.productionDate, ready_date: b.readyDate, planter: b.planter, note: b.note, status: b.status,
        cancel_reason: b.cancelReason, sold: s.sold, reserved: s.reserved, stock, readiness: readinessOf(b, stock), link: this.linkOf(b.code),
        created_by: b.createdBy, created_at: b.createdAt, updated_at: b.updatedAt,
      };
    });
  }

  private rowsQuery() {
    return this.db.select({ b: batches, strainName: strains.name, strainCode: strains.code }).from(batches).innerJoin(strains, eq(strains.id, batches.strainId));
  }

  private allocDto(a: typeof allocations.$inferSelect, code: string): AllocationDto {
    return {
      id: a.id, batch_id: a.batchId, batch_code: code, customer: a.customer, quantity: a.quantity, status: a.status,
      order_date: a.orderDate, pickup_date: a.pickupDate, sold_date: a.soldDate, note: a.note, created_by: a.createdBy, created_at: a.createdAt,
    };
  }

  async list(rawFilter: unknown = {}): Promise<BatchDto[]> {
    const f: BatchFilter = parseOrThrow(batchFilter, rawFilter);
    let list = this.toDtos(this.rowsQuery().all());
    if (f.strain_id) list = list.filter((b) => b.strain_id === f.strain_id);
    if (f.status) list = list.filter((b) => b.readiness === f.status);
    if (f.from) list = list.filter((b) => b.production_date >= f.from!);
    if (f.to) list = list.filter((b) => b.production_date <= f.to!);
    if (f.include_cancelled === false) list = list.filter((b) => b.status !== 'CANCELLED' || f.status === 'CANCELLED');
    if (f.pickup_from || f.pickup_to) {
      const hasPickup = new Set(
        this.db.select().from(allocations).all()
          .filter((a) => a.status === 'DAT_TRUOC' && !!a.pickupDate && (!f.pickup_from || a.pickupDate >= f.pickup_from) && (!f.pickup_to || a.pickupDate <= f.pickup_to))
          .map((a) => a.batchId),
      );
      list = list.filter((b) => hasPickup.has(b.id));
    }
    if (f.q) {
      const q = removeDiacritics(f.q);
      const custMatch = new Set(
        this.db.select({ id: allocations.batchId, c: allocations.customer }).from(allocations).all()
          .filter((a) => removeDiacritics(a.c).includes(q)).map((a) => a.id),
      );
      list = list.filter((b) => removeDiacritics(b.code + ' ' + b.strain_name).includes(q) || custMatch.has(b.id));
    }
    return list.sort((a, b) => b.production_date.localeCompare(a.production_date) || b.code.localeCompare(a.code));
  }

  /** id số hoặc mã lô dạng 20261201-01. */
  private resolve(idOrCode: string | number) {
    const s = String(idOrCode).trim();
    const where = CODE_RE.test(s) ? eq(batches.code, s) : /^\d+$/.test(s) ? eq(batches.id, Number(s)) : null;
    if (!where) throw invalid('Mã lô không hợp lệ (dạng 20261201-01 hoặc id số).');
    const row = this.rowsQuery().where(where).get();
    if (!row) throw notFound('lô giống');
    return row;
  }

  async get(idOrCode: string | number): Promise<BatchDetailDto> {
    const row = this.resolve(idOrCode);
    const [dto] = this.toDtos([row]);
    const allocs = this.db.select().from(allocations).where(eq(allocations.batchId, row.b.id)).all()
      .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.id - a.id).map((a) => this.allocDto(a, row.b.code));
    return { ...dto, allocations: allocs };
  }

  async listAllocations(): Promise<AllocationDto[]> {
    const codes = new Map(this.db.select({ id: batches.id, code: batches.code }).from(batches).all().map((b) => [b.id, b.code]));
    return this.db.select().from(allocations).all().map((a) => this.allocDto(a, codes.get(a.batchId) ?? '?'));
  }

  // ---------- ghi ----------
  private nextCode(tx: Pick<Db, 'select'>, productionDate: string) {
    const prefix = productionDate.replaceAll('-', '');
    const used = new Set(tx.select({ c: batches.code }).from(batches).all().map((r) => r.c));
    for (let n = 1; n < 100; n++) {
      const code = `${prefix}-${String(n).padStart(2, '0')}`;
      if (!used.has(code)) return code;
    }
    throw rule(`Ngày ${productionDate} đã có quá 99 lô.`);
  }

  async create(raw: unknown, ctx: Ctx, idempotencyKey?: string | null): Promise<BatchDetailDto & { idempotent_replay?: boolean }> {
    return this.audit.wrap(ctx, 'batch.create', raw, async () => {
      const replay = this.idem.find<{ id: number }>('batch.create', idempotencyKey);
      if (replay) return { ...(await this.get(replay.id)), idempotent_replay: true };

      const input = parseOrThrow(createBatchInput, raw);
      const today = this.clock();
      const strain = this.db.select().from(strains).where(eq(strains.id, input.strain_id)).get();
      if (!strain) throw notFound(`loại giống id=${input.strain_id}`);
      if (input.production_date > today) throw rule('Ngày cấy không được ở tương lai.');
      const quantity = input.quantity ?? Math.max(1, Math.round(input.total_kg)); // 1 kg = 1 bịch
      // Ngày sẵn bán KHÔNG tự tính: người cấy nhập tay sau, mặc định null.
      const readyDate = input.ready_date ?? null;
      if (readyDate && readyDate < input.production_date) throw rule('Ngày sẵn sàng bán không được trước ngày cấy.');

      const id = this.db.transaction((tx) => {
        const now = new Date().toISOString();
        const code = this.nextCode(tx, input.production_date);
        const row = tx.insert(batches).values({
          code, strainId: strain.id, totalKg: input.total_kg, quantity, productionDate: input.production_date, readyDate,
          planter: input.planter || ctx.userName, note: input.note ?? '', createdBy: ctx.userId || null, createdAt: now, updatedAt: now,
        }).returning().get();
        this.idem.store(tx, 'batch.create', idempotencyKey, { id: row.id });
        return row.id;
      });
      const detail = await this.get(id);
      return detail;
    });
  }

  async update(idOrCode: string | number, raw: unknown, ctx: Ctx): Promise<BatchDetailDto> {
    return this.audit.wrap(ctx, 'batch.update', { id: idOrCode, ...(raw as object) }, async () => {
      const input = parseOrThrow(updateBatchInput, raw);
      const cur = this.resolve(idOrCode);
      if (cur.b.status === 'CANCELLED') throw rule('Lô đã hủy không sửa được.');
      const today = this.clock();
      const sums = this.sums([cur.b.id]).get(cur.b.id) ?? { sold: 0, reserved: 0 };
      const quantity = input.quantity ?? (input.total_kg && !cur.b.quantity ? Math.round(input.total_kg) : cur.b.quantity);
      if (quantity < sums.sold + sums.reserved) {
        throw rule('Không thể giảm tổng bịch xuống dưới số đã bán + đã đặt.', { sold: sums.sold, reserved: sums.reserved });
      }
      const strainRow = this.db.select().from(strains).where(eq(strains.id, input.strain_id ?? cur.b.strainId)).get();
      if (!strainRow) throw notFound('loại giống');
      const productionDate = input.production_date ?? cur.b.productionDate;
      if (productionDate > today) throw rule('Ngày cấy không được ở tương lai.');
      // undefined = giữ nguyên; null hoặc "" = xóa ngày sẵn bán; có giá trị = nhập tay.
      const readyDate = input.ready_date === undefined ? cur.b.readyDate : input.ready_date || null;
      if (readyDate && readyDate < productionDate) throw rule('Ngày sẵn sàng bán không được trước ngày cấy.');
      this.db.update(batches).set({
        strainId: input.strain_id ?? cur.b.strainId, totalKg: input.total_kg ?? cur.b.totalKg, quantity, productionDate, readyDate,
        planter: input.planter ?? cur.b.planter, note: input.note ?? cur.b.note, updatedAt: new Date().toISOString(),
      }).where(eq(batches.id, cur.b.id)).run();
      return this.get(cur.b.id);
    });
  }

  /** "Chia lô": đặt trước (RESERVE) hoặc bán trực tiếp (SELL) một phần của lô cho 1 người. */
  async split(idOrCode: string | number, raw: unknown, ctx: Ctx, idempotencyKey?: string | null): Promise<AllocationDto & { batch: BatchDto; idempotent_replay?: boolean }> {
    return this.audit.wrap(ctx, 'batch.split', { id: idOrCode, ...(raw as object) }, async () => {
      const replay = this.idem.find<{ allocation_id: number }>('batch.split', idempotencyKey);
      if (replay) {
        const a = this.allocOrThrow(replay.allocation_id);
        const row = this.resolve(a.batchId);
        return { ...this.allocDto(a, row.b.code), batch: this.toDtos([row])[0], idempotent_replay: true };
      }

      const input = parseOrThrow(splitBatchInput, raw);
      const cur = this.resolve(idOrCode);
      if (cur.b.status === 'CANCELLED') throw rule(`Lô ${cur.b.code} đã hủy, không chia được.`);
      const today = this.clock();
      const [dto] = this.toDtos([cur]);
      if (input.quantity > dto.stock) {
        const others = this.toDtos(this.rowsQuery().where(and(eq(batches.strainId, cur.b.strainId))).all())
          .filter((b) => b.id !== cur.b.id && b.stock > 0).map((b) => ({ code: b.code, stock: b.stock }));
        throw rule(`Không đủ tồn kho. Lô ${cur.b.code} chỉ còn ${dto.stock} bịch.`, { stock: dto.stock, requested: input.quantity, same_strain_batches: others });
      }
      const pickup = input.mode === 'RESERVE' ? (input.pickup_date ?? addDaysISO(today, 5)) : '';
      if (input.mode === 'RESERVE' && pickup < today) throw rule('Ngày hẹn lấy không được ở quá khứ.');

      const result = this.db.transaction((tx) => {
        const now = new Date().toISOString();
        const a = tx.insert(allocations).values({
          batchId: cur.b.id, customer: input.customer, quantity: input.quantity,
          status: input.mode === 'RESERVE' ? 'DAT_TRUOC' : 'DA_BAN', orderDate: today, pickupDate: pickup,
          soldDate: input.mode === 'SELL' ? today : '', note: input.note ?? '', createdBy: ctx.userId || null, createdAt: now, updatedAt: now,
        }).returning().get();
        this.idem.store(tx, 'batch.split', idempotencyKey, { allocation_id: a.id });
        return this.allocDto(a, cur.b.code);
      });
      const [fresh] = this.toDtos([this.resolve(cur.b.id)]);
      return { ...result, batch: fresh };
    });
  }

  async cancel(idOrCode: string | number, raw: unknown, ctx: Ctx): Promise<BatchDetailDto & { cancelled_allocations: number }> {
    return this.audit.wrap(ctx, 'batch.cancel', { id: idOrCode, ...(raw as object) }, async () => {
      if (ctx.role !== 'manager') throw new AppError('FORBIDDEN', 'Chỉ quản lý mới được hủy lô.');
      const input = parseOrThrow(cancelBatchInput, raw ?? {});
      const cur = this.resolve(idOrCode);
      if (cur.b.status === 'CANCELLED') throw rule(`Lô ${cur.b.code} đã được hủy trước đó.`);
      const n = this.db.transaction((tx) => {
        const now = new Date().toISOString();
        tx.update(batches).set({ status: 'CANCELLED', cancelReason: input.reason ?? '', updatedAt: now }).where(eq(batches.id, cur.b.id)).run();
        const open = tx.select().from(allocations).where(and(eq(allocations.batchId, cur.b.id), eq(allocations.status, 'DAT_TRUOC'))).all();
        for (const a of open) tx.update(allocations).set({ status: 'DA_HUY', updatedAt: now }).where(eq(allocations.id, a.id)).run();
        return open.length;
      });
      return { ...(await this.get(cur.b.id)), cancelled_allocations: n };
    });
  }

  // ---------- allocation ----------
  private allocOrThrow(id: number) {
    const a = this.db.select().from(allocations).where(eq(allocations.id, id)).get();
    if (!a) throw notFound('dòng chia lô');
    return a;
  }

  async sellAllocation(id: number, ctx: Ctx): Promise<AllocationDto> {
    return this.audit.wrap(ctx, 'allocation.sell', { id }, async () => {
      const a = this.allocOrThrow(id);
      if (a.status !== 'DAT_TRUOC') throw rule('Chỉ bán được từ dòng đang ở trạng thái Đặt trước.');
      const b = this.db.select().from(batches).where(eq(batches.id, a.batchId)).get()!;
      if (b.status === 'CANCELLED') throw rule('Lô đã hủy.');
      const row = this.db.update(allocations).set({ status: 'DA_BAN', soldDate: this.clock(), updatedAt: new Date().toISOString() })
        .where(eq(allocations.id, id)).returning().get();
      return this.allocDto(row, b.code);
    });
  }

  async cancelAllocation(id: number, ctx: Ctx): Promise<AllocationDto> {
    return this.audit.wrap(ctx, 'allocation.cancel', { id }, async () => {
      const a = this.allocOrThrow(id);
      if (a.status !== 'DAT_TRUOC') throw rule('Chỉ hủy được dòng đang ở trạng thái Đặt trước.');
      const b = this.db.select().from(batches).where(eq(batches.id, a.batchId)).get()!;
      const row = this.db.update(allocations).set({ status: 'DA_HUY', updatedAt: new Date().toISOString() })
        .where(eq(allocations.id, id)).returning().get();
      return this.allocDto(row, b.code);
    });
  }
}

export { AppError };
