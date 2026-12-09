import { giongLabel, lotGiongLabel } from '../../shared/types';
import CopyCode from '../../shared/components/CopyCode';
import { CheckCircle2, HandCoins, Search, XCircle } from 'lucide-react';
import { useMushroom } from '../../state/MushroomStore';
import { fmt } from '../../shared/utils/date';

export default function KhoPage() {
  const s = useMushroom();
  const selected = s.selected;
  return (
    <div>
      <h1 className="text-[clamp(24px,4vw,36px)] font-extrabold">Phòng quản lý giống</h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">Chọn một lô để đặt, bán hoặc hủy. Một lô chia cho nhiều người. Tồn kho = Tổng bịch − Đã bán − Đã đặt.</p>
      <div className="mt-4 space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-[var(--line)] px-3"><Search size={18} className="shrink-0 text-[var(--muted)]" /><input value={s.searchLot} onChange={e => s.setSearchLot(e.target.value)} placeholder="Tìm mã lô, loại giống, tên người đặt…" className="w-full py-3 outline-none" /></div>
          <label className="flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-1 text-[14px] font-semibold">Loại giống <select value={s.filterGiong} onChange={e => s.setFilterGiong(e.target.value)} className="py-2 font-semibold"><option value="all">Tất cả loại giống</option>{s.giongs.map(c => <option key={c.ma} value={c.ma}>{giongLabel(c)}</option>)}</select></label>
          <label className="flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-1 text-[14px] font-semibold">Trạng thái <select value={s.filterTrangThai} onChange={e => { s.setFilterTrangThai(e.target.value); if (e.target.value === 'DaHuy') s.setShowCancelled(true); }} className="py-2 font-semibold"><option value="all">Tất cả trạng thái</option><option value="SanSang">Sẵn bán</option><option value="HetHang">Hết hàng</option><option value="DaHuy">Đã hủy</option></select></label>
          <label className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-3 text-[14px] font-semibold"><input type="checkbox" checked={s.showCancelled} onChange={e => s.setShowCancelled(e.target.checked)} className="h-4 w-4 accent-[#14532D]" /> Hiện lô đã hủy</label>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <fieldset className="rounded-xl border border-[var(--line)] p-3">
            <legend className="px-1 text-[13px] font-bold">Lọc theo ngày cấy</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[13px] font-semibold">Từ ngày cấy<input type="date" value={s.filterTuNgayCay} onChange={e => s.setFilterTuNgayCay(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--line)] px-2 py-2.5" /></label>
              <label className="block text-[13px] font-semibold">Đến ngày cấy<input type="date" value={s.filterDenNgayCay} onChange={e => s.setFilterDenNgayCay(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--line)] px-2 py-2.5" /></label>
            </div>
          </fieldset>
          <fieldset className="rounded-xl border border-[var(--line)] p-3">
            <legend className="px-1 text-[13px] font-bold">Lọc theo ngày đặt phôi</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[13px] font-semibold">Từ ngày đặt phôi<input type="date" value={s.filterTuNgayDat} onChange={e => s.setFilterTuNgayDat(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--line)] px-2 py-2.5" /></label>
              <label className="block text-[13px] font-semibold">Đến ngày đặt phôi<input type="date" value={s.filterDenNgayDat} onChange={e => s.setFilterDenNgayDat(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--line)] px-2 py-2.5" /></label>
            </div>
          </fieldset>
          <fieldset className="rounded-xl border border-[var(--line)] p-3">
            <legend className="px-1 text-[13px] font-bold">Lọc theo ngày hẹn lấy</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[13px] font-semibold">Từ ngày hẹn lấy<input type="date" value={s.filterTuNgayHen} onChange={e => s.setFilterTuNgayHen(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--line)] px-2 py-2.5" /></label>
              <label className="block text-[13px] font-semibold">Đến ngày hẹn lấy<input type="date" value={s.filterDenNgayHen} onChange={e => s.setFilterDenNgayHen(e.target.value)} className="mt-1 w-full rounded-lg border border-[var(--line)] px-2 py-2.5" /></label>
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--muted)]">Chỉ tính đơn đặt trước còn chờ lấy.</p>
          </fieldset>
        </div>
        {s.activeKhoFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold text-[var(--muted)]">Đang lọc:</span>
            {s.activeKhoFilters.map((f, i) => <button key={i} onClick={f.clear} className="rounded-full bg-[var(--green-soft)] px-3 py-1.5 text-[12px] font-bold">{f.label} ×</button>)}
            <button onClick={s.clearKhoFilters} className="rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-[12px] font-bold">Xóa lọc</button>
          </div>
        )}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_1fr] lg:items-start">
        <div className="space-y-3">
          {s.lots.length === 0 && (
            <div className="rounded-2xl bg-white p-5 text-center shadow-sm">
              <p className="font-bold">Chưa có lô nào.</p>
              <p className="mt-1 text-[14px] text-[var(--muted)]">Hãy tạo lô mới ở Phòng cấy giống trước.</p>
              <button onClick={() => s.setTab('lots')} className="mt-3 rounded-xl bg-[var(--green)] px-4 py-3 text-[14px] font-bold text-white">Tạo lô mới</button>
            </div>
          )}
          {s.lots.length > 0 && s.filteredLots.length === 0 && <p className="rounded-xl bg-white p-5 text-center">Không có lô nào khớp bộ lọc.</p>}
          {s.paginatedLots.map(l => {
            const st = s.statusOf(l);
            return (
              <div key={l.maLo} onClick={() => { s.setSelectedLot(l.maLo); s.setKhoError(''); }} className={`w-full cursor-pointer rounded-2xl border p-3 text-left ${s.selectedLot === l.maLo ? 'border-[var(--green)] bg-white ring-2 ring-[var(--green)]' : 'bg-white border-[var(--line)]'}`}>
                <span className="flex flex-wrap items-start justify-between gap-2"><span className="flex flex-wrap items-center gap-1.5 font-bold"><CopyCode code={l.maLo} /> <span>• {lotGiongLabel(l)}</span></span><span className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${st === 'SanSang' ? 'bg-[var(--green-soft)] text-[var(--green)]' : st === 'HetHang' ? 'bg-[var(--red-soft)] text-[var(--red)]' : st === 'DaHuy' ? 'bg-gray-200 text-gray-700' : ''}`}>{st === 'SanSang' ? 'Sẵn bán' : st === 'HetHang' ? 'Hết hàng' : 'Đã hủy'}</span></span>
                <span className="mt-1 block text-[13px] text-[var(--muted)]">Cấy {fmt(l.ngayCay)}{l.ngaySanSang ? ` • Sẵn bán ${fmt(l.ngaySanSang)}` : ''} • Người cấy: {l.nguoiCay}</span>
                {l.ghiChu && <span className="mt-1 block text-[13px] [overflow-wrap:anywhere]">{l.ghiChu}</span>}
                {l.trangThaiLo === 'DA_HUY' && l.lyDoHuy && <span className="mt-1 block text-[13px] [overflow-wrap:anywhere]">Lý do hủy: {l.lyDoHuy}</span>}
                <span className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[13px]">
                  <span className="rounded-lg bg-[var(--cream)] py-2"><span className="block text-[11px] text-[var(--muted)]">Tổng</span><b>{l.tongBich}</b></span>
                  <span className="rounded-lg bg-[var(--cream)] py-2"><span className="block text-[11px] text-[var(--muted)]">Đã bán</span><b>{s.daBan(l.maLo)}</b></span>
                  <span className="rounded-lg bg-[var(--cream)] py-2"><span className="block text-[11px] text-[var(--muted)]">Đã đặt</span><b>{s.daDat(l.maLo)}</b></span>
                  <span className="rounded-lg bg-[var(--green)] py-2 text-white"><span className="block text-[11px] opacity-90">Còn tồn</span><b>{s.tonKho(l.maLo)}</b></span>
                </span>
              </div>
            );
          })}
          {s.filteredLots.length > 0 && (
            <div className="rounded-2xl bg-white p-3 shadow-sm">
              <p className="text-center text-[13px] font-bold">Trang {s.khoSafePage} / {s.khoTotalPages} - Tổng {s.filteredLots.length} lô</p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                <button onClick={() => s.setKhoPage(Math.max(1, s.khoSafePage - 1))} disabled={s.khoSafePage <= 1} className="rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] font-bold disabled:opacity-40">Trước</button>
                {Array.from({ length: s.khoTotalPages }, (_, i) => i + 1).map(p => <button key={p} onClick={() => s.setKhoPage(p)} aria-current={p === s.khoSafePage ? 'page' : undefined} className={`min-w-[36px] rounded-lg px-2.5 py-2 text-[13px] font-bold ${p === s.khoSafePage ? 'bg-[var(--green)] text-white' : 'border border-[var(--line)] bg-white'}`}>{p}</button>)}
                <button onClick={() => s.setKhoPage(Math.min(s.khoTotalPages, s.khoSafePage + 1))} disabled={s.khoSafePage >= s.khoTotalPages} className="rounded-lg border border-[var(--line)] px-3 py-2 text-[13px] font-bold disabled:opacity-40">Sau</button>
              </div>
            </div>
          )}
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          {!selected && s.lots.length === 0 && (
            <div className="text-center">
              <p className="text-[18px] font-bold">Chưa có lô nào.</p>
              <p className="mt-1 text-[14px] text-[var(--muted)]">Hãy tạo lô mới ở Phòng cấy giống trước.</p>
              <button onClick={() => s.setTab('lots')} className="mt-3 rounded-xl bg-[var(--green)] px-4 py-3 text-[14px] font-bold text-white">Tạo lô mới</button>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button disabled className="rounded-xl border border-[var(--line)] bg-white px-3 py-3 text-[14px] font-bold disabled:opacity-50">Đặt phôi</button>
                <button disabled className="rounded-xl border border-[var(--line)] bg-white px-3 py-3 text-[14px] font-bold disabled:opacity-50">Bán trực tiếp</button>
                <button disabled className="rounded-xl border border-[var(--line)] bg-white px-3 py-3 text-[14px] font-bold disabled:opacity-50">Sửa thông tin lô giống</button>
                <button disabled className="rounded-xl bg-[var(--red)] px-3 py-3 text-[14px] font-bold text-white disabled:opacity-50">Hủy lô giống</button>
              </div>
            </div>
          )}
          {!selected && s.lots.length > 0 && (
            <div className="py-6 text-center">
              <p className="text-[18px] font-bold">Chưa chọn lô nào. Hãy bấm vào 1 lô ở danh sách để xem chi tiết.</p>
              <p className="mt-1 text-[14px] text-[var(--muted)]">Chi tiết chỉ mở khi bạn bấm vào đúng lô đó.</p>
            </div>
          )}
          {selected && (
            <>
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="flex flex-wrap items-center gap-2 text-[20px] font-bold"><CopyCode code={selected.maLo} /> <span>• {lotGiongLabel(selected)}</span></h2><p className="mt-1 text-[14px] text-[var(--muted)]">Cấy {fmt(selected.ngayCay)}{selected.ngaySanSang ? ` • Sẵn bán ${fmt(selected.ngaySanSang)}` : ''} • Người cấy {selected.nguoiCay}</p></div><span className="rounded-full bg-[var(--green-soft)] px-3 py-1.5 text-[13px] font-bold">Còn tồn {s.tonKho(selected.maLo)} bịch</span></div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button onClick={() => s.startEditLot(selected)} disabled={selected.trangThaiLo === 'DA_HUY'} title={selected.trangThaiLo === 'DA_HUY' ? 'Lô đã hủy không sửa được' : 'Sửa thông tin lô giống'} className="rounded-xl border border-[var(--line)] bg-white px-3 py-3 text-[14px] font-bold disabled:cursor-not-allowed disabled:opacity-50">Sửa thông tin lô giống</button>
            {selected.trangThaiLo !== 'DA_HUY' ? <button onClick={() => { s.setCancelTarget(selected); s.setCancelReason(selected.lyDoHuy || ''); }} className="rounded-xl bg-[var(--red)] px-3 py-3 text-[14px] font-bold text-white">Hủy lô giống</button> : <span className="grid place-items-center rounded-xl bg-gray-200 px-3 py-3 text-[14px] font-bold text-gray-700">Đã hủy{selected.lyDoHuy ? ` — ${selected.lyDoHuy}` : ''}</span>}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-xl bg-[var(--cream)] py-3"><p className="text-[12px] text-[var(--muted)]">Tổng</p><p className="text-[18px] font-extrabold">{selected.tongBich}</p></div><div className="rounded-xl bg-[var(--cream)] py-3"><p className="text-[12px] text-[var(--muted)]">Đã bán</p><p className="text-[18px] font-extrabold">{s.daBan(selected.maLo)}</p></div><div className="rounded-xl bg-[var(--cream)] py-3"><p className="text-[12px] text-[var(--muted)]">Đã đặt</p><p className="text-[18px] font-extrabold">{s.daDat(selected.maLo)}</p></div></div>

          <div className="mt-4 flex gap-2"><button onClick={() => s.setKhoMode('dat')} className={`flex-1 rounded-xl py-3 font-bold ${s.khoMode === 'dat' ? 'bg-[var(--green)] text-white' : 'bg-[var(--cream)]'}`}>Đặt phôi</button><button onClick={() => s.setKhoMode('ban')} className={`flex-1 rounded-xl py-3 font-bold ${s.khoMode === 'ban' ? 'bg-[var(--green)] text-white' : 'bg-[var(--cream)]'}`}>Bán trực tiếp</button></div>
          {s.khoError && <div className="mt-3 rounded-xl bg-[var(--red-soft)] p-3 text-[14px] font-semibold text-[var(--red)]">{s.khoError}{s.sameTypeOthers.length > 0 && <div className="mt-2 font-normal text-[var(--ink)]">Gợi ý lô cùng loại còn hàng:<div className="mt-1.5 flex flex-wrap gap-2">{s.sameTypeOthers.map(o => <button key={o.maLo} onClick={() => { s.setSelectedLot(o.maLo); s.setKhoError(''); }} className="rounded-full bg-white px-3 py-2 text-[13px] font-bold">{o.maLo} • còn {s.tonKho(o.maLo)}</button>)}</div></div>}</div>}

          {s.khoMode === 'dat' ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <label className="block text-[14px] font-semibold">Tên người đặt<input value={s.datTen} onChange={e => s.setDatTen(e.target.value)} placeholder="Ví dụ: Chị Lan" className="mt-1 w-full rounded-xl border px-3 py-3" /></label>
              <label className="block text-[14px] font-semibold">Số bịch<input type="number" min={1} value={s.datBich} onChange={e => s.setDatBich(Number(e.target.value))} className="mt-1 w-full rounded-xl border px-3 py-3" /></label>
              <label className="block text-[14px] font-semibold">Ngày hẹn lấy<input type="date" value={s.datHen} onChange={e => s.setDatHen(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-3" /></label>
              <button onClick={s.handleDatPhieu} disabled={s.saving} className="rounded-xl bg-[var(--amber)] py-3.5 font-bold sm:col-span-3 disabled:opacity-60">Đặt phôi — {s.datBich || 0} bịch</button>
            </div>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="block text-[14px] font-semibold">Tên người mua<input value={s.banTen} onChange={e => s.setBanTen(e.target.value)} placeholder="Ví dụ: Khách lẻ" className="mt-1 w-full rounded-xl border px-3 py-3" /></label>
              <label className="block text-[14px] font-semibold">Số bịch bán<input type="number" min={1} value={s.banBich} onChange={e => s.setBanBich(Number(e.target.value))} className="mt-1 w-full rounded-xl border px-3 py-3" /></label>
              <button onClick={s.handleBanTrucTiep} disabled={s.saving} className="rounded-xl bg-[var(--green)] py-3.5 font-bold text-white sm:col-span-2 disabled:opacity-60"><HandCoins size={18} className="mr-1 inline" /> Bán trực tiếp — {s.banBich || 0} bịch</button>
            </div>
          )}

          <h3 className="mt-5 font-bold">Danh sách chia phôi — {s.selectedAllocs.length} dòng</h3>
          <div className="mt-2 space-y-2">
            {s.selectedAllocs.length === 0 && <p className="rounded-xl bg-[var(--cream)] p-4 text-[14px]">Lô này chưa có ai đặt. Bạn đặt dòng đầu tiên ở trên nhé.</p>}
            {s.selectedAllocs.map(a => (
              <div key={a.clientId} className="rounded-xl border border-[var(--line)] p-3">
                <div className="flex flex-wrap items-center gap-2"><b className="[overflow-wrap:anywhere]">{a.ten}</b><span className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${a.trangThai === 'DA_BAN' ? 'bg-[var(--green-soft)] text-[var(--green)]' : a.trangThai === 'DAT_TRUOC' ? 'bg-[var(--amber-soft)]' : 'bg-gray-100 text-gray-600'}`}>{a.trangThai === 'DA_BAN' ? 'Đã bán' : a.trangThai === 'DAT_TRUOC' ? 'Đặt trước' : 'Đã hủy'}</span><span className="ml-auto font-extrabold">{a.soBich} bịch</span></div>
                <p className="mt-1 text-[13px] text-[var(--muted)]">Đặt {fmt(a.ngayDat)}{a.ngayHenLay ? ` • Hẹn lấy ${fmt(a.ngayHenLay)}` : ''}{a.ngayBan ? ` • Bán ${fmt(a.ngayBan)}` : ''}</p>
                {a.trangThai === 'DAT_TRUOC' && <div className="mt-2 grid grid-cols-2 gap-2"><button onClick={() => s.changeAllocStatus(a, 'DA_BAN')} disabled={s.saving} className="rounded-lg bg-[var(--green)] py-2.5 text-[14px] font-bold text-white"><CheckCircle2 size={16} className="mr-1 inline" /> Bán từ đặt trước</button><button onClick={() => s.changeAllocStatus(a, 'DA_HUY')} disabled={s.saving} className="rounded-lg border py-2.5 text-[14px] font-bold"><XCircle size={16} className="mr-1 inline" /> Hủy đặt</button></div>}
              </div>
            ))}
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
