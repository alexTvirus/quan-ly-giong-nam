import { lotGiongLabel } from '../../shared/types';
import { useMushroom } from '../../state/MushroomStore';
import { fmt } from '../../shared/utils/date';

export default function CancelLotModal() {
  const s = useMushroom();
  const lot = s.cancelTarget;
  if (!lot) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 pt-[max(1rem,var(--safe-area-inset-top))] pb-4">
      <div className="flex min-h-full items-center justify-center px-3">
        <div className="w-full max-w-[560px] rounded-3xl bg-white p-5 shadow-2xl">
          <h2 className="text-[20px] font-extrabold">Hủy lô giống</h2>
          <p className="mt-1 text-[14px] text-[var(--muted)]">Bạn chắc chắn muốn hủy lô này? Hành động này không xóa lịch sử đã bán.</p>
          <div className="mt-4 space-y-1.5 rounded-2xl bg-[var(--cream)] p-4 text-[14px]">
            <p><b>Mã lô:</b> <span className="[overflow-wrap:anywhere]">{lot.maLo}</span></p>
            <p><b>Loại giống:</b> {lotGiongLabel(lot)}</p>
            <p><b>Ngày cấy:</b> {fmt(lot.ngayCay)}</p>
            {lot.ngaySanSang && <p><b>Ngày sẵn bán:</b> {fmt(lot.ngaySanSang)}</p>}
            <p><b>Tổng bịch:</b> {lot.tongBich}</p>
            <p><b>Đã bán:</b> {s.daBan(lot.maLo)} bịch &nbsp;•&nbsp; <b>Đã đặt:</b> {s.daDat(lot.maLo)} bịch &nbsp;•&nbsp; <b>Còn tồn:</b> {s.tonKho(lot.maLo)} bịch</p>
          </div>
          {(s.daBan(lot.maLo) > 0 || s.daDat(lot.maLo) > 0) && (
            <p className="mt-3 rounded-xl bg-[var(--red-soft)] px-3 py-3 text-[14px] font-semibold text-[var(--red)]">Lô này đã có {s.daBan(lot.maLo)} bịch đã bán và {s.daDat(lot.maLo)} bịch đã đặt. Hủy lô sẽ chuyển toàn bộ đặt trước còn lại sang Đã hủy và không tính vào tồn kho nữa.</p>
          )}
          <label className="mt-4 block text-[14px] font-semibold">Lý do hủy <span className="font-normal text-[var(--muted)]">(không bắt buộc)</span><input value={s.cancelReason} onChange={e => s.setCancelReason(e.target.value)} placeholder="Ví dụ: Phôi hỏng, khách hủy…" className="mt-1.5 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={() => { s.setCancelTarget(null); s.setCancelReason(''); }} disabled={s.cancelSaving} className="rounded-xl border border-[var(--line)] bg-white py-3.5 font-bold disabled:opacity-60">Hủy bỏ</button>
            <button onClick={s.confirmCancelLot} disabled={s.cancelSaving} className="rounded-xl bg-[var(--red)] py-3.5 font-bold text-white disabled:opacity-60">{s.cancelSaving ? 'Đang hủy…' : 'Xác nhận hủy lô'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
