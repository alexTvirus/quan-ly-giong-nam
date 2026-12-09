import { useMushroom } from '../../state/MushroomStore';
import { clampNum, banRangeLabel } from '../../shared/utils/date';
import StrainAdmin from './StrainAdmin';

export default function AdminPage() {
  const s = useMushroom();
  const draft = s.draftSettings;
  return (
    <div>
      <h1 className="text-[clamp(24px,4vw,36px)] font-extrabold">Admin — Loại giống và cài đặt Trang chủ</h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">Cài đặt được lưu và áp dụng ngay cho các thẻ ở Trang chủ.</p>
      <div className="mt-4 space-y-4">
        <StrainAdmin />
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">Danh sách “Lô sắp sẵn bán”</h2>
          <label className="mt-3 block text-[14px] font-semibold">Số lô hiển thị
            <input type="number" min={1} max={50} value={draft.soLoTrangChu} onChange={e => s.setDraftSettings({ ...draft, soLoTrangChu: clampNum(Number(e.target.value), 1, 50) })} className="mt-1.5 w-full max-w-[220px] rounded-xl border border-[var(--line)] px-3 py-3" />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {[5, 10, 20].map(n => <button key={n} type="button" onClick={() => s.setDraftSettings({ ...draft, soLoTrangChu: n })} className={`rounded-full border px-3 py-1.5 text-[13px] font-bold ${draft.soLoTrangChu === n ? 'border-[var(--green)] bg-[var(--green-soft)]' : 'border-[var(--line)] bg-white'}`}>{n} lô</button>)}
          </div>
          <p className="mt-2 text-[13px] text-[var(--muted)]">Từ 1 đến 50 lô. Trang chủ hiển thị {draft.soLoTrangChu} lô mới nhất theo ngày tạo lô (chỉ lô còn tồn, đã có ngày sẵn bán chưa qua).</p>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">Thẻ “Sắp sẵn bán”</h2>
          <label className="mt-3 block text-[14px] font-semibold">Số ngày tới
            <input type="number" min={1} max={30} value={draft.sapNgay} onChange={e => s.setDraftSettings({ ...draft, sapNgay: clampNum(Number(e.target.value), 1, 30) })} className="mt-1.5 w-full max-w-[220px] rounded-xl border border-[var(--line)] px-3 py-3" />
          </label>
          <p className="mt-2 text-[13px] text-[var(--muted)]">Từ 1 đến 30 ngày. Trang chủ sẽ hiển thị “Sắp sẵn bán trong {draft.sapNgay} ngày tới”.</p>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">Thẻ “Đã bán”</h2>
          <p className="mt-3 text-[14px] font-semibold">Phạm vi tính</p>
          <div className="mt-2 space-y-2">
            {([['1', 'Tháng hiện tại'], ['2', '2 tháng gần nhất'], ['3', '3 tháng gần nhất'], ['custom', 'Tùy chọn số tháng']] as const).map(([val, label]) => (
              <label key={val} className="flex items-center gap-2 text-[14px]"><input type="radio" name="banMode" checked={draft.banMode === val} onChange={() => s.setDraftSettings({ ...draft, banMode: val, banMonths: val === 'custom' ? draft.banMonths : (val === '2' ? 2 : val === '3' ? 3 : 1) })} className="h-4 w-4 accent-[#14532D]" /> {label}</label>
            ))}
          </div>
          {draft.banMode === 'custom' && (
            <label className="mt-3 block text-[14px] font-semibold">Số tháng (1–12)
              <input type="number" min={1} max={12} value={draft.banMonths} onChange={e => s.setDraftSettings({ ...draft, banMonths: clampNum(Number(e.target.value), 1, 12) })} className="mt-1.5 w-full max-w-[220px] rounded-xl border border-[var(--line)] px-3 py-3" />
            </label>
          )}
          <p className="mt-2 text-[13px] text-[var(--muted)]">Trang chủ sẽ hiển thị “{banRangeLabel(draft)}”.</p>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">Thẻ “Đã đặt chờ lấy”</h2>
          <div className="mt-3 space-y-2">
            <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="datMode" checked={draft.datMode === 'all'} onChange={() => s.setDraftSettings({ ...draft, datMode: 'all' })} className="h-4 w-4 accent-[#14532D]" /> Tất cả đặt trước</label>
            <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="datMode" checked={draft.datMode === 'upcoming'} onChange={() => s.setDraftSettings({ ...draft, datMode: 'upcoming' })} className="h-4 w-4 accent-[#14532D]" /> Chỉ đặt có ngày hẹn lấy trong N ngày tới</label>
          </div>
          {draft.datMode === 'upcoming' && (
            <label className="mt-3 block text-[14px] font-semibold">N (ngày)
              <input type="number" min={1} max={30} value={draft.datNgay} onChange={e => s.setDraftSettings({ ...draft, datNgay: clampNum(Number(e.target.value), 1, 30) })} className="mt-1.5 w-full max-w-[220px] rounded-xl border border-[var(--line)] px-3 py-3" />
            </label>
          )}
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">Thẻ “Tổng bịch tồn kho”</h2>
          <div className="mt-3 space-y-2">
            <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="tonMode" checked={draft.tonMode === 'ready'} onChange={() => s.setDraftSettings({ ...draft, tonMode: 'ready' })} className="h-4 w-4 accent-[#14532D]" /> Chỉ tính lô đã sẵn bán</label>
            <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="tonMode" checked={draft.tonMode === 'all'} onChange={() => s.setDraftSettings({ ...draft, tonMode: 'all' })} className="h-4 w-4 accent-[#14532D]" /> Tính tất cả lô chưa hủy</label>
          </div>
        </div>

        {s.adminMsg && <p className="rounded-xl bg-[var(--green-soft)] px-3 py-2.5 text-[14px] font-semibold text-[var(--green)]">{s.adminMsg}</p>}
        <p className="text-[14px] text-[var(--muted)]">Trang chủ sẽ hiển thị theo cài đặt này</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={s.saveSettings} disabled={s.adminSaving} className="rounded-xl bg-[var(--green)] px-5 py-3.5 font-bold text-white disabled:opacity-60">{s.adminSaving ? 'Đang lưu…' : 'Lưu cài đặt'}</button>
          <button onClick={s.restoreDefaultSettings} disabled={s.adminSaving} className="rounded-xl border border-[var(--line)] bg-white px-5 py-3.5 font-bold disabled:opacity-60">Khôi phục mặc định</button>
        </div>
      </div>
    </div>
  );
}
