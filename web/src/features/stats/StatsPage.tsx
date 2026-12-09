import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { useMushroom } from '../../state/MushroomStore';
import { addDaysISO, fmt, monthEndISO, monthStartISO, todayISO } from '../../shared/utils/date';
import { giongLabel, type StatBucket } from '../../shared/types';

const BUCKETS: { v: StatBucket; label: string }[] = [
  { v: 'all', label: 'Tất cả' },
  { v: 'AVAILABLE', label: 'Tồn chưa đặt' },
  { v: 'RESERVED', label: 'Đã đặt trước' },
  { v: 'SOLD', label: 'Đã bán' },
];
const BADGE: Record<string, string> = {
  AVAILABLE: 'bg-emerald-100 text-emerald-800',
  RESERVED: 'bg-amber-100 text-amber-800',
  SOLD: 'bg-sky-100 text-sky-800',
};
const BADGE_LABEL: Record<string, string> = { AVAILABLE: 'Tồn chưa đặt', RESERVED: 'Đã đặt trước', SOLD: 'Đã bán' };

export default function StatsPage() {
  const s = useMushroom();
  const d = s.statsData;
  const [copied, setCopied] = useState('');
  const today = todayISO();
  const preset = (a: string, b: string) => { s.setStTu(a); s.setStDen(b); };

  function open(code: string, e: React.MouseEvent) {
    e.preventDefault();
    s.openLotDetail(code);
  }
  async function copy(code: string, link: string) {
    const url = /^https?:/.test(link) ? link : `${window.location.origin}${window.location.pathname}#/kho/${code}`;
    try { await navigator.clipboard.writeText(url); setCopied(code); setTimeout(() => setCopied(''), 1500); } catch { /* bỏ qua */ }
  }

  const cards: [string, number | undefined, StatBucket | null][] = [
    ['Tổng lô đã cấy', d?.total_batches, null],
    ['Tổng bịch đã cấy', d?.total_planted, null],
    ['Đã bán', d?.sold, 'SOLD'],
    ['Đã đặt trước', d?.reserved, 'RESERVED'],
    ['Tồn chưa đặt', d?.stock, 'AVAILABLE'],
  ];

  return (
    <div>
      <h1 className="text-[clamp(24px,4vw,36px)] font-extrabold">Thống kê</h1>
      <p className="mt-1 text-[15px] text-[var(--muted)]">Lọc theo ngày, loại giống, trạng thái bịch. Bấm mã lô để mở đúng vị trí lô trong kho.</p>

      <div className="mt-4 flex flex-wrap gap-2">
        <label className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[14px] font-semibold">Từ <input type="date" value={s.stTu} onChange={e => s.setStTu(e.target.value)} className="py-1" /></label>
        <label className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[14px] font-semibold">Đến <input type="date" value={s.stDen} onChange={e => s.setStDen(e.target.value)} className="py-1" /></label>
        <select value={s.stGiong} onChange={e => s.setStGiong(e.target.value)} className="rounded-xl bg-white px-3 py-3 font-semibold"><option value="all">Tất cả loại giống</option>{s.giongs.map(c => <option key={c.ma} value={c.ma}>{giongLabel(c)}</option>)}</select>
        <select value={s.stTrangThai} onChange={e => s.setStTrangThai(e.target.value)} className="rounded-xl bg-white px-3 py-3 font-semibold"><option value="all">Mọi trạng thái lô</option><option value="SanSang">Sẵn bán</option><option value="HetHang">Hết hàng</option><option value="DaHuy">Đã hủy</option></select>
      </div>

      <div className="mt-2 flex flex-wrap gap-2 text-[13px]">
        <button type="button" onClick={() => preset(today, today)} className="rounded-full bg-white px-3 py-1.5 font-semibold">Hôm nay</button>
        <button type="button" onClick={() => preset(addDaysISO(today, -6), today)} className="rounded-full bg-white px-3 py-1.5 font-semibold">7 ngày qua</button>
        <button type="button" onClick={() => preset(monthStartISO(today), monthEndISO(today))} className="rounded-full bg-white px-3 py-1.5 font-semibold">Tháng này</button>
      </div>

      <div role="tablist" aria-label="Trạng thái bịch" className="mt-3 inline-flex flex-wrap gap-1 rounded-2xl bg-white p-1">
        {BUCKETS.map(b => (
          <button key={b.v} type="button" role="tab" aria-selected={s.stBucket === b.v} onClick={() => s.setStBucket(b.v)}
            className={`rounded-xl px-3 py-2 text-[14px] font-bold ${s.stBucket === b.v ? 'bg-[var(--green)] text-white' : 'text-[var(--muted)]'}`}>{b.label}</button>
        ))}
      </div>

      {s.statsError && <p className="mt-3 rounded-xl bg-red-50 p-3 text-[14px] text-red-700">{s.statsError}</p>}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {cards.map(([label, val, b]) => (
          <button key={label} type="button" disabled={!b} onClick={() => b && s.setStBucket(s.stBucket === b ? 'all' : b)}
            className={`rounded-2xl bg-white p-4 text-left shadow-sm ${b && s.stBucket === b ? 'ring-2 ring-[var(--green)]' : ''}`}>
            <p className="text-[13px] text-[var(--muted)]">{label}</p>
            <p className="mt-1 text-[30px] font-extrabold leading-none">{val ?? '–'}</p>
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">Kết quả {s.statsLoading && <span className="text-[13px] font-normal text-[var(--muted)]">đang tải…</span>}</h2>
        {d && d.items.length === 0 && <p className="mt-2 text-[14px] text-[var(--muted)]">Không có bịch nào khớp bộ lọc.</p>}
        {d && d.items.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[14px]">
              <thead className="text-[12px] uppercase text-[var(--muted)]"><tr><th className="py-2 pr-3">Trạng thái</th><th className="pr-3">Lô</th><th className="pr-3">Giống</th><th className="pr-3 text-right">Số bịch</th><th className="pr-3">Khách</th><th className="pr-3">Ngày</th><th /></tr></thead>
              <tbody>
                {d.items.map((it, i) => (
                  <tr key={`${it.batch_code}-${it.bucket}-${i}`} className="border-t border-black/5">
                    <td className="py-2 pr-3"><span className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${BADGE[it.bucket]}`}>{BADGE_LABEL[it.bucket]}</span></td>
                    <td className="pr-3"><a href={`#/kho/${it.batch_code}`} onClick={e => open(it.batch_code, e)} className="font-bold text-[var(--green)] underline">{it.batch_code}</a></td>
                    <td className="pr-3">{it.strain_name}</td>
                    <td className="pr-3 text-right font-semibold">{it.quantity}</td>
                    <td className="pr-3">{it.customer ?? '–'}</td>
                    <td className="pr-3 whitespace-nowrap">{fmt(it.date)} <span className="text-[12px] text-[var(--muted)]">({it.date_label})</span>{it.pickup_date && <span className="block text-[12px] text-[var(--muted)]">Hẹn lấy {fmt(it.pickup_date)}</span>}</td>
                    <td><button type="button" title="Sao chép link" onClick={() => copy(it.batch_code, it.link)} className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-black/5"><Link2 size={16} />{copied === it.batch_code && <span className="ml-1 text-[12px]">Đã chép</span>}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.items_truncated && <p className="mt-2 text-[12px] text-[var(--muted)]">Hiển thị {d.items.length}/{d.items_total} dòng. Thu hẹp bộ lọc để xem đủ.</p>}
          </div>
        )}
      </div>

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">Theo loại giống</h2>
        <div className="mt-4 space-y-4">
          {(!d || d.by_strain.length === 0) && <p>Không có dữ liệu trong khoảng lọc.</p>}
          {d?.by_strain.map(r => { const max = Math.max(1, ...d.by_strain.map(x => x.planted)); return (
            <div key={r.strain_id}><div className="flex flex-wrap justify-between gap-2"><b>{r.strain_name}</b><span className="text-[13px] text-[var(--muted)]">Cấy {r.planted} • Bán {r.sold} • Đặt {r.reserved} • Tồn {r.stock}</span></div><div className="mt-1.5 h-4 overflow-hidden rounded-full bg-[var(--cream)]"><div className="h-full rounded-full bg-[var(--green)]" style={{ width: `${Math.round((r.planted / max) * 100)}%` }} /></div></div>
          ); })}
        </div>
      </div>
    </div>
  );
}
