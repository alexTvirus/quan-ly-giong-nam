import { MessageSquareText, X } from 'lucide-react';
import Header from '../shared/components/Header';
import Footer from '../shared/components/Footer';
import Toast from '../shared/components/Toast';
import CancelLotModal from '../shared/components/CancelLotModal';
import AgentChatPanel from '../features/assistant/AgentChatPanel';
import HomePage from '../features/home/HomePage';
import LotFormPage from '../features/lots/LotFormPage';
import KhoPage from '../features/kho/KhoPage';
import StatsPage from '../features/stats/StatsPage';
import AdminPage from '../features/admin/AdminPage';
import { useMushroom } from '../state/MushroomStore';

export default function AppShell() {
  const s = useMushroom();
  return (
    <div data-safe-area-inset-root style={{ boxSizing: 'border-box', paddingTop: 'var(--safe-area-inset-top)' }} className="min-h-screen bg-[var(--cream)]">
      <Header />
      <div className="mx-auto max-w-[1300px] px-3 py-4 sm:px-5">
        <main className="min-w-0">
          {s.loadError && <div className="mb-3 rounded-xl bg-[var(--red-soft)] p-3 text-[14px] font-semibold text-[var(--red)]">{s.loadError}</div>}
          {s.loading && <p className="mb-3 text-[14px] text-[var(--muted)]">Đang tải dữ liệu…</p>}
          {s.tab === 'home' && <HomePage />}
          {s.tab === 'admin' && <AdminPage />}
          {s.tab === 'lots' && <LotFormPage />}
          {s.tab === 'kho' && <KhoPage />}
          {s.tab === 'stats' && <StatsPage />}
          <Footer />
        </main>
      </div>

      {s.assistantOpen && (
        <div role="dialog" aria-label="Trợ lý quản lý giống" className="fixed z-50 overflow-hidden bg-white shadow-2xl inset-0 sm:inset-auto sm:bottom-24 sm:right-5 sm:h-[min(640px,calc(100vh-8rem))] sm:w-[400px] sm:rounded-2xl sm:border sm:border-[var(--line)]" style={{ paddingTop: 'var(--safe-area-inset-top)' }}>
          <AgentChatPanel />
        </div>
      )}

      <CancelLotModal />
      <Toast />
      <button onClick={() => s.setAssistantOpen(!s.assistantOpen)} aria-label={s.assistantOpen ? 'Đóng trợ lý' : 'Mở trợ lý quản lý giống'} aria-expanded={s.assistantOpen} className={`fixed bottom-5 right-4 z-[60] items-center gap-2 rounded-full bg-[var(--amber)] px-5 py-4 font-bold text-[#2A1A00] shadow-xl sm:right-5 ${s.assistantOpen ? 'hidden sm:flex' : 'flex'}`}>{s.assistantOpen ? <X size={22} /> : <MessageSquareText size={22} />}<span className="hidden sm:inline">{s.assistantOpen ? 'Đóng' : 'Trợ lý'}</span></button>
    </div>
  );
}
