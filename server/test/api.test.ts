import { describe, expect, it } from 'vitest';
import { users } from '../src/db/schema';
import { makeApp } from './helpers';

describe('REST API (Giai đoạn 1: đủ 6 API + chặn sai dữ liệu ở backend)', () => {
  it('GET strains / batches / chi tiết lô', async () => {
    const { app } = await makeApp();
    const strains = (await app.inject('/api/strains')).json();
    expect(strains.map((s: any) => s.name)).toEqual(['Sò tím 30', 'Sò trắng 45', 'Sò trắng 60', 'Nấm rơm', 'Nấm mèo']);
    expect((await app.inject('/api/strains/2')).json().name).toBe('Sò trắng 45');
    const batches = (await app.inject('/api/batches')).json();
    expect(batches).toHaveLength(3);
    const detail = (await app.inject('/api/batches/20261201-01')).json();
    expect(detail.allocations).toHaveLength(4);
    expect((await app.inject('/api/batches?strain_id=5')).json()).toHaveLength(1);
    expect((await app.inject('/api/batches?q=chi%20lan')).json().map((b: any) => b.code)).toEqual(['20261201-01']);
  });

  it('POST /api/strains, tạo trùng mã => 409', async () => {
    const { app } = await makeApp();
    const r = await app.inject({ method: 'POST', url: '/api/strains', payload: { name: 'Nấm linh chi', shelf_days: 30 } });
    expect(r.statusCode).toBe(201);
    const dup = await app.inject({ method: 'POST', url: '/api/strains', payload: { name: 'Nấm linh chi' } });
    expect(dup.statusCode).toBe(409);
  });

  it('POST /api/batches với Idempotency-Key: gọi 2 lần chỉ ra 1 lô', async () => {
    const { app } = await makeApp();
    const req = { method: 'POST' as const, url: '/api/batches', headers: { 'idempotency-key': 'abc-1' }, payload: { strain_id: 1, total_kg: 12, production_date: '2026-12-07' } };
    const a = await app.inject(req);
    const b = await app.inject(req);
    expect([a.statusCode, b.statusCode]).toEqual([201, 200]);
    expect(b.json().id).toBe(a.json().id);
    expect(b.json().idempotent_replay).toBe(true);
    expect((await app.inject('/api/batches')).json()).toHaveLength(4);
  });

  it('sai strain_id / quantity / ngày đều bị chặn', async () => {
    const { app } = await makeApp();
    const post = (payload: any) => app.inject({ method: 'POST', url: '/api/batches', payload });
    const r1 = await post({ strain_id: 999, total_kg: 5, production_date: '2026-12-07' });
    expect([r1.statusCode, r1.json().error.code]).toEqual([404, 'NOT_FOUND']);
    const r2 = await post({ strain_id: 1, total_kg: 5, quantity: 0, production_date: '2026-12-07' });
    expect([r2.statusCode, r2.json().error.code]).toEqual([400, 'VALIDATION']);
    const r3 = await post({ strain_id: 1, total_kg: 5, production_date: '31/12/2026' });
    expect(r3.statusCode).toBe(400);
    const r4 = await post({ strain_id: 1, total_kg: 5, production_date: '2027-01-01' });
    expect([r4.statusCode, r4.json().error.code]).toEqual([422, 'BUSINESS_RULE']);
    expect((await app.inject('/api/batches')).json()).toHaveLength(3);
  });

  it('split + cancel + allocations qua HTTP', async () => {
    const { app } = await makeApp();
    const s = await app.inject({ method: 'POST', url: '/api/batches/20261203-01/split', payload: { customer: 'Chị Hoa', quantity: 3, mode: 'RESERVE', pickup_date: '2026-12-15' } });
    expect(s.statusCode).toBe(201);
    expect(s.json().batch.stock).toBe(11);
    const over = await app.inject({ method: 'POST', url: '/api/batches/20261203-01/split', payload: { customer: 'X', quantity: 99, mode: 'SELL' } });
    expect(over.statusCode).toBe(422);
    const sell = await app.inject({ method: 'POST', url: `/api/allocations/${s.json().id}/sell` });
    expect(sell.json().status).toBe('DA_BAN');
    const c = await app.inject({ method: 'POST', url: '/api/batches/20261203-01/cancel', payload: { reason: 'test' } });
    expect(c.json().status).toBe('CANCELLED');
    expect((await app.inject('/api/allocations')).json().length).toBe(6);
  });

  it('PATCH lô, GET stats, GET/PUT settings', async () => {
    const { app } = await makeApp();
    const p = await app.inject({ method: 'PATCH', url: '/api/batches/20261205-01', payload: { note: 'đã sửa' } });
    expect(p.json().note).toBe('đã sửa');
    const st = (await app.inject('/api/stats?from=2026-12-01&to=2026-12-31')).json();
    expect(st.total_batches).toBe(3);
    expect((await app.inject('/api/stats?from=abc&to=2026-12-31')).statusCode).toBe(400);
    expect((await app.inject('/api/settings')).json().sapNgay).toBe(3);
    const put = await app.inject({ method: 'PUT', url: '/api/settings', payload: { sapNgay: 4, banMode: '3', banMonths: 3, datMode: 'all', datNgay: 7, tonMode: 'all' } });
    expect(put.json().banMonths).toBe(3);
  });

  it('auth=token: thiếu token 401, đúng token chạy dưới quyền người đó, nhân viên không hủy được lô', async () => {
    const { app, db } = await makeApp({ env: { AUTH_MODE: 'token' } });
    expect((await app.inject('/api/me')).statusCode).toBe(401);
    const [boss, staff] = db.select().from(users).all();
    const me = await app.inject({ url: '/api/me', headers: { authorization: `Bearer ${staff.token}` } });
    expect(me.json()).toMatchObject({ name: 'Chị Lan', role: 'worker' });
    const bad = await app.inject({ method: 'POST', url: '/api/batches/20261201-01/cancel', headers: { authorization: `Bearer ${staff.token}` }, payload: {} });
    expect(bad.statusCode).toBe(403);
    const ok = await app.inject({ method: 'POST', url: '/api/batches/20261201-01/cancel', headers: { authorization: `Bearer ${boss.token}` }, payload: {} });
    expect(ok.statusCode).toBe(200);
    const audit = await app.inject({ url: '/api/audit-logs', headers: { authorization: `Bearer ${boss.token}` } });
    expect(audit.json().length).toBeGreaterThanOrEqual(2);
  });
});
