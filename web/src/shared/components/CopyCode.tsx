import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useMushroom } from '../../state/MushroomStore';

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fallback bên dưới (http / quyền bị chặn) */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

/** Mã lô: bấm 1 lần là chép vào clipboard (không kích hoạt thao tác của thẻ chứa nó). */
export default function CopyCode({ code, className = '' }: { code: string; className?: string }) {
  const s = useMushroom();
  const [done, setDone] = useState(false);
  async function onClick(e: React.MouseEvent) {
    e.stopPropagation();
    const ok = await copyText(code);
    if (ok) { setDone(true); setTimeout(() => setDone(false), 1500); s.setToast(`Đã chép mã lô ${code}`); }
    else s.setToast('Không chép được, hãy bôi đen mã để chép tay.');
  }
  return (
    <button type="button" onClick={onClick} title="Bấm để chép mã lô" aria-label={`Chép mã lô ${code}`}
      className={`inline-flex items-center gap-1 rounded-lg bg-[var(--cream)] px-2 py-0.5 font-bold hover:bg-[var(--green-soft)] ${className}`}>
      <span className="[overflow-wrap:anywhere]">{code}</span>
      {done ? <Check size={14} className="text-[var(--green)]" /> : <Copy size={14} className="opacity-60" />}
    </button>
  );
}
