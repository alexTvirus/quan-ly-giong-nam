import { describe, expect, it } from 'vitest';
import { auditLogs } from '../src/db/schema';
import { AppError } from '../src/services/errors';
import { makeApp, manager, worker } from './helpers';

const err = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as AppError; } throw new Error('Đáng lẽ phải bị chặn'); };

describe('BatchService', () => {
  it('tạo lô: mã YYYYMMDD-NN, mặc định bịch = kg, ngày sẵn bán mặc định null', async () => {
    const { svc } = await makeApp();
    const b = await svc.batches.create({ strain_id: 1, total_kg: 30, production_date: '2026-12-07' }, manager);
    expect(b.code).toBe('20261207-01');
    expect(b.quantity).toBe(30);
    expect(b.ready_date).toBeNull(); // người cấy nhập tay sau
    expect(b.readiness).toBe('READY'); // tạo xong là sẵn bán ngay
    expect(b.stock).toBe(30);
    const b2 = await svc.batches.create({ strain_id: 5, total_kg: 10, production_date: '2026-12-07' }, manager);
    expect(b2.code).toBe('20261207-02');
    expect(b2.ready_date).toBeNull();
  });

  it('chặn ở backend: sai strain_id, sai quantity, sai ngày, ngày tương lai', async () => {
    const { svc } = await makeApp();
    expect((await err(svc.batches.create({ strain_id: 999, total_kg: 5, production_date: '2026-12-07' }, manager))).code).toBe('NOT_FOUND');
    expect((await err(svc.batches.create({ strain_id: 1, total_kg: 5, quantity: -3, production_date: '2026-12-07' }, manager))).code).toBe('VALIDATION');
    expect((await err(svc.batches.create({ strain_id: 1, total_kg: 0, production_date: '2026-12-07' }, manager))).code).toBe('VALIDATION');
    expect((await err(svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-13-45' }, manager))).code).toBe('VALIDATION');
    const future = await err(svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-12-08' }, manager));
    expect(future.code).toBe('BUSINESS_RULE');
    expect(future.message).toMatch(/tương lai/);
  });

  it('idempotency: gửi lại cùng key không tạo lô thứ 2', async () => {
    const { svc } = await makeApp();
    const a = await svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-12-07' }, manager, 'k1');
    const b = await svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-12-07' }, manager, 'k1');
    expect(b.id).toBe(a.id);
    expect(b.idempotent_replay).toBe(true);
    expect((await svc.batches.list({})).length).toBe(4); // 3 lô seed + 1
  });

  it('tồn kho = tổng − đã bán − đã đặt (khớp số liệu seed của bản demo)', async () => {
    const { svc } = await makeApp();
    const b = await svc.batches.get('20261201-01');
    expect([b.quantity, b.sold, b.reserved, b.stock]).toEqual([30, 5, 10, 15]);
    expect(b.readiness).toBe('READY'); // còn hàng => sẵn bán, không cần ngày sẵn bán
    expect((await svc.batches.get('20261205-01')).readiness).toBe('READY');
  });

  it('chia lô vượt tồn bị chặn và gợi ý lô cùng loại', async () => {
    const { svc } = await makeApp();
    await svc.batches.create({ strain_id: 1, total_kg: 8, production_date: '2026-12-07' }, manager);
    const e = await err(svc.batches.split('20261201-01', { customer: 'A', quantity: 16, mode: 'RESERVE' }, manager));
    expect(e.code).toBe('BUSINESS_RULE');
    expect(e.message).toMatch(/chỉ còn 15/);
    expect((e.details as any).same_strain_batches).toEqual([{ code: '20261207-01', stock: 8 }]);
    const ok = await svc.batches.split('20261201-01', { customer: 'A', quantity: 15, mode: 'SELL' }, manager);
    expect(ok.status).toBe('DA_BAN');
    expect(ok.batch.stock).toBe(0);
    expect(ok.batch.readiness).toBe('SOLD_OUT');
  });

  it('đặt trước: hẹn lấy mặc định +5 ngày, không được ở quá khứ', async () => {
    const { svc } = await makeApp();
    const a = await svc.batches.split('20261201-01', { customer: 'B', quantity: 1, mode: 'RESERVE' }, manager);
    expect(a.pickup_date).toBe('2026-12-12');
    expect((await err(svc.batches.split('20261201-01', { customer: 'B', quantity: 1, mode: 'RESERVE', pickup_date: '2026-12-01' }, manager))).code).toBe('BUSINESS_RULE');
  });

  it('bán từ đặt trước / hủy đặt: chỉ từ DAT_TRUOC, tồn hồi lại khi hủy', async () => {
    const { svc } = await makeApp();
    const allocs = await svc.batches.listAllocations();
    const lan = allocs.find((a) => a.customer === 'Chị Lan')!;
    const c = await svc.batches.cancelAllocation(lan.id, manager);
    expect(c.status).toBe('DA_HUY');
    expect((await svc.batches.get('20261201-01')).stock).toBe(19); // hồi lại 4
    expect((await err(svc.batches.sellAllocation(lan.id, manager))).code).toBe('BUSINESS_RULE');
    const hung = allocs.find((a) => a.customer === 'Anh Hùng')!;
    const s = await svc.batches.sellAllocation(hung.id, manager);
    expect([s.status, s.sold_date]).toEqual(['DA_BAN', '2026-12-07']);
  });

  it('hủy lô: đổi trạng thái, đặt trước → đã hủy, đã bán giữ nguyên, không xóa dòng, không chia/sửa được nữa', async () => {
    const { svc } = await makeApp();
    const out = await svc.batches.cancel('20261201-01', { reason: 'Nhiễm mốc' }, manager);
    expect(out.cancelled_allocations).toBe(3);
    expect(out.stock).toBe(0);
    expect(out.allocations.map((a) => a.status).sort()).toEqual(['DA_BAN', 'DA_HUY', 'DA_HUY', 'DA_HUY']);
    expect((await err(svc.batches.split('20261201-01', { customer: 'X', quantity: 1, mode: 'SELL' }, manager))).code).toBe('BUSINESS_RULE');
    expect((await err(svc.batches.update('20261201-01', { note: 'x' }, manager))).message).toMatch(/đã hủy/);
    expect((await err(svc.batches.cancel('20261201-01', {}, manager))).message).toMatch(/đã được hủy/);
  });

  it('sửa lô: không giảm số bịch xuống dưới đã bán + đã đặt', async () => {
    const { svc } = await makeApp();
    const e = await err(svc.batches.update('20261201-01', { quantity: 14 }, manager));
    expect(e.message).toMatch(/dưới số đã bán \+ đã đặt/);
    const ok = await svc.batches.update('20261201-01', { quantity: 15, note: 'ok' }, manager);
    expect([ok.quantity, ok.stock, ok.note]).toEqual([15, 0, 'ok']);
  });

  it('phân quyền: nhân viên không hủy lô, không sửa cài đặt', async () => {
    const { svc } = await makeApp();
    expect((await err(svc.batches.cancel('20261201-01', {}, worker))).code).toBe('FORBIDDEN');
    expect((await err(svc.settings.put({ sapNgay: 3, banMode: '1', banMonths: 1, datMode: 'all', datNgay: 7, tonMode: 'all' }, worker))).code).toBe('FORBIDDEN');
    await svc.settings.put({ sapNgay: 5, banMode: '2', banMonths: 2, datMode: 'upcoming', datNgay: 9, tonMode: 'ready' }, manager);
    expect((await svc.settings.get()).sapNgay).toBe(5);
  });

  it('AuditLog ghi cả thao tác thành công lẫn bị chặn, kèm kênh và câu lệnh gốc', async () => {
    const { svc, db } = await makeApp();
    await svc.batches.create({ strain_id: 1, total_kg: 5, production_date: '2026-12-07' }, { ...manager, channel: 'chat', sourceText: 'tạo lô sò trắng 5 ký' });
    await err(svc.batches.create({ strain_id: 99, total_kg: 5, production_date: '2026-12-07' }, manager));
    const rows = db.select().from(auditLogs).all();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ action: 'batch.create', channel: 'chat', ok: true, sourceText: 'tạo lô sò trắng 5 ký', userId: 1 });
    expect(rows[1]).toMatchObject({ ok: false, channel: 'manual' });
  });
});

describe('StatsService', () => {
  it('khớp số liệu mẫu: 3 lô, 65 bịch cấy, bán 5, đặt 16, tồn 44', async () => {
    const { svc } = await makeApp();
    const s = await svc.stats.compute({ from: '2026-12-01', to: '2026-12-31' });
    expect([s.total_batches, s.total_planted, s.sold, s.reserved, s.stock]).toEqual([3, 65, 5, 16, 44]);
    expect(s.by_strain.find((x) => x.strain_name === 'Sò tím 30')).toMatchObject({ planted: 30, sold: 5, reserved: 10, stock: 15 });
  });
});
