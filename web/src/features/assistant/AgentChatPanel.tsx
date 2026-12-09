import { BarChart3, ExternalLink, Loader2, Mic, RotateCcw, Send, Sparkles } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useMushroom } from '../../state/MushroomStore';

export default function AgentChatPanel() {
  const s = useMushroom();
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [s.chat, s.chatBusy]);
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-3">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-[var(--green)] text-white"><Sparkles size={20} /></div>
        <div className="min-w-0 flex-1"><p className="font-bold leading-tight">Trợ lý quản lý giống</p><p className="text-[13px] text-[var(--muted)]">Luôn xác nhận trước khi ghi</p></div>
        <button onClick={s.resetChat} title="Cuộc trò chuyện mới" aria-label="Cuộc trò chuyện mới" className="rounded-full border p-2"><RotateCcw size={16} /></button>
        <button onClick={() => s.setAssistantOpen(false)} aria-label="Đóng trợ lý" className="rounded-full border px-3 py-2 text-sm font-semibold">Đóng</button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {s.chat.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'flex justify-end' : ''}>
            <div className={`max-w-[92%] whitespace-pre-line rounded-2xl px-3 py-2.5 text-[14px] leading-relaxed [overflow-wrap:anywhere] ${m.role === 'user' ? 'bg-[var(--green)] text-white' : m.kind === 'error' ? 'bg-[var(--red-soft)] text-[var(--red)]' : m.kind === 'result' ? 'bg-[var(--green-soft)]' : 'bg-[#F3EEE0] text-[var(--ink)]'}`}><Linkified text={m.text} onOpen={code => { s.openLotDetail(code); s.setAssistantOpen(false); }} /></div>
            {m.confirm && (
              <div className="mt-2 rounded-2xl border-2 border-[var(--amber)] bg-[#FFFBEB] p-3">
                <p className="text-[15px] font-bold">Xác nhận — {m.confirm.title}</p>
                <p className="mt-1 text-[13px] text-[var(--muted)]">Tôi chưa ghi gì cả. Kiểm tra rồi bấm Đồng ý.</p>
                <dl className="mt-2 space-y-1 text-[14px]">
                  {m.confirm.rows.map(r => <div key={r.label} className="flex justify-between gap-3"><dt className="text-[var(--muted)]">{r.label}</dt><dd className="text-right font-semibold [overflow-wrap:anywhere]">{r.value}</dd></div>)}
                </dl>
                {m.resolved ? (
                  <p className="mt-3 text-[13px] font-bold">{m.resolved === 'yes' ? '✓ Đã đồng ý' : '✕ Đã hủy'}</p>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button onClick={() => s.answerConfirm(true)} disabled={s.chatBusy} className="rounded-xl bg-[var(--green)] py-3 font-bold text-white disabled:opacity-60">Đồng ý</button>
                    <button onClick={() => s.answerConfirm(false)} disabled={s.chatBusy} className="rounded-xl border py-3 font-bold disabled:opacity-60">Hủy</button>
                  </div>
                )}
              </div>
            )}
            {m.result && m.result.type !== 'batch_cancelled' && (
              <button onClick={() => { s.openLotDetail(m.result!.batch_code); s.setAssistantOpen(false); }} className="mt-2 flex items-center gap-1.5 rounded-xl bg-[var(--green)] px-3 py-2.5 text-[13px] font-bold text-white"><ExternalLink size={15} /> Xem chi tiết lô {m.result.batch_code}</button>
            )}
            {(m.links ?? (m.ui ? [m.ui] : [])).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {(m.links ?? (m.ui ? [m.ui] : [])).map((u, i) => {
                  const btn = 'flex items-center gap-1.5 rounded-xl border bg-white px-3 py-2 text-[13px] font-bold';
                  if (u.type === 'open_stats') return <button key={i} onClick={() => { s.openStats(u.from, u.to, u.strain_id, u.bucket, u.status); s.setAssistantOpen(false); }} className={btn}><BarChart3 size={15} /> Mở trang Thống kê</button>;
                  if (u.type === 'open_kho') return <button key={i} onClick={() => s.openKho(u)} className={`${btn} border-[var(--green)] text-[var(--green)]`}><ExternalLink size={15} /> Xem {u.count} lô ở Phòng quản lý giống</button>;
                  return <button key={i} onClick={() => { s.openLotDetail(u.code); s.setAssistantOpen(false); }} className={btn}><ExternalLink size={15} /> {u.label ?? `Lô ${u.code}`}</button>;
                })}
              </div>
            )}
          </div>
        ))}
        {s.chatBusy && <div className="flex items-center gap-2 text-[13px] text-[var(--muted)]"><Loader2 size={16} className="animate-spin" /> Đang xử lý…</div>}
        <div ref={endRef} />
      </div>
      <div className="border-t border-[var(--line)] p-3">
        <div className="flex gap-2">
          <input value={s.assistantInput} onChange={e => s.setAssistantInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') s.sendChat(); }} maxLength={1000} placeholder="Gõ lệnh, ví dụ: Đặt 4 bịch lô 20261201-01 cho chị Lan..." className="min-w-0 flex-1 rounded-xl border border-[var(--line)] px-3 py-3 text-[15px]" />
          <button onClick={() => s.sendChat()} disabled={s.chatBusy} aria-label="Gửi lệnh" className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--green)] text-white disabled:opacity-60"><Send size={20} /></button>
        </div>
        <button onClick={s.startListening} className={`mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 font-bold ${s.listening ? 'bg-[var(--red)] text-white' : 'bg-[var(--amber)] text-[#2A1A00]'}`}><Mic size={20} /> {s.listening ? 'Đang nghe…' : 'Bấm để nói'}</button>
        <p className="mt-2 text-center text-[12px] text-[var(--muted)]">Trợ lý chỉ gợi ý — bạn luôn là người quyết định ghi.</p>
      </div>
    </div>
  );
}

/** Biến link lô (#/kho/MÃ hoặc URL tuyệt đối kết thúc bằng #/kho/MÃ) trong tin nhắn thành link bấm được. */
function Linkified({ text, onOpen }: { text: string; onOpen: (code: string) => void }) {
  const parts = text.split(/((?:https?:\/\/\S*?)?#\/kho\/[\w-]+|\b\d{8}-\d{2}\b)/g);
  return <>{parts.map((p, i) => {
    const m = p.match(/#\/kho\/([\w-]+)$/) ?? p.match(/^(\d{8}-\d{2})$/);
    if (!m) return <span key={i}>{p}</span>;
    const bare = /^\d{8}-\d{2}$/.test(p);
    return <a key={i} href={`#/kho/${m[1]}`} onClick={e => { e.preventDefault(); onOpen(m[1]); }} className="font-bold underline">{bare ? p : `Mở lô ${m[1]}`}</a>;
  })}</>;
}
