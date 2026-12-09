import { useState } from 'react';
import { useMushroom } from '../../state/MushroomStore';

type Draft = { name: string; code: string; shelfDays: number };

/** Quản lý loại giống: tên thường + ký hiệu. Đổi ký hiệu ở đây là xong, lô/đặt/bán cũ tự theo (chúng lưu theo id giống). */
export default function StrainAdmin() {
  const s = useMushroom();
  const [edits, setEdits] = useState<Record<number, Draft>>({});
  const [nw, setNw] = useState<Draft>({ name: '', code: '', shelfDays: 15 });
  const [busy, setBusy] = useState(false);
  const cls = 'w-full rounded-xl border border-[var(--line)] px-3 py-2.5';

  async function save(id: number | null, d: Draft) {
    setBusy(true);
    const ok = await s.saveStrain(id, d);
    setBusy(false);
    if (ok) { if (id === null) setNw({ name: '', code: '', shelfDays: 15 }); else setEdits(e => { const { [id]: _, ...rest } = e; return rest; }); }
  }

  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-bold">Loại giống: tên và ký hiệu</h2>
      <p className="mt-1 text-[13px] text-[var(--muted)]">Ký hiệu (vd t30, p45, nm) và tên đều dùng được khi nói với trợ lý. Đổi ký hiệu không ảnh hưởng lô đã tạo. Số ngày ăn giống mới chỉ áp dụng cho lô tạo/sửa sau đó.</p>
      <div className="mt-3 space-y-2">
        <div className="hidden grid-cols-[1fr_120px_110px_90px] gap-2 text-[12px] font-semibold text-[var(--muted)] sm:grid"><span>Tên giống</span><span>Ký hiệu</span><span>Ngày ăn giống</span><span /></div>
        {s.giongs.map(g => {
          const d = edits[g.id] ?? { name: g.ten, code: g.ma, shelfDays: g.soNgay };
          const dirty = !!edits[g.id] && (d.name !== g.ten || d.code !== g.ma || d.shelfDays !== g.soNgay);
          const set = (p: Partial<Draft>) => setEdits(e => ({ ...e, [g.id]: { ...d, ...p } }));
          return (
            <div key={g.id} className="grid gap-2 sm:grid-cols-[1fr_120px_110px_90px]">
              <input aria-label={`Tên giống ${g.ten}`} value={d.name} onChange={e => set({ name: e.target.value })} className={cls} />
              <input aria-label={`Ký hiệu giống ${g.ten}`} value={d.code} onChange={e => set({ code: e.target.value })} className={cls} />
              <input aria-label={`Số ngày ăn giống ${g.ten}`} type="number" min={1} max={120} value={d.shelfDays} onChange={e => set({ shelfDays: Number(e.target.value) })} className={cls} />
              <button type="button" disabled={!dirty || busy || !d.name.trim() || !d.code.trim()} onClick={() => save(g.id, d)} className="rounded-xl bg-[var(--green)] px-3 py-2.5 text-[14px] font-bold text-white disabled:opacity-40">Lưu</button>
            </div>
          );
        })}
      </div>
      <div className="mt-4 border-t border-[var(--line)] pt-3">
        <p className="text-[14px] font-semibold">Thêm giống mới</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_120px_110px_90px]">
          <input aria-label="Tên giống mới" placeholder="Tên, vd Sò xám 30" value={nw.name} onChange={e => setNw({ ...nw, name: e.target.value })} className={cls} />
          <input aria-label="Ký hiệu giống mới" placeholder="Ký hiệu" value={nw.code} onChange={e => setNw({ ...nw, code: e.target.value })} className={cls} />
          <input aria-label="Số ngày ăn giống mới" type="number" min={1} max={120} value={nw.shelfDays} onChange={e => setNw({ ...nw, shelfDays: Number(e.target.value) })} className={cls} />
          <button type="button" disabled={busy || !nw.name.trim() || !nw.code.trim()} onClick={() => save(null, nw)} className="rounded-xl border border-[var(--green)] px-3 py-2.5 text-[14px] font-bold text-[var(--green)] disabled:opacity-40">Thêm</button>
        </div>
      </div>
    </div>
  );
}
