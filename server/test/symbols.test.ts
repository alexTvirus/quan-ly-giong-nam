import { describe, expect, it } from 'vitest';
import { makeApp, manager } from './helpers';

const err = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as any; } throw new Error('Đáng lẽ phải bị chặn'); };

// Test này chứng minh: đổi TÊN/KÝ HIỆU giống không làm hỏng logic, vì mọi nơi lưu strain.id và tìm qua StrainService.
describe('Tên + ký hiệu giống', () => {
  it('seed có đủ 5 giống (tên thường + ký hiệu)', async () => {
    const { svc } = await makeApp();
    expect((await svc.strains.list()).map((s) => [s.name, s.code])).toEqual([
      ['Sò tím 30', 't30'], ['Sò trắng 45', 'p45'], ['Sò trắng 60', 'p60'], ['Nấm rơm', 'nr'], ['Nấm mèo', 'nm'],
    ]);
  });

  it('tìm giống bằng ký hiệu HOẶC tên, không phân biệt hoa thường/dấu/khoảng trắng', async () => {
    const { svc } = await makeApp();
    const names = async (q: string) => (await svc.strains.search(q)).map((s) => s.code);
    expect(await names('t30')).toEqual(['t30']);
    expect(await names('T 30')).toEqual(['t30']);
    expect(await names('P-45')).toEqual(['p45']);
    expect(await names('SÒ TRẮNG 60')).toEqual(['p60']);
    expect(await names('nam meo')).toEqual(['nm']);
    expect(await names('nấm rơm')).toEqual(['nr']);
    expect(await names('sò trắng')).toEqual(['p45', 'p60']);
    expect(await names('không có')).toEqual([]);
  });

  it('ngày sẵn bán mặc định null, nhập tay sau (khi sửa), xóa được; lô tạo xong là READY', async () => {
    const { svc } = await makeApp();
    const b: any = await svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-12-07' }, manager);
    expect([b.ready_date, b.readiness]).toEqual([null, 'READY']);
    const u = await svc.batches.update(b.code, { ready_date: '2026-12-20' }, manager);
    expect(u.ready_date).toBe('2026-12-20');
    expect((await svc.batches.update(b.code, { note: 'x' }, manager)).ready_date).toBe('2026-12-20'); // sửa thứ khác: giữ nguyên
    expect((await svc.batches.update(b.code, { production_date: '2026-12-01' }, manager)).ready_date).toBe('2026-12-20'); // không tự tính lại
    expect((await svc.batches.update(b.code, { ready_date: '' }, manager)).ready_date).toBeNull();
    expect((await svc.batches.update(b.code, { ready_date: null }, manager)).ready_date).toBeNull();
    const bad = await svc.batches.update(b.code, { ready_date: '2026-11-01' }, manager).catch((e) => e);
    expect(bad.code).toBe('BUSINESS_RULE');
    const withDate: any = await svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-12-07', ready_date: '2026-12-25' }, manager);
    expect(withDate.ready_date).toBe('2026-12-25');
  });

  it('Agent tạo lô bằng ký hiệu, bằng tên, hoặc cụm một phần; không hỏi ngày sẵn bán', async () => {
    const { app } = await makeApp();
    const chat = async (message: string, conversation_id?: string) => (await app.inject({ method: 'POST', url: '/agent/chat', payload: { message, conversation_id } })).json();
    const a = await chat('Tạo lô t30, 30 ký, cấy hôm nay');
    expect(a.kind).toBe('confirm');
    expect(a.confirm.rows.find((r: any) => r.label === 'Loại giống').value).toBe('Sò tím 30 (t30)');
    expect(a.confirm.rows.find((r: any) => r.label === 'Tổng kg').value).toBe('30'); // "30" trong "t30" không bị nhầm thành số kg
    expect(a.confirm.rows.some((r: any) => r.label === 'Sẵn sàng bán')).toBe(false); // không hỏi, không hiển thị khi null
    const b = await chat('tạo lô P45 20kg cấy hôm nay');
    expect(b.kind).toBe('confirm');
    expect(b.text).toMatch(/Sò trắng 45, 20 bịch/);
    const c = await chat('Tạo lô sò trắng 60, 8 ký, cấy hôm nay');
    expect(c.text).toMatch(/Sò trắng 60, 8 bịch/);
    const d = await chat('Tạo lô nm, 9 ký, cấy hôm nay');
    expect(d.text).toMatch(/Nấm mèo, 9 bịch/);
    const e = await chat('Tạo lô sò trắng, 8 ký, cấy hôm nay'); // thiếu số => hỏi lại chọn p45/p60
    expect(e.kind).toBe('question');
    expect(e.text).toMatch(/1\) Sò trắng 45 \(p45\), 2\) Sò trắng 60 \(p60\)/);
  });

  it('đổi ký hiệu: dữ liệu cũ + Agent + thống kê vẫn đúng, ký hiệu cũ hết dùng', async () => {
    const { svc, app } = await makeApp();
    const before = (await svc.batches.get('20261201-01')).strain_id;
    const up = await svc.strains.update(1, { code: 'tim30', name: 'Sò tím 30 ngày' }, manager);
    expect([up.code, up.name]).toEqual(['tim30', 'Sò tím 30 ngày']);
    const lot = await svc.batches.get('20261201-01');
    expect([lot.strain_id, lot.strain_code, lot.strain_name]).toEqual([before, 'tim30', 'Sò tím 30 ngày']);
    expect((await svc.strains.search('t30')).length).toBe(0);
    expect((await svc.strains.search('tim30')).map((s) => s.id)).toEqual([1]);
    expect((await svc.stats.compute({ from: '2026-12-01', to: '2026-12-31', strain: 'TIM30', bucket: 'ALL' })).strain_id).toBe(1);
    const r = await app.inject({ method: 'POST', url: '/agent/chat', payload: { message: 'Tạo lô tim30, 10 ký, cấy hôm nay' } });
    expect(r.json().kind).toBe('confirm');
    // REST
    const p = await app.inject({ method: 'PATCH', url: '/api/strains/2', payload: { code: 'w45' } });
    expect([p.statusCode, p.json().code]).toEqual([200, 'w45']);
  });

  it('đổi tên/ký hiệu trùng giống khác (kể cả khác hoa thường, hoặc ký hiệu trùng tên) bị chặn; chỉ quản lý mới sửa', async () => {
    const { svc } = await makeApp();
    expect((await err(svc.strains.update(1, { code: 'P45' }, manager))).code).toBe('CONFLICT');
    expect((await err(svc.strains.update(1, { code: 'nấm mèo' }, manager))).code).toBe('CONFLICT');
    expect((await err(svc.strains.update(1, { name: 'NR' }, manager))).code).toBe('CONFLICT');
    expect((await svc.strains.update(1, { code: 'T30' }, manager)).code).toBe('T30'); // tự đổi hoa/thường của chính nó thì được
    expect((await err(svc.strains.update(1, { code: 'x1' }, { ...manager, role: 'worker' }))).code).toBe('FORBIDDEN');
    expect((await err(svc.strains.update(99, { code: 'x1' }, manager))).code).toBe('NOT_FOUND');
  });
});

describe('Nâng cấp DB cũ: ready_date NOT NULL -> cho phép null', () => {
  it('dựng lại bảng batches, giữ dữ liệu + khóa ngoại, rồi lưu được lô không có ngày sẵn bán', async () => {
    const { createDb } = await import('../src/db/client');
    const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
    const Database = (await import('better-sqlite3')).default;
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'qlgn-')), 'old.db');
    const old = new Database(f);
    old.exec(`CREATE TABLE strains (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', shelf_days INTEGER NOT NULL DEFAULT 15, created_at TEXT NOT NULL);
CREATE TABLE batches (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, strain_id INTEGER NOT NULL REFERENCES strains(id), total_kg REAL NOT NULL, quantity INTEGER NOT NULL, production_date TEXT NOT NULL, ready_date TEXT NOT NULL, planter TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'ACTIVE', cancel_reason TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE allocations (id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL REFERENCES batches(id), customer TEXT NOT NULL, quantity INTEGER NOT NULL, status TEXT NOT NULL, order_date TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
INSERT INTO strains (code, name, created_at) VALUES ('Nấm mèo','Nấm mèo','x');
INSERT INTO batches (code, strain_id, total_kg, quantity, production_date, ready_date, created_at, updated_at) VALUES ('20261201-01',1,5,5,'2026-12-01','2026-12-16','x','x');
INSERT INTO allocations (batch_id, customer, quantity, status, order_date, created_at, updated_at) VALUES (1,'A',2,'DAT_TRUOC','2026-12-02','x','x');`);
    old.close();
    const m = createDb(f);
    const cols = m.sqlite.prepare('PRAGMA table_info(batches)').all() as { name: string; notnull: number }[];
    expect(cols.find((c) => c.name === 'ready_date')!.notnull).toBe(0);
    expect((m.sqlite.prepare('SELECT ready_date FROM batches').get() as any).ready_date).toBe('2026-12-16'); // dữ liệu cũ còn nguyên
    expect((m.sqlite.prepare('SELECT COUNT(*) c FROM allocations').get() as any).c).toBe(1);
    expect(() => m.sqlite.prepare("INSERT INTO batches (code, strain_id, total_kg, quantity, production_date, ready_date, created_at, updated_at) VALUES ('20261202-01',1,1,1,'2026-12-02',NULL,'x','x')").run()).not.toThrow();
    expect(m.sqlite.pragma('foreign_key_check')).toEqual([]);
    m.sqlite.close();
  });
});

describe('Agent: tìm lô và trả link tới kết quả', () => {
  it('tìm lô p45 cấy tháng 11/2026 -> liệt kê đúng + link Quản lý giống, Thống kê và từng lô', async () => {
    const { svc, app } = await makeApp();
    await svc.batches.create({ strain_id: 2, total_kg: 17, production_date: '2026-11-01' }, manager);
    await svc.batches.create({ strain_id: 2, total_kg: 36, production_date: '2026-11-13' }, manager);
    await svc.batches.create({ strain_id: 3, total_kg: 9, production_date: '2026-11-20' }, manager); // p60: không được lẫn vào
    const r = (await app.inject({ method: 'POST', url: '/agent/chat', payload: { message: 'Tìm các lô sò trắng p45, có ngày cấy trong tháng 11/2026' } })).json();
    expect(r.kind).toBe('text');
    expect(r.text).toMatch(/Có 2 lô Sò trắng 45 \(p45\) có ngày cấy 01\/11\/2026 – 30\/11\/2026: 20261101-01 \(17kg/);
    expect(r.text).toMatch(/20261113-01 \(36kg/);
    expect(r.text).not.toMatch(/20261120/);
    const t = r.links.map((l: any) => l.type);
    expect(t).toEqual(['open_kho', 'open_stats', 'open_batch', 'open_batch']);
    expect(r.links[0]).toMatchObject({ type: 'open_kho', strain_id: 2, from: '2026-11-01', to: '2026-11-30', count: 2 });
    expect(r.links[1]).toMatchObject({ type: 'open_stats', strain_id: 2, from: '2026-11-01', to: '2026-11-30' });
    expect(r.links.slice(2).map((l: any) => l.code).sort()).toEqual(['20261101-01', '20261113-01']);
    expect(r.ui.type).toBe('open_kho'); // tương thích bản cũ
    const none = (await app.inject({ method: 'POST', url: '/agent/chat', payload: { message: 'tìm lô nm cấy tháng 3/2026' } })).json();
    expect(none.text).toMatch(/Không có lô .*Nấm mèo.* nào có ngày cấy/);
    expect(none.links).toBeUndefined();
  });
});
