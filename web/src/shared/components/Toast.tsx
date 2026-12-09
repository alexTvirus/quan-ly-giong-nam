import { useMushroom } from '../../state/MushroomStore';

export default function Toast() {
  const s = useMushroom();
  if (!s.toast) return null;
  return <div className="fixed bottom-5 left-1/2 z-[60] w-[calc(100%-32px)] max-w-[520px] -translate-x-1/2 rounded-2xl bg-[var(--ink)] px-4 py-3.5 text-center text-[14px] font-semibold text-white shadow-2xl [overflow-wrap:anywhere]">{s.toast}</div>;
}
