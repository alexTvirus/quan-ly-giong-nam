import { lotGiongLabel } from '../../shared/types';
import { CalendarDays, ChevronRight, Clock, Mic, Package, TrendingUp } from 'lucide-react';
import { useMushroom } from '../../state/MushroomStore';
import { fmt } from '../../shared/utils/date';
import { banRangeLabel } from '../../shared/utils/date';

export default function HomePage() {
  const s = useMushroom();
  return (
    <div>
      <h1 className="text-[clamp(24px,4vw,36px)] font-extrabold leading-tight">Hôm nay trại có gì sẵn bán?</h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">Ngày {fmt(s.today)} • Tồn kho tính tự động: Tổng bịch − Đã bán − Đã đặt.</p>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button onClick={s.goToKhoAll} className="rounded-2xl bg-white p-4 text-left shadow-sm hover:border-[var(--green)] border border-transparent"><div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--muted)]"><Package size={16} /> Tổng bịch tồn kho</div><p className="mt-2 text-[clamp(28px,5vw,38px)] font-extrabold leading-none">{s.totalTon}</p><p className="mt-1 text-[13px] text-[var(--muted)]">bịch • {s.settings.tonMode === 'ready' ? 'Chỉ lô đã sẵn bán' : 'Tất cả lô chưa hủy'}</p></button>
        <button onClick={s.goToKhoAll} className="rounded-2xl bg-white p-4 text-left shadow-sm hover:border-[var(--green)] border border-transparent"><div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--muted)]"><Clock size={16} /> Sắp sẵn bán trong {s.settings.sapNgay} ngày tới</div><p className="mt-2 text-[clamp(28px,5vw,38px)] font-extrabold leading-none">{s.sapSanSang.reduce((sum, l) => sum + Math.max(0, s.tonKho(l.maLo)), 0)}</p><p className="mt-1 text-[13px] text-[var(--muted)]">bịch • {s.sapSanSang.length} lô</p></button>
        <button onClick={s.goToKhoAll} className="rounded-2xl bg-[var(--amber-soft)] p-4 text-left shadow-sm hover:border-[var(--green)] border border-transparent"><div className="flex items-center gap-2 text-[13px] font-semibold"><CalendarDays size={16} /> Đã đặt chờ lấy</div><p className="mt-2 text-[clamp(28px,5vw,38px)] font-extrabold leading-none">{s.choLay}</p><p className="mt-1 text-[13px]">{s.settings.datMode === 'all' ? 'bịch • Tất cả đặt trước' : `bịch • Hẹn lấy trong ${s.settings.datNgay} ngày tới`}</p></button>
        <button onClick={s.goToKhoAll} className="rounded-2xl bg-[var(--green)] p-4 text-left text-white shadow-sm"><div className="flex items-center gap-2 text-[13px] font-semibold opacity-90"><TrendingUp size={16} /> Đã bán</div><p className="mt-2 text-[clamp(28px,5vw,38px)] font-extrabold leading-none">{s.daBanTheoCaiDat}</p><p className="mt-1 text-[13px] opacity-90">bịch • {banRangeLabel(s.settings)}</p></button>
      </div>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-[18px] font-bold">Lô sắp sẵn bán</h2><p className="text-[12px] text-[var(--muted)]">{s.settings.soLoTrangChu ?? 10} lô mới nhất theo ngày tạo</p></div><button onClick={s.goToKhoAll} className="flex items-center gap-1 text-[14px] font-bold text-[var(--green)]">Xem tất cả lô <ChevronRight size={16} /></button></div>
        <div className="mt-3 space-y-2">
          {s.previewLots.length === 0 && <p className="rounded-xl bg-[var(--cream)] p-4 text-[14px]">Chưa có lô nào được nhập ngày sẵn bán sắp tới.</p>}
          {s.previewLots.map(l => (
            <button key={l.maLo} onClick={() => s.openLotDetail(l.maLo)} className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] px-3 py-3 text-left hover:border-[var(--green)]">
              <span className="min-w-0 flex-1"><span className="block font-bold [overflow-wrap:anywhere]">{l.maLo} • {lotGiongLabel(l)}</span><span className="text-[13px] text-[var(--muted)]">Cấy {fmt(l.ngayCay)} • {l.ngaySanSang ? ` • Sẵn bán ${fmt(l.ngaySanSang)}` : ''}</span></span>
              <span className="rounded-full bg-[var(--green-soft)] px-3 py-1.5 text-[13px] font-bold">Còn {s.tonKho(l.maLo)} bịch</span>
              <ChevronRight size={18} className="text-[var(--muted)]" />
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl bg-white p-4 shadow-sm"><h2 className="font-bold">Ví dụ chia lô</h2><p className="mt-2 text-[14px] leading-relaxed text-[var(--muted)]">Ví dụ: Lô 10 bịch có thể chia A 4, B 4, C 2. Để chia, hãy chọn lô, rồi thêm từng người đặt.</p></div>
        <div className="rounded-2xl bg-white p-4 shadow-sm"><h2 className="font-bold">Bắt đầu nhanh</h2><div className="mt-3 grid grid-cols-2 gap-2"><button onClick={() => s.setTab('lots')} className="rounded-xl border border-[var(--line)] px-3 py-3 font-bold">+ Tạo lô mới</button><button onClick={s.goToKhoAll} className="rounded-xl border border-[var(--line)] px-3 py-3 font-bold">Đặt / Bán phôi</button></div><p className="mt-3 text-[13px] text-[var(--muted)]">Mọi thao tác đều lưu qua hệ thống lưu trữ của ứng dụng.</p></div>
      </div>

      <button onClick={() => s.setAssistantOpen(true)} className="mt-5 flex w-full items-center justify-center gap-3 rounded-2xl bg-[var(--green)] py-4 text-[16px] font-bold text-white shadow-lg"><Mic size={22} /> Bấm để nói với trợ lý</button>
    </div>
  );
}
