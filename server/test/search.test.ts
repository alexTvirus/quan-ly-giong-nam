import { describe, expect, it } from 'vitest';
import { makeApp, manager } from './helpers';

const err = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as any; } throw new Error('Đáng lẽ phải bị chặn'); };

describe('Không phân biệt hoa thường', () => {
  it('giống: "Nấm mèo" và "nấm  MÈO" là một; chỉ khác dấu mới là khác', async () => {
    const { svc, db } = await makeApp();
    const e = await err(svc.strains.create({ name: 'nấm  MÈO' }, manager));
    expect(e.code).toBe('CONFLICT');
    expect(e.message).toMatch(/Nấm mèo.*không phân biệt hoa thường/);
    const e2 = await err(svc.strains.create({ name: 'Mới', code: 'T30' }, manager));
    expect(e2.code).toBe('CONFLICT');
    expect((await svc.strains.create({ name: 'Nấm Linh Chi' }, manager)).name).toBe('Nấm Linh Chi');
    expect((await svc.strains.search('NẤM MÈO')).map((s) => s.name)).toEqual(['Nấm mèo']);
    expect((await svc.strains.search('nam meo')).map((s) => s.name)).toEqual(['Nấm mèo']);
    // DB cũ chưa có name_key: tự nâng cấp
    const { createDb } = await import('../src/db/client');
    const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')), 'old.db');
    const Database = (await import('better-sqlite3')).default;
    const old = new Database(f);
    old.exec("CREATE TABLE strains (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', shelf_days INTEGER NOT NULL DEFAULT 15, created_at TEXT NOT NULL); INSERT INTO strains(code,name,created_at) VALUES ('Nấm Mèo','Nấm Mèo','x');");
    old.close();
    const m = createDb(f);
    expect((m.sqlite.prepare('select name_key k from strains').get() as any).k).toBe('nấm mèo');
    void db;
  });

  it('enum chấp nhận chữ thường: mode=reserve, status=ready, bucket=sold', async () => {
    const { svc, app } = await makeApp();
    const a = await svc.batches.split('20261201-01', { customer: 'X', quantity: 1, mode: 'reserve' }, manager);
    expect(a.status).toBe('DAT_TRUOC');
    expect((await app.inject('/api/batches?status=ready')).json().length).toBe(3);
    expect((await app.inject('/api/batches?status=not_ready')).statusCode).toBe(400); // không còn trạng thái "chưa sẵn bán"
    expect((await svc.stats.compute({ from: '2026-12-01', to: '2026-12-31', bucket: 'sold' })).items.every((x) => x.bucket === 'SOLD')).toBe(true);
  });
});

describe('Thống kê / tìm kiếm theo giống, trạng thái bịch, ngày (có link tới lô)', () => {
  const R = { from: '2026-12-01', to: '2026-12-31' };

  it('tổng khớp số liệu mẫu và mỗi dòng có link tới lô', async () => {
    const { svc } = await makeApp();
    const s = await svc.stats.compute(R);
    expect([s.total_batches, s.total_planted, s.sold, s.reserved, s.stock]).toEqual([3, 65, 5, 16, 44]);
    expect(s.items_total).toBe(3 + 4 + 1);
    expect(s.items.every((x) => x.link === `/#/kho/${x.batch_code}`)).toBe(true);
  });

  it('bucket AVAILABLE = tồn chưa bị đặt; RESERVED = đã đặt trước; SOLD = đã bán', async () => {
    const { svc } = await makeApp();
    const av = await svc.stats.compute({ ...R, bucket: 'AVAILABLE' });
    expect(av.items.map((x) => [x.batch_code, x.quantity]).sort()).toEqual([['20261201-01', 15], ['20261203-01', 14], ['20261205-01', 15]]);
    const re = await svc.stats.compute({ ...R, bucket: 'RESERVED' });
    expect(re.items.map((x) => [x.customer, x.quantity]).sort()).toEqual([['Anh Hùng', 4], ['Anh Tuấn', 6], ['Chị Lan', 4], ['Chị Mai', 2]]);
    expect(re.items.find((x) => x.customer === 'Chị Lan')).toMatchObject({ date_label: 'Ngày đặt', pickup_date: '2026-12-20', batch_code: '20261201-01' });
    const so = await svc.stats.compute({ ...R, bucket: 'SOLD' });
    expect(so.items).toHaveLength(1);
    expect(so.items[0]).toMatchObject({ customer: 'Bán lẻ tại trại', quantity: 5, date: '2026-12-06', date_label: 'Ngày bán' });
    // tổng trên cùng không đổi theo bucket
    expect(so.stock).toBe(44);
  });

  it('lọc theo ngày: đúng ngày đặt / ngày bán / ngày cấy', async () => {
    const { svc } = await makeApp();
    const d = await svc.stats.compute({ from: '2026-12-04', to: '2026-12-04', bucket: 'RESERVED' });
    expect(d.items.map((x) => x.customer).sort()).toEqual(['Anh Tuấn', 'Chị Mai']);
    expect((await svc.stats.compute({ from: '2026-12-06', to: '2026-12-06', bucket: 'SOLD' })).items).toHaveLength(1);
    expect((await svc.stats.compute({ from: '2026-12-07', to: '2026-12-07', bucket: 'SOLD' })).items).toHaveLength(0);
    const planted = await svc.stats.compute({ from: '2026-12-03', to: '2026-12-03', bucket: 'AVAILABLE' });
    expect(planted.items.map((x) => x.batch_code)).toEqual(['20261203-01']);
  });

  it('lọc theo giống: strain_id hoặc tên (không phân biệt hoa thường); tên mơ hồ / sai bị báo rõ', async () => {
    const { svc } = await makeApp();
    expect((await svc.stats.compute({ ...R, strain_id: 5, bucket: 'AVAILABLE' })).items.map((x) => x.batch_code)).toEqual(['20261205-01']);
    const byName = await svc.stats.compute({ ...R, strain: 'SÒ TÍM 30', bucket: 'reserved' });
    expect(byName.items).toHaveLength(3);
    expect(byName.strain_id).toBe(1);
    const amb = await err(svc.stats.compute({ ...R, strain: 'sò' }));
    expect(amb.code).toBe('BUSINESS_RULE');
    expect(amb.message).toMatch(/khớp 3 giống/);
    expect((await err(svc.stats.compute({ ...R, strain: 'bào ngư' }))).message).toMatch(/Không tìm thấy giống/);
    expect((await err(svc.stats.compute({ from: '2026-12-31', to: '2026-12-01' }))).code).toBe('VALIDATION');
  });

  it('trạng thái lô kết hợp bucket; limit cắt bớt và báo truncated', async () => {
    const { svc } = await makeApp();
    const ready = await svc.stats.compute({ ...R, status: 'READY', bucket: 'AVAILABLE' });
    expect(ready.items).toHaveLength(3); // lô còn hàng là sẵn bán ngay, không phụ thuộc ngày sẵn bán
    const lim = await svc.stats.compute({ ...R, limit: 2 });
    expect([lim.items.length, lim.items_total, lim.items_truncated]).toEqual([2, 8, true]);
  });

  it('APP_BASE_URL => link tuyệt đối; REST /api/stats và /api/batches đều có link', async () => {
    const { app } = await makeApp({ env: { APP_BASE_URL: 'https://giong.example.vn/' } });
    const st = (await app.inject('/api/stats?from=2026-12-01&to=2026-12-31&bucket=sold&strain=sò%20tím%2030')).json();
    expect(st.items[0].link).toBe('https://giong.example.vn/#/kho/20261201-01');
    expect((await app.inject('/api/batches/20261203-01')).json().link).toBe('https://giong.example.vn/#/kho/20261203-01');
  });

  it('Agent tìm theo trạng thái bịch + ngày và trả link', async () => {
    const t = await makeApp();
    const chat = async (message: string) => (await t.app.inject({ method: 'POST', url: '/agent/chat', payload: { message } })).json();
    const a = await chat('Bịch đã bán ngày 06/12');
    expect(a.text).toMatch(/Thống kê 06\/12\/2026 • đã bán/);
    expect(a.text).toContain('• 20261201-01 Sò tím 30: đã bán 5 bịch (Bán lẻ tại trại) /#/kho/20261201-01');
    expect(a.ui).toEqual({ type: 'open_stats', from: '2026-12-06', to: '2026-12-06', bucket: 'SOLD' });
    const b = await chat('Tồn kho chưa đặt của nấm mèo tháng này');
    expect(b.text).toMatch(/\(Nấm mèo\) • tồn chưa đặt/);
    expect(b.text).toContain('20261205-01');
    expect(b.text).not.toContain('20261201-01');
    expect(b.ui).toMatchObject({ bucket: 'AVAILABLE', strain_id: 5 });
    const c = await chat('Đã đặt trước của sò tím 30 từ 01/12 đến 07/12');
    expect((c.text.match(/\n• /g) ?? []).length).toBe(3);
    const d = await chat('đã đặt tháng này của sò');
    expect(d.text).toMatch(/khớp 3 giống/);
  });
});

describe('Content-Type khoan dung (không còn 415 Unsupported Media Type)', () => {
  it('text/plain, form-urlencoded, loại lạ chứa JSON, và body rỗng với application/json đều chạy', async () => {
    const { app } = await makeApp();
    const body = { strain_id: 1, total_kg: 5, production_date: '2026-12-07' };
    const plain = await app.inject({ method: 'POST', url: '/api/batches', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify(body) });
    expect(plain.statusCode, plain.body).toBe(201);
    const form = await app.inject({ method: 'POST', url: '/api/batches', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: 'strain_id=2&total_kg=7&production_date=2026-12-07' });
    expect(form.statusCode, form.body).toBe(201);
    expect(form.json().strain_name).toBe('Sò trắng 45');
    const odd = await app.inject({ method: 'POST', url: '/api/batches', headers: { 'content-type': 'application/octet-stream' }, payload: JSON.stringify(body) });
    expect(odd.statusCode, odd.body).toBe(201);
    const empty = await app.inject({ method: 'POST', url: '/api/batches/20261201-01/cancel', headers: { 'content-type': 'application/json' }, payload: '' });
    expect(empty.statusCode, empty.body).toBe(200);
    const bad = await app.inject({ method: 'POST', url: '/api/batches', headers: { 'content-type': 'text/plain' }, payload: 'không phải json' });
    expect([bad.statusCode, bad.json().error.code]).toEqual([400, 'VALIDATION']);
    expect((await app.inject({ method: 'POST', url: '/agent/chat', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ message: 'xin chào' }) })).statusCode).toBe(200);
  });

  it('/mcp: client quên Content-Type / Accept vẫn gọi được', async () => {
    const { app } = await makeApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const port = (app.server.address() as any).port;
      const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST', headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } }),
      });
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('quan-ly-giong-nam');
    } finally { await app.close(); }
  });
});
