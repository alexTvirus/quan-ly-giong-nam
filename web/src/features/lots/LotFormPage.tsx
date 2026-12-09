import { CheckCircle2, Plus } from 'lucide-react';
import { useMushroom } from '../../state/MushroomStore';
import { fmt } from '../../shared/utils/date';
import { giongLabel, lotGiongLabel } from '../../shared/types';

export default function LotFormPage() {
  const s = useMushroom();
  return (
    <div>
      <h1 className="text-[clamp(24px,4vw,36px)] font-extrabold">Phòng cấy giống</h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">Chỉ cần chọn loại giống, số lượng và ngày cấy. 1 kg = 1 bịch.</p>
      <div className="mx-auto mt-4 max-w-[640px]">
        {s.createdLotInfo && (
          <div className="mb-4 rounded-2xl border-2 border-[var(--green)] bg-[var(--green-soft)] p-4">
            <p className="flex items-center gap-2 font-bold text-[17px]"><CheckCircle2 size={20} className="text-[var(--green)]" /> Đã tạo lô {s.createdLotInfo.maLo}</p>
            <p className="mt-1.5 text-[14px] leading-relaxed">{lotGiongLabel(s.createdLotInfo)} • {s.createdLotInfo.tongKg} kg • {s.createdLotInfo.tongBich} bịch • Cấy {fmt(s.createdLotInfo.ngayCay)} • Sẵn bán {fmt(s.ngaySanSang(s.createdLotInfo))}{s.createdLotInfo.nguoiCay ? ` • Người cấy: ${s.createdLotInfo.nguoiCay}` : ''}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button onClick={() => { s.setSelectedLot(s.createdLotInfo!.maLo); s.setTab('kho'); }} className="rounded-xl bg-[var(--green)] px-4 py-3 text-[14px] font-bold text-white">Xem trong Phòng quản lý giống →</button>
              <button onClick={() => s.setCreatedLotInfo(null)} className="rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-[14px] font-bold">Tạo lô khác</button>
            </div>
          </div>
        )}
        <form onSubmit={s.handleCreateLotForm} className="rounded-2xl bg-white p-4 shadow-sm">
          {s.editingLotId ? (
            <div>
              <h2 className="flex items-center gap-2 text-[18px] font-bold"><Plus size={20} /> Sửa lô giống - {s.editingLotId}</h2>
              <p className="mt-2 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-[14px]">Đang sửa lô đã tạo. Lưu sẽ cập nhật lô này, không tạo lô mới.</p>
            </div>
          ) : (
            <h2 className="flex items-center gap-2 text-[18px] font-bold"><Plus size={20} /> Tạo lô mới</h2>
          )}
          <label className="mt-4 block text-[14px] font-semibold">Loại giống<select value={s.fGiong} onChange={e => { s.handleFGiongChange(e.target.value); }} className="mt-1.5 w-full rounded-xl border border-[var(--line)] px-3 py-3">{s.giongs.map(c => <option key={c.ma} value={c.ma}>{giongLabel(c)} — {c.soNgay} ngày</option>)}</select></label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block text-[14px] font-semibold">Tổng kg<input type="number" min={1} value={s.fKg} onChange={e => { const v = Number(e.target.value); s.setFKg(v); s.setFBich(v); }} className="mt-1.5 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
            <label className="block text-[14px] font-semibold">Tổng bịch<input type="number" min={1} value={s.fBich} onChange={e => s.setFBich(Number(e.target.value))} className="mt-1.5 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
          </div>
          <label className="mt-3 block text-[14px] font-semibold">Ngày cấy<input type="date" value={s.fNgayCay} onChange={e => s.handleFNgayCayChange(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
          <p className="mt-2 text-[13px] text-[var(--muted)]">Ngày sẵn bán do hệ thống tự tính: ngày cấy + {s.fSoNgayMacDinh} ngày ăn giống.</p>
          <label className="mt-3 block text-[14px] font-semibold">Người cấy<input value={s.fNguoiCay} onChange={e => s.setFNguoiCay(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
          <label className="mt-3 block text-[14px] font-semibold">Ghi chú<textarea value={s.fGhiChu} onChange={e => s.setFGhiChu(e.target.value)} rows={2} className="mt-1.5 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
          {s.formError && <p className="mt-3 rounded-xl bg-[var(--red-soft)] px-3 py-2.5 text-[14px] font-semibold text-[var(--red)]">{s.formError}</p>}
          {s.editingLotId ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button type="submit" disabled={s.saving} className="rounded-xl bg-[var(--green)] py-3.5 font-bold text-white disabled:opacity-60">{s.saving ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
              <button type="button" onClick={s.cancelEdit} className="rounded-xl border border-[var(--line)] bg-white py-3.5 font-bold">Hủy sửa</button>
            </div>
          ) : (
            <button disabled={s.saving} className="mt-4 w-full rounded-xl bg-[var(--green)] py-3.5 font-bold text-white disabled:opacity-60">{s.saving ? 'Đang lưu…' : 'Tạo lô'}</button>
          )}
        </form>
      </div>
    </div>
  );
}
