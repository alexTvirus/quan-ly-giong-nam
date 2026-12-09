import { useMushroom } from '../../state/MushroomStore';

export default function Header() {
  const s = useMushroom();
  return (
    <header data-safe-area-sticky-top style={{ top: 'var(--safe-area-inset-top)' }} className="sticky z-30 border-b border-[var(--line)] bg-[var(--cream)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-3 px-3 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green)] text-xl text-white">🍄</div>
          <div><p className="text-[11px] font-bold tracking-[0.14em] text-[var(--green)]">QUẢN LÝ GIỐNG NẤM</p><p className="text-[13px] text-[var(--muted)]">Trại giống • Web trước, Android sau</p></div>
        </div>
        <nav className="order-3 flex w-full gap-2 overflow-x-auto no-scrollbar sm:order-none sm:ml-auto sm:w-auto">
          {s.navItems.map(n => <button key={n.id} onClick={() => s.setTab(n.id)} className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-[14px] font-bold ${s.tab === n.id ? 'bg-[var(--green)] text-white' : 'bg-white text-[var(--ink)] border border-[var(--line)]'}`}><n.icon size={17} />{n.label}</button>)}
        </nav>
      </div>
    </header>
  );
}
