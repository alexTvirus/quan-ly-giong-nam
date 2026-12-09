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

  it('ngày sẵn bán tự tính = ngày cấy + số ngày ăn giống, không nhập tay (kể cả client cũ gửi ready_date)', async () => {
    const { svc } = await makeApp();
    const b: any = await svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-12-07', ready_date: '2030-01-01' }, manager);
    expect(b.ready_date).toBe('2026-12-22');
    expect(b.strain_code).toBe('t30');
    const u = await svc.batches.update(b.code, { production_date: '2026-12-01' }, manager);
    expect(u.ready_date).toBe('2026-12-16'); // đổi ngày cấy => tính lại
    const u2 = await svc.batches.update(b.code, { strain_id: 5 }, manager); // nấm mèo 18 ngày
    expect(u2.ready_date).toBe('2026-12-19');
    const u3 = await svc.batches.update(b.code, { note: 'x' }, manager);
    expect(u3.ready_date).toBe('2026-12-19'); // không đổi gì liên quan => giữ nguyên
  });

  it('Agent tạo lô bằng ký hiệu, bằng tên, hoặc cụm một phần; không hỏi ngày sẵn bán', async () => {
    const { app } = await makeApp();
    const chat = async (message: string, conversation_id?: string) => (await app.inject({ method: 'POST', url: '/agent/chat', payload: { message, conversation_id } })).json();
    const a = await chat('Tạo lô t30, 30 ký, cấy hôm nay');
    expect(a.kind).toBe('confirm');
    expect(a.confirm.rows.find((r: any) => r.label === 'Loại giống').value).toBe('Sò tím 30 (t30)');
    expect(a.confirm.rows.find((r: any) => r.label === 'Tổng kg').value).toBe('30'); // "30" trong "t30" không bị nhầm thành số kg
    expect(a.confirm.rows.some((r: any) => r.label === 'Sẵn sàng bán')).toBe(true); // chỉ hiển thị, tự tính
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
