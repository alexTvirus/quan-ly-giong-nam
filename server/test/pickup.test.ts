import { describe, expect, it } from 'vitest';
import { settings } from '../src/db/schema';
import { makeApp, manager, worker } from './helpers';

const err = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as any; } throw new Error('Đáng lẽ phải bị chặn'); };

// Dữ liệu mẫu: đặt trước hẹn lấy — Anh Hùng 18/12 (lô 20261201-01), Anh Tuấn 19/12 (20261203-01), Chị Lan 20/12 (20261201-01), Chị Mai 22/12 (20261201-01)
describe('Lọc theo ngày hẹn lấy của đơn đặt phôi', () => {
  it('list_batches: lô có đơn hẹn lấy trong khoảng; chỉ tính đơn DAT_TRUOC', async () => {
    const { svc } = await makeApp();
    expect((await svc.batches.list({ pickup_from: '2026-12-19', pickup_to: '2026-12-19' })).map((b) => b.code)).toEqual(['20261203-01']);
    expect((await svc.batches.list({ pickup_from: '2026-12-20', pickup_to: '2026-12-31' })).map((b) => b.code)).toEqual(['20261201-01']);
    expect(await svc.batches.list({ pickup_from: '2026-12-23' })).toHaveLength(0);
    // hủy đơn => không còn tính là chờ lấy
    const lot = await svc.batches.get('20261203-01');
    await svc.batches.cancelAllocation(lot.allocations[0].id, manager);
    expect(await svc.batches.list({ pickup_from: '2026-12-19', pickup_to: '2026-12-19' })).toHaveLength(0);
    expect((await err(svc.batches.list({ pickup_from: '2026-12-20', pickup_to: '2026-12-01' }))).code).toBe('VALIDATION');
  });

  it('get_stats: from/to không bắt buộc khi có pickup; chỉ trả đơn đặt trước, xếp theo ngày hẹn lấy', async () => {
    const { svc } = await makeApp();
    const s = await svc.stats.compute({ pickup_from: '2026-12-18', pickup_to: '2026-12-20' });
    expect(s.bucket).toBe('RESERVED');
    expect(s.items.map((x) => [x.customer, x.pickup_date])).toEqual([['Anh Hùng', '2026-12-18'], ['Anh Tuấn', '2026-12-19'], ['Chị Lan', '2026-12-20']]);
    expect(s.reserved).toBe(4 + 6 + 4);
    const one = await svc.stats.compute({ pickup_from: '2026-12-22', pickup_to: '2026-12-22', strain: 't30' });
    expect(one.items.map((x) => x.customer)).toEqual(['Chị Mai']);
    expect((await svc.stats.compute({ pickup_from: '2026-12-18', pickup_to: '2026-12-20', strain: 'nấm mèo' })).items).toHaveLength(0);
    // không có ngày nào => thống kê tất cả các ngày; bucket không hợp lệ với pickup => lỗi rõ ràng
    expect((await svc.stats.compute({})).items_total).toBe(8);
    expect((await err(svc.stats.compute({ pickup_from: '2026-12-18', bucket: 'SOLD' }))).code).toBe('VALIDATION');
    // cách dùng cũ không đổi
    expect((await svc.stats.compute({ from: '2026-12-01', to: '2026-12-31' })).items_total).toBe(8);
  });

  it('REST /api/stats và /api/batches nhận pickup_from / pickup_to', async () => {
    const { app } = await makeApp();
    const st = (await app.inject('/api/stats?pickup_from=2026-12-20&pickup_to=2026-12-22')).json();
    expect(st.items.map((x: any) => x.customer)).toEqual(['Chị Lan', 'Chị Mai']);
    expect((await app.inject('/api/batches?pickup_from=2026-12-19&pickup_to=2026-12-19')).json().map((b: any) => b.code)).toEqual(['20261203-01']);
  });
});

describe('Trợ lý tìm theo ngày hẹn lấy', () => {
  async function chat() {
    const t = await makeApp();
    let cid: string | undefined;
    const say = async (message: string) => {
      const r = await t.app.inject({ method: 'POST', url: '/agent/chat', payload: { conversation_id: cid, message } });
      expect(r.statusCode, r.body).toBe(200);
      const j = r.json(); cid = j.conversation_id; return j;
    };
    return { ...t, say };
  }

  it('"Đơn nào hẹn lấy ngày 20/12?" -> liệt kê đúng đơn + link mở Phòng quản lý giống đã lọc', async () => {
    const { say } = await chat();
    const r = await say('Đơn nào hẹn lấy ngày 20/12?');
    expect(r.kind).toBe('text');
    expect(r.text).toMatch(/1 đơn đặt phôi hẹn lấy ngày 20\/12\/2026, tổng 4 bịch/);
    expect(r.text).toMatch(/Chị Lan: 4 bịch — lô 20261201-01/);
    expect(r.text).not.toMatch(/Chị Mai|Anh Tuấn/);
    expect(r.links.find((l: any) => l.type === 'open_kho')).toMatchObject({ pickup_from: '2026-12-20', pickup_to: '2026-12-20', count: 1 });
    expect(r.links.find((l: any) => l.type === 'open_batch')).toMatchObject({ code: '20261201-01' });
  });

  it('khoảng ngày, theo giống, và "N ngày tới"', async () => {
    const { say } = await chat();
    const a = await say('Tìm các đơn đặt phôi hẹn lấy từ 18/12 đến 19/12');
    expect(a.text).toMatch(/2 đơn đặt phôi hẹn lấy từ 18\/12\/2026 đến 19\/12\/2026, tổng 10 bịch/);
    const b = await say('Tìm đơn hẹn lấy của sò tím 30 trong 15 ngày tới');
    expect(b.text).toMatch(/3 đơn đặt phôi Sò tím 30 hẹn lấy từ 07\/12\/2026 đến 22\/12\/2026/);
    const c = await say('Tìm đơn hẹn lấy ngày 30/12');
    expect(c.text).toMatch(/Không có đơn đặt phôi nào hẹn lấy ngày 30\/12\/2026/);
  });

  it('LỆNH ĐẶT có "hẹn lấy" vẫn là lệnh ghi (xin xác nhận), không bị nhầm thành tìm kiếm', async () => {
    const { say } = await chat();
    const r = await say('Đặt 2 bịch lô 20261203-01 cho chị Hoa hẹn lấy ngày 25/12');
    expect(r.kind).toBe('confirm');
    expect(r.confirm.rows).toContainEqual({ label: 'Hẹn lấy', value: '25/12/2026' });
  });
});

describe('Cài đặt: số lô hiển thị ở Trang chủ', () => {
  it('mặc định 10; manager đổi được; ngoài 1–50 bị chặn; worker không được sửa', async () => {
    const { svc, app } = await makeApp();
    expect((await svc.settings.get()).soLoTrangChu).toBe(10);
    const base = { sapNgay: 3, banMode: '1', banMonths: 1, datMode: 'all', datNgay: 7, tonMode: 'all' };
    expect((await svc.settings.put({ ...base, soLoTrangChu: 5 }, manager)).soLoTrangChu).toBe(5);
    expect((await app.inject('/api/settings')).json().soLoTrangChu).toBe(5);
    expect((await err(svc.settings.put({ ...base, soLoTrangChu: 0 }, manager))).code).toBe('VALIDATION');
    expect((await err(svc.settings.put({ ...base, soLoTrangChu: 51 }, manager))).code).toBe('VALIDATION');
    expect((await err(svc.settings.put({ ...base, soLoTrangChu: 5 }, worker))).code).toBe('FORBIDDEN');
    // client cũ không gửi trường này => về 10, không lỗi
    expect((await svc.settings.put(base, manager)).soLoTrangChu).toBe(10);
  });

  it('dữ liệu cài đặt đã lưu từ bản cũ (chưa có soLoTrangChu) vẫn đọc được, giữ nguyên các giá trị cũ', async () => {
    const { svc, db } = await makeApp();
    db.insert(settings).values({ key: 'home_dashboard', valueJson: JSON.stringify({ sapNgay: 9, banMode: '2', banMonths: 2, datMode: 'upcoming', datNgay: 4, tonMode: 'ready' }), updatedAt: 'x' }).run();
    expect(await svc.settings.get()).toEqual({ sapNgay: 9, banMode: '2', banMonths: 2, datMode: 'upcoming', datNgay: 4, tonMode: 'ready', soLoTrangChu: 10 });
  });
});

describe('Trợ lý: không nói ngày = tất cả các ngày; "có thể đặt phôi (trước)" = tìm lô còn hàng', () => {
  async function ask(...msgs: string[]) {
    const t = await makeApp(); let cid: string | undefined; const out: any[] = [];
    for (const message of msgs) {
      const r = await t.app.inject({ method: 'POST', url: '/agent/chat', payload: { conversation_id: cid, message } });
      const j = r.json(); cid = j.conversation_id; out.push(j);
    }
    return out;
  }
  it('thống kê không có ngày: không giới hạn tháng hiện tại', async () => {
    const { svc } = await makeApp();
    // thêm lô cấy ở tháng khác: phải được tính
    await svc.batches.create({ strain_id: 1, total_kg: 7, production_date: '2026-10-05' }, manager);
    const [r] = await ask('thống kê tất cả sò tím 30 (t30)');
    expect(r.text).toMatch(/^Thống kê tất cả các ngày \(Sò tím 30\)/);
    expect(r.text).toMatch(/1 lô, 30 bịch cấy/);
    const s = await svc.stats.compute({ strain: 't30' });
    expect(s.total_batches).toBe(2); expect(s.total_planted).toBe(37);
  });
  it('"tìm tất cả sò tím 30 (t30)" liệt kê lô ở mọi ngày', async () => {
    const [r] = await ask('tìm tất cả sò tím 30 (t30)');
    expect(r.text).toMatch(/Có 1 lô Sò tím 30 \(t30\) \(tất cả các ngày\): 20261201-01/);
    expect(r.links.find((l: any) => l.type === 'open_kho')).toBeTruthy();
  });
  it.each(['tìm tất cả sò tím 30 (t30), có thể đặt phôi', 'tìm tất cả sò tím 30 (t30), có thể đặt phôi trước', 'Tìm sò tím 30 muốn đặt trước'])('"%s" là tìm lô còn hàng, không phải lệnh đặt', async (m) => {
    const [r] = await ask(m);
    expect(r.kind).toBe('text');
    expect(r.text).toMatch(/Có 1 lô Sò tím 30 \(t30\) còn hàng, có thể đặt \(tất cả các ngày\): 20261201-01 \(30kg, cấy 01\/12\/2026, còn 15 bịch\)/);
  });
  it('"đã đặt trước" vẫn là các đơn đã có (RESERVED)', async () => {
    const [r] = await ask('thống kê sò tím 30 đã đặt trước');
    expect(r.text).toMatch(/• đã đặt|đã đặt 4 bịch/);
    expect(r.text).not.toMatch(/tồn chưa đặt/);
  });
});
