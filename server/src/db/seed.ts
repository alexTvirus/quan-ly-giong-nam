import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config';
import { addDaysISO } from '../domain/dates';
import { normKey } from '../domain/text';
import { allocations, batches, strains, users } from './schema';
import { createDb, type Db } from './client';

/**
 * NƠI DUY NHẤT chứa tên + ký hiệu giống mặc định (chỉ để khởi tạo DB mới).
 * Không có logic nào khác trong server phụ thuộc vào các chuỗi này: lô/đặt/bán lưu strain_id,
 * Agent/thống kê tìm giống qua StrainService.search. Đổi ký hiệu = sửa 1 dòng trong DB (PATCH /api/strains/:id).
 */
export const DEFAULT_STRAINS = [
  { name: 'Sò tím 30', code: 't30', shelfDays: 15 },
  { name: 'Sò trắng 45', code: 'p45', shelfDays: 15 },
  { name: 'Sò trắng 60', code: 'p60', shelfDays: 15 },
  { name: 'Nấm rơm', code: 'nr', shelfDays: 12 },
  { name: 'Nấm mèo', code: 'nm', shelfDays: 18 },
];

/** Seed người dùng + các loại giống mặc định. Chạy an toàn nhiều lần. */
export function seedBase(db: Db) {
  if (!db.select().from(users).all().length) {
    db.insert(users).values([
      { name: 'Anh Hùng', role: 'manager', token: randomBytes(16).toString('hex') },
      { name: 'Chị Lan', role: 'worker', token: randomBytes(16).toString('hex') },
    ]).run();
  }
  if (!db.select().from(strains).all().length) {
    const now = new Date().toISOString();
    db.insert(strains).values(DEFAULT_STRAINS.map((s) => ({
      ...s, nameKey: normKey(s.name), description: `${s.shelfDays} ngày ăn giống • 1 kg = 1 bịch`, createdAt: now,
    }))).run();
  }
}

/** Dữ liệu mẫu giống bản demo cũ (3 lô, 5 dòng chia). Chỉ chạy khi chưa có lô nào. */
export function seedDemo(db: Db) {
  seedBase(db);
  if (db.select().from(batches).all().length) return false;
  const st = Object.fromEntries(db.select().from(strains).all().map((s) => [s.code, s]));
  const now = new Date().toISOString();
  const mk = (code: string, strain: string, kg: number, date: string, planter: string, note: string) => {
    const s = st[strain];
    return db.insert(batches).values({
      code, strainId: s.id, totalKg: kg, quantity: kg, productionDate: date, readyDate: addDaysISO(date, s.shelfDays),
      planter, note, createdBy: 1, createdAt: now, updatedAt: now,
    }).returning().get();
  };
  const b1 = mk('20261201-01', 't30', 30, '2026-12-01', 'Anh Hùng', 'Mẻ đầu tháng 12, phôi đẹp');
  const b2 = mk('20261203-01', 'p45', 20, '2026-12-03', 'Chị Lan', '');
  mk('20261205-01', 'nm', 15, '2026-12-05', 'Anh Hùng', 'Theo dõi ẩm độ');
  const al = (batchId: number, customer: string, quantity: number, status: 'DAT_TRUOC' | 'DA_BAN', orderDate: string, pickupDate: string, soldDate: string) =>
    db.insert(allocations).values({ batchId, customer, quantity, status, orderDate, pickupDate, soldDate, createdBy: 1, createdAt: now, updatedAt: now }).run();
  al(b1.id, 'Chị Lan', 4, 'DAT_TRUOC', '2026-12-02', '2026-12-20', '');
  al(b1.id, 'Anh Hùng', 4, 'DAT_TRUOC', '2026-12-03', '2026-12-18', '');
  al(b1.id, 'Chị Mai', 2, 'DAT_TRUOC', '2026-12-04', '2026-12-22', '');
  al(b1.id, 'Bán lẻ tại trại', 5, 'DA_BAN', '2026-12-06', '', '2026-12-06');
  al(b2.id, 'Anh Tuấn', 6, 'DAT_TRUOC', '2026-12-04', '2026-12-19', '');
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cfg = loadConfig();
  const { db } = createDb(cfg.databaseUrl);
  const did = seedDemo(db);
  console.log(did ? 'Đã seed dữ liệu mẫu.' : 'DB đã có dữ liệu, bỏ qua seed lô.');
  for (const u of db.select().from(users).all()) console.log(`user #${u.id} ${u.name} (${u.role}) token=${u.token}`);
}
