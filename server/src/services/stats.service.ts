import { rule } from './errors';
import type { BatchService } from './batch.service';
import { parseOrThrow, statsFilter } from './schemas';
import { strainLabel, type StrainService } from './strain.service';

export type StatItem = {
  bucket: 'AVAILABLE' | 'RESERVED' | 'SOLD';
  batch_code: string;
  strain_id: number;
  strain_name: string;
  quantity: number;
  /** Ngày dùng để lọc: ngày cấy (AVAILABLE) / ngày đặt (RESERVED) / ngày bán (SOLD). */
  date: string;
  date_label: 'Ngày cấy' | 'Ngày đặt' | 'Ngày bán';
  customer?: string;
  pickup_date?: string;
  allocation_id?: number;
  readiness: string;
  ready_date: string | null;
  /** Link tới vị trí lô trong web. */
  link: string;
};

/**
 * Thống kê dùng chung cho web, Agent và MCP.
 *  - AVAILABLE  = tồn kho chưa bị đặt trước (Tổng − Đã bán − Đã đặt), lọc theo ngày cấy
 *  - RESERVED   = các dòng đặt trước, lọc theo ngày đặt
 *  - SOLD       = các dòng đã bán, lọc theo ngày bán
 * `items` là danh sách chi tiết (mỗi dòng có link tới lô); các tổng ở trên cùng không phụ thuộc bucket.
 */
export class StatsService {
  constructor(private batches: BatchService, private strains: StrainService) {}

  async compute(raw: unknown) {
    const f = parseOrThrow(statsFilter, raw);
    const bucket = f.bucket ?? 'ALL';
    const all = await this.batches.list({});
    const allocs = await this.batches.listAllocations();
    const strains = await this.strains.list();

    let strainId = f.strain_id;
    if (!strainId && f.strain) {
      const found = await this.strains.search(f.strain);
      if (found.length === 1) strainId = found[0].id;
      else if (found.length === 0) throw rule(`Không tìm thấy giống “${f.strain}”. Hiện có: ${strains.map(strainLabel).join(', ')}.`);
      else throw rule(`“${f.strain}” khớp ${found.length} giống: ${found.map(strainLabel).join(', ')}. Hãy nói rõ giống nào.`, { options: found.map((s) => ({ id: s.id, name: s.name })) });
    }

    const byCode = new Map(all.map((b) => [b.code, b]));
    const okLot = (b: (typeof all)[number]) => (!strainId || b.strain_id === strainId) && (!f.status || b.readiness === f.status);

    const lotsF = all.filter((b) => okLot(b) && b.production_date >= f.from && b.production_date <= f.to);
    const reservedF = allocs.filter((a) => {
      const b = byCode.get(a.batch_code);
      return !!b && okLot(b) && a.status === 'DAT_TRUOC' && a.order_date >= f.from && a.order_date <= f.to;
    });
    const soldF = allocs.filter((a) => {
      const b = byCode.get(a.batch_code);
      return !!b && okLot(b) && a.status === 'DA_BAN' && a.sold_date >= f.from && a.sold_date <= f.to;
    });
    const sum = (xs: { quantity: number }[]) => xs.reduce((s, x) => s + x.quantity, 0);
    const lotStock = (b: (typeof all)[number]) => Math.max(0, b.stock);

    // ---- tổng ----
    const by_strain = strains.map((st) => {
      const ls = lotsF.filter((b) => b.strain_id === st.id);
      const inStrain = (a: { batch_code: string }) => byCode.get(a.batch_code)?.strain_id === st.id;
      return {
        strain_id: st.id, strain_name: st.name,
        planted: sum(ls), sold: sum(soldF.filter(inStrain)), reserved: sum(reservedF.filter(inStrain)),
        stock: ls.reduce((s, b) => s + lotStock(b), 0),
      };
    }).filter((x) => x.planted > 0 || x.sold > 0 || x.reserved > 0);

    // ---- danh sách chi tiết ----
    const base = (b: (typeof all)[number]) => ({ batch_code: b.code, strain_id: b.strain_id, strain_name: b.strain_name, readiness: b.readiness, ready_date: b.ready_date, link: b.link });
    const items: StatItem[] = [];
    if (bucket === 'ALL' || bucket === 'AVAILABLE') {
      for (const b of lotsF) if (b.status !== 'CANCELLED' && lotStock(b) > 0) items.push({ ...base(b), bucket: 'AVAILABLE', quantity: lotStock(b), date: b.production_date, date_label: 'Ngày cấy' });
    }
    if (bucket === 'ALL' || bucket === 'RESERVED') {
      for (const a of reservedF) items.push({ ...base(byCode.get(a.batch_code)!), bucket: 'RESERVED', quantity: a.quantity, date: a.order_date, date_label: 'Ngày đặt', customer: a.customer, pickup_date: a.pickup_date, allocation_id: a.id });
    }
    if (bucket === 'ALL' || bucket === 'SOLD') {
      for (const a of soldF) items.push({ ...base(byCode.get(a.batch_code)!), bucket: 'SOLD', quantity: a.quantity, date: a.sold_date, date_label: 'Ngày bán', customer: a.customer, allocation_id: a.id });
    }
    items.sort((x, y) => y.date.localeCompare(x.date) || x.batch_code.localeCompare(y.batch_code) || x.bucket.localeCompare(y.bucket));
    const limit = f.limit ?? 200;

    return {
      from: f.from, to: f.to, strain_id: strainId ?? null, bucket,
      total_batches: lotsF.length, total_planted: sum(lotsF), sold: sum(soldF), reserved: sum(reservedF),
      stock: lotsF.reduce((s, b) => s + lotStock(b), 0),
      by_strain,
      items: items.slice(0, limit), items_total: items.length, items_truncated: items.length > limit,
    };
  }
}
