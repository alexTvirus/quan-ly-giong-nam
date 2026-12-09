import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, DEFAULT_SO_NGAY } from '../shared/constants';
import { lotGiongLabel, type Alloc, type ChatMessage, type DashboardSettings, type Giong, type Lot, type StatBucket, type Tab } from '../shared/types';
import { addDaysISO, banRangeLabel, clampNum, diffDays, fmt, monthEndISO, monthStartISO, monthWindowStart, todayISO } from '../shared/utils/date';
import { removeDiacritics, uid } from '../shared/utils/text';
import { backend, type StatsDto } from '../api/endpoints';
import { errMsg } from '../api/client';
import { toAlloc, toGiong, toLot } from '../api/mappers';
import { speak, startSpeechRecognition } from '../services/speech';
import { daBanOf, daDatOf, ngaySanSangOf, statusOfLot, tonKhoOf } from '../domain/inventory';

export type MushroomStore = {
  tab: Tab; setTab: (t: Tab) => void;
  lots: Lot[]; allocs: Alloc[]; giongs: Giong[]; loading: boolean; loadError: string;
  selectedLot: string | null; setSelectedLot: (v: string | null) => void;
  filterGiong: string; setFilterGiong: (v: string) => void;
  filterTrangThai: string; setFilterTrangThai: (v: string) => void;
  filterTuNgayCay: string; setFilterTuNgayCay: (v: string) => void;
  filterDenNgayCay: string; setFilterDenNgayCay: (v: string) => void;
  filterTuNgayDat: string; setFilterTuNgayDat: (v: string) => void;
  filterDenNgayDat: string; setFilterDenNgayDat: (v: string) => void;
  filterTuNgayHen: string; setFilterTuNgayHen: (v: string) => void;
  filterDenNgayHen: string; setFilterDenNgayHen: (v: string) => void;
  searchLot: string; setSearchLot: (v: string) => void;
  khoPage: number; setKhoPage: (v: number) => void;
  toast: string; setToast: (v: string) => void;
  createdLotInfo: Lot | null; setCreatedLotInfo: (v: Lot | null) => void;
  saving: boolean; saveNote: string; setSaveNote: (v: string) => void;
  assistantOpen: boolean; setAssistantOpen: (v: boolean) => void;
  assistantInput: string; setAssistantInput: (v: string) => void;
  listening: boolean;
  chat: ChatMessage[]; chatBusy: boolean; sendChat: (text?: string) => Promise<void>; answerConfirm: (yes: boolean) => Promise<void>; resetChat: () => void;
  openStats: (from: string | undefined, to: string | undefined, strainId?: number, bucket?: string, status?: string) => void;
  openKho: (f: { strain_id?: number; from?: string; to?: string; status?: string; q?: string; pickup_from?: string; pickup_to?: string }) => void;
  settings: DashboardSettings; draftSettings: DashboardSettings; setDraftSettings: (v: DashboardSettings) => void;
  adminSaving: boolean; adminMsg: string;
  fGiong: string; setFGiong: (v: string) => void; fKg: number; setFKg: (v: number) => void;
  fBich: number; setFBich: (v: number) => void; fNgayCay: string; setFNgayCay: (v: string) => void;
  fNguoiCay: string; setFNguoiCay: (v: string) => void; fGhiChu: string; setFGhiChu: (v: string) => void;
  handleFGiongChange: (maGiong: string) => void; handleFNgayCayChange: (ngayCay: string) => void;
  datTen: string; setDatTen: (v: string) => void; datBich: number; setDatBich: (v: number) => void;
  datHen: string; setDatHen: (v: string) => void; banTen: string; setBanTen: (v: string) => void;
  banBich: number; setBanBich: (v: number) => void; khoError: string; setKhoError: (v: string) => void;
  khoMode: 'dat' | 'ban'; setKhoMode: (v: 'dat' | 'ban') => void;
  editingLotId: string | null; setEditingLotId: (v: string | null) => void;
  formError: string; setFormError: (v: string) => void;
  cancelTarget: Lot | null; setCancelTarget: (v: Lot | null) => void;
  cancelReason: string; setCancelReason: (v: string) => void; cancelSaving: boolean;
  showCancelled: boolean; setShowCancelled: (v: boolean) => void;
  stTu: string; setStTu: (v: string) => void; stDen: string; setStDen: (v: string) => void;
  stGiong: string; setStGiong: (v: string) => void; stTrangThai: string; setStTrangThai: (v: string) => void;
  today: string;
  tonKho: (maLo: string) => number; daBan: (maLo: string) => number; daDat: (maLo: string) => number;
  statusOf: (lot: Lot) => 'SanSang' | 'HetHang' | 'DaHuy';
  ngaySanSang: (lot: Lot) => string | undefined;
  totalTon: number; sapSanSang: Lot[]; choLay: number; daBanTheoCaiDat: number;
  filteredLots: Lot[]; khoTotalPages: number; khoSafePage: number; paginatedLots: Lot[];
  activeKhoFilters: { label: string; clear: () => void }[];
  selected: Lot | undefined; selectedAllocs: Alloc[]; sameTypeOthers: Lot[];
  statsData: StatsDto | null; statsLoading: boolean; statsError: string;
  stBucket: StatBucket; setStBucket: (v: StatBucket) => void;
  previewLots: Lot[];
  fNgaySanSang: string; setFNgaySanSang: (v: string) => void;
  pendingCreate: boolean; setPendingCreate: (v: boolean) => void; confirmCreateLot: () => Promise<void>;
  clearKhoFilters: () => void; goToKhoAll: () => void; goToKhoWithStatus: (s: string) => void; openLotDetail: (maLo: string) => void;
  reloadRecords: () => Promise<void>;
  saveSettings: () => Promise<void>; restoreDefaultSettings: () => Promise<void>;
  saveStrain: (id: number | null, v: { name: string; code: string }) => Promise<boolean>;
  createLot: (payload: { maGiong: string; tongKg: number; tongBich: number; ngayCay: string; nguoiCay: string; ghiChu: string }) => Promise<boolean>;
  createAlloc: (payload: { maLo: string; ten: string; soBich: number; mode: 'RESERVE' | 'SELL'; ngayHenLay?: string }) => Promise<boolean>;
  changeAllocStatus: (a: Alloc, next: 'DA_BAN' | 'DA_HUY') => Promise<void>;
  startEditLot: (lot: Lot) => void; cancelEdit: () => void; confirmCancelLot: () => Promise<void>;
  handleCreateLotForm: (e: React.FormEvent) => void; handleDatPhieu: () => void; handleBanTrucTiep: () => void;
  startListening: () => void;
  navItems: { id: Tab; label: string; icon: any }[];
};

const Ctx = createContext<MushroomStore | null>(null);

export function useMushroom() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useMushroom must be used inside MushroomProvider');
  return v;
}

export function MushroomProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTab] = useState<Tab>('home');
  const [lots, setLots] = useState<Lot[]>([]);
  const [allocs, setAllocs] = useState<Alloc[]>([]);
  const [giongs, setGiongs] = useState<Giong[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedLot, setSelectedLot] = useState<string | null>(null);
  const [filterGiong, setFilterGiong] = useState<string>('all');
  const [filterTrangThai, setFilterTrangThai] = useState<string>('all');
  const [filterTuNgayCay, setFilterTuNgayCay] = useState<string>('');
  const [filterDenNgayCay, setFilterDenNgayCay] = useState<string>('');
  const [filterTuNgayDat, setFilterTuNgayDat] = useState<string>('');
  const [filterDenNgayDat, setFilterDenNgayDat] = useState<string>('');
  const [filterTuNgayHen, setFilterTuNgayHen] = useState<string>('');
  const [filterDenNgayHen, setFilterDenNgayHen] = useState<string>('');
  const [searchLot, setSearchLot] = useState('');
  const [khoPage, setKhoPage] = useState(1);
  useEffect(() => { setKhoPage(1); }, [filterGiong, filterTrangThai, filterTuNgayCay, filterDenNgayCay, filterTuNgayDat, filterDenNgayDat, filterTuNgayHen, filterDenNgayHen, searchLot]);
  const [toast, setToast] = useState<string>('');
  const [createdLotInfo, setCreatedLotInfo] = useState<Lot | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveNote, setSaveNote] = useState('');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInput, setAssistantInput] = useState('');
  const [listening, setListening] = useState(false);
  const WELCOME: ChatMessage = { role: 'ai', kind: 'text', text: 'Chào bạn! Bạn có thể nói hoặc gõ: “Tạo lô t30, 30 ký, cấy hôm nay” hoặc “Đặt 4 bịch lô 20261201-01 cho chị Lan lấy ngày 20/12”. Tôi sẽ hỏi lại phần còn thiếu và hiện thẻ xác nhận trước khi ghi.' };
  const [chat, setChat] = useState<ChatMessage[]>([WELCOME]);
  const [chatBusy, setChatBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>(() => { try { return localStorage.getItem('qlgn_conversation') || undefined; } catch { return undefined; } });
  const voiceRef = useRef(false);
  const idemRef = useRef<Record<string, { body: string; key: string }>>({});
  // Cùng nội dung gửi lại (mạng lỗi, bấm 2 lần) => cùng Idempotency-Key => server không tạo trùng.
  const idemKeyFor = (scope: string, body: unknown) => {
    const b = JSON.stringify(body);
    const cur = idemRef.current[scope];
    if (cur && cur.body === b) return cur.key;
    const key = uid(scope); idemRef.current[scope] = { body: b, key }; return key;
  };
  const clearIdem = (scope: string) => { delete idemRef.current[scope]; };

  const [settings, setSettings] = useState<DashboardSettings>(DEFAULT_SETTINGS);
  const [draftSettings, setDraftSettings] = useState<DashboardSettings>(DEFAULT_SETTINGS);
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminMsg, setAdminMsg] = useState('');

  const [fGiong, setFGiong] = useState('');
  const [fKg, setFKg] = useState<number>(30);
  const [fBich, setFBich] = useState<number>(30);
  const [fNgayCay, setFNgayCay] = useState(todayISO());
  const [fNgaySanSang, setFNgaySanSang] = useState(''); // chỉ dùng khi sửa lô; tạo mới luôn để trống (null)
  const [pendingCreate, setPendingCreate] = useState(false);
  const creatingRef = useRef(false); // chặn bấm liên tiếp tạo trùng lô
  const [fNguoiCay, setFNguoiCay] = useState('Anh Hùng');
  const [fGhiChu, setFGhiChu] = useState('');
  // Ngày sẵn bán do server tự tính (ngày cấy + số ngày ăn giống); form chỉ cần ngày cấy.
  const handleFGiongChange = (maGiong: string) => setFGiong(maGiong);
  const handleFNgayCayChange = (ngayCay: string) => setFNgayCay(ngayCay);

  const [datTen, setDatTen] = useState('');
  const [datBich, setDatBich] = useState<number>(4);
  const [datHen, setDatHen] = useState(addDaysISO(todayISO(), 5));
  const [banTen, setBanTen] = useState('');
  const [banBich, setBanBich] = useState<number>(1);
  const [khoError, setKhoError] = useState('');
  const [khoMode, setKhoMode] = useState<'dat' | 'ban'>('dat');
  const [editingLotId, setEditingLotId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [cancelTarget, setCancelTarget] = useState<Lot | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSaving, setCancelSaving] = useState(false);
  const [showCancelled, setShowCancelled] = useState(true);

  const [stTu, setStTu] = useState(monthStartISO(todayISO()));
  const [stDen, setStDen] = useState(monthEndISO(todayISO()));
  const [stBucket, setStBucket] = useState<StatBucket>('all');
  const [statsData, setStatsData] = useState<StatsDto | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');
  const [stGiong, setStGiong] = useState('all');
  const [stTrangThai, setStTrangThai] = useState('all');

  const today = todayISO();

  // Nguồn sự thật duy nhất là App Server. Không còn dữ liệu mẫu hay file JSON ở frontend.
  async function reloadRecords() {
    const [strains, batches, allocDtos] = await Promise.all([backend.strains(), backend.batches(), backend.allocations()]);
    const gs = strains.map(toGiong);
    setGiongs(gs);
    setLots(batches.map(toLot));
    setAllocs(allocDtos.map(toAlloc));
    setFGiong(cur => (cur && gs.some(g => g.ma === cur) ? cur : gs[0]?.ma || ''));
    // Ký hiệu giống có thể đã đổi: bộ lọc đang giữ ký hiệu cũ thì về "tất cả".
    setFilterGiong(cur => (cur === 'all' || gs.some(g => g.ma === cur) ? cur : 'all'));
    setStGiong(cur => (cur === 'all' || gs.some(g => g.ma === cur) ? cur : 'all'));
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await reloadRecords();
        const loaded = await backend.settings();
        if (cancelled) return;
        setSettings(loaded); setDraftSettings(loaded); setLoadError('');
      } catch (e) {
        if (!cancelled) setLoadError(errMsg(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
      if (conversationId) {
        try {
          const h = await backend.agentHistory(conversationId);
          if (cancelled || !h.messages.length) return;
          const restored: ChatMessage[] = h.messages.map(m => ({ role: m.role === 'user' ? 'user' as const : 'ai' as const, text: m.content, kind: 'text' as const }));
          if (h.pending) restored.push({ role: 'ai', kind: 'confirm', text: 'Lệnh đang chờ xác nhận:', confirm: h.pending });
          setChat([WELCOME, ...restored]);
        } catch { try { localStorage.removeItem('qlgn_conversation'); } catch { /* bỏ qua */ } setConversationId(undefined); }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3200); return () => clearTimeout(t); } }, [toast]);

  function clearKhoFilters() {
    setFilterGiong('all'); setFilterTrangThai('all'); setFilterTuNgayCay(''); setFilterDenNgayCay(''); setFilterTuNgayDat(''); setFilterDenNgayDat(''); setFilterTuNgayHen(''); setFilterDenNgayHen(''); setSearchLot(''); setShowCancelled(true); setKhoPage(1); setKhoError('');
  }
  function goToKhoAll() { clearKhoFilters(); setSelectedLot(null); setTab('kho'); }
  function goToKhoWithStatus(status: string) { clearKhoFilters(); setFilterTrangThai(status); setSelectedLot(null); setTab('kho'); }
  /** Mở tab Phòng quản lý giống với đúng bộ lọc của kết quả trợ lý vừa tìm (giống, khoảng ngày cấy, trạng thái, từ khóa). */
  function openKho(f: { strain_id?: number; from?: string; to?: string; status?: string; q?: string; pickup_from?: string; pickup_to?: string }) {
    clearKhoFilters();
    const g = f.strain_id ? giongs.find(x => x.id === f.strain_id) : undefined;
    if (g) setFilterGiong(g.ma);
    if (f.from) setFilterTuNgayCay(f.from);
    if (f.to) setFilterDenNgayCay(f.to);
    if (f.pickup_from) setFilterTuNgayHen(f.pickup_from);
    if (f.pickup_to) setFilterDenNgayHen(f.pickup_to);
    const st = ({ READY: 'SanSang', SOLD_OUT: 'HetHang', CANCELLED: 'DaHuy' } as Record<string, string>)[f.status ?? ''];
    if (st) setFilterTrangThai(st);
    if (f.q) setSearchLot(f.q);
    setSelectedLot(null); setTab('kho'); setAssistantOpen(false);
  }
  function openLotDetail(maLo: string) { setSelectedLot(maLo); setKhoError(''); setTab('kho'); }

  const tonKho = (maLo: string) => tonKhoOf(lots, allocs, maLo);
  const daBan = (maLo: string) => daBanOf(allocs, maLo);
  const daDat = (maLo: string) => daDatOf(allocs, maLo);
  const statusOf = (lot: Lot) => statusOfLot(lot, lots, allocs, today);
  const ngaySanSang = (lot: Lot) => ngaySanSangOf(lot);

  const totalTon = useMemo(() => lots.reduce((s, l) => {
    if (settings.tonMode === 'ready' && statusOf(l) !== 'SanSang') return s;
    return s + Math.max(0, tonKho(l.maLo));
  }, 0), [lots, allocs, settings.tonMode]);
  const sapSanSang = useMemo(() => lots.filter(l => { const ns = ngaySanSang(l); if (!ns) return false; const d = diffDays(today, ns); return d >= 0 && d <= settings.sapNgay && tonKho(l.maLo) > 0 && l.trangThaiLo !== 'DA_HUY'; }), [lots, allocs, settings.sapNgay]);
  const choLay = useMemo(() => allocs.filter(a => {
    if (a.trangThai !== 'DAT_TRUOC') return false;
    if (settings.datMode === 'all') return true;
    if (!a.ngayHenLay) return false;
    const d = diffDays(today, a.ngayHenLay);
    return d >= 0 && d <= settings.datNgay;
  }).reduce((s, a) => s + a.soBich, 0), [allocs, settings.datMode, settings.datNgay]);
  const daBanTheoCaiDat = useMemo(() => {
    const start = monthWindowStart(today, settings.banMonths);
    return allocs.filter(a => a.trangThai === 'DA_BAN' && a.ngayBan && a.ngayBan >= start && a.ngayBan <= today).reduce((s, a) => s + a.soBich, 0);
  }, [allocs, today, settings.banMonths]);

  const filteredLots = useMemo(() => lots.filter(l => {
    if (!showCancelled && l.trangThaiLo === 'DA_HUY' && filterTrangThai !== 'DaHuy') return false;
    if (filterGiong !== 'all' && l.maGiong !== filterGiong) return false;
    if (filterTrangThai !== 'all' && statusOf(l) !== filterTrangThai) return false;
    if (filterTuNgayCay && l.ngayCay < filterTuNgayCay) return false;
    if (filterDenNgayCay && l.ngayCay > filterDenNgayCay) return false;
    if (filterTuNgayDat || filterDenNgayDat) {
      const has = allocs.some(a => a.maLo === l.maLo && (!filterTuNgayDat || (a.ngayDat && a.ngayDat >= filterTuNgayDat)) && (!filterDenNgayDat || (a.ngayDat && a.ngayDat <= filterDenNgayDat)));
      if (!has) return false;
    }
    if (filterTuNgayHen || filterDenNgayHen) {
      // Ngày hẹn lấy chỉ có nghĩa với đơn đặt trước còn chờ lấy.
      const has = allocs.some(a => a.maLo === l.maLo && a.trangThai === 'DAT_TRUOC' && !!a.ngayHenLay && (!filterTuNgayHen || a.ngayHenLay >= filterTuNgayHen) && (!filterDenNgayHen || a.ngayHenLay <= filterDenNgayHen));
      if (!has) return false;
    }
    if (searchLot) {
      const q = removeDiacritics(searchLot.trim());
      const inAlloc = allocs.some(a => a.maLo === l.maLo && removeDiacritics(a.ten).includes(q));
      if (!removeDiacritics(l.maLo).includes(q) && !removeDiacritics(`${l.tenGiong} ${l.maGiong}`).includes(q) && !inAlloc) return false;
    }
    return true;
  }).sort((a, b) => b.ngayCay.localeCompare(a.ngayCay)), [lots, filterGiong, filterTrangThai, filterTuNgayCay, filterDenNgayCay, filterTuNgayDat, filterDenNgayDat, filterTuNgayHen, filterDenNgayHen, searchLot, allocs, showCancelled]);
  const khoTotalPages = Math.max(1, Math.ceil(filteredLots.length / 10));
  const khoSafePage = Math.min(khoPage, khoTotalPages);
  const paginatedLots = filteredLots.slice((khoSafePage - 1) * 10, khoSafePage * 10);
  const activeKhoFilters: { label: string; clear: () => void }[] = [
    ...(filterGiong !== 'all' ? [{ label: `Loại giống: ${filterGiong}`, clear: () => setFilterGiong('all') }] : []),
    ...(filterTrangThai !== 'all' ? [{ label: `Trạng thái: ${filterTrangThai === 'SanSang' ? 'Sẵn bán' : filterTrangThai === 'DaHuy' ? 'Đã hủy' : 'Hết hàng'}`, clear: () => setFilterTrangThai('all') }] : []),
    ...(filterTuNgayCay || filterDenNgayCay ? [{ label: `Ngày cấy: ${filterTuNgayCay ? fmt(filterTuNgayCay) : '…'} – ${filterDenNgayCay ? fmt(filterDenNgayCay) : '…'}`, clear: () => { setFilterTuNgayCay(''); setFilterDenNgayCay(''); } }] : []),
    ...(filterTuNgayDat || filterDenNgayDat ? [{ label: `Ngày đặt phôi: ${filterTuNgayDat ? fmt(filterTuNgayDat) : '…'} – ${filterDenNgayDat ? fmt(filterDenNgayDat) : '…'}`, clear: () => { setFilterTuNgayDat(''); setFilterDenNgayDat(''); } }] : []),
    ...(filterTuNgayHen || filterDenNgayHen ? [{ label: `Ngày hẹn lấy: ${filterTuNgayHen ? fmt(filterTuNgayHen) : '…'} – ${filterDenNgayHen ? fmt(filterDenNgayHen) : '…'}`, clear: () => { setFilterTuNgayHen(''); setFilterDenNgayHen(''); } }] : []),
    ...(searchLot ? [{ label: `Tìm: ${searchLot}`, clear: () => setSearchLot('') }] : []),
  ];

  const selected = selectedLot ? lots.find(l => l.maLo === selectedLot) : undefined;
  const selectedAllocs = selected ? allocs.filter(a => a.maLo === selected.maLo).sort((a, b) => (b.ngayDat || '').localeCompare(a.ngayDat || '')) : [];
  const sameTypeOthers = selected ? lots.filter(l => l.maLo !== selected.maLo && l.maGiong === selected.maGiong && tonKho(l.maLo) > 0) : [];

  // Thống kê chạy ở server (cùng logic với Agent và MCP). Tải lại khi đổi bộ lọc hoặc dữ liệu lô/đặt/bán thay đổi.
  const STATUS_TO_SERVER: Record<string, string> = { SanSang: 'READY', HetHang: 'SOLD_OUT', DaHuy: 'CANCELLED' };
  useEffect(() => {
    if (tab !== 'stats') return;
    let cancelled = false;
    if (stTu > stDen) { setStatsError('Ngày bắt đầu không được sau ngày kết thúc.'); setStatsData(null); return; }
    setStatsLoading(true);
    const t = setTimeout(async () => {
      try {
        const strain = giongs.find(g => g.ma === stGiong);
        const d = await backend.stats({ from: stTu, to: stDen, strain_id: strain?.id, status: STATUS_TO_SERVER[stTrangThai], bucket: stBucket === 'all' ? undefined : stBucket, limit: 500 });
        if (!cancelled) { setStatsData(d); setStatsError(''); }
      } catch (e) { if (!cancelled) setStatsError(errMsg(e)); }
      finally { if (!cancelled) setStatsLoading(false); }
    }, 200);
    return () => { cancelled = true; clearTimeout(t); };
  }, [tab, stTu, stDen, stGiong, stTrangThai, stBucket, giongs, lots, allocs]);

  // Link tới lô: #/kho/<mã lô>. Mở link là vào thẳng chi tiết lô; mở lô nào thì URL trên thanh địa chỉ đổi theo để copy chia sẻ.
  const hashInit = useRef(false);
  useEffect(() => {
    const apply = () => { const m = window.location.hash.match(/^#\/kho\/([\w-]+)/); if (m) { setSelectedLot(m[1]); setKhoError(''); setTab('kho'); } };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, []);
  useEffect(() => {
    if (!hashInit.current) { hashInit.current = true; return; }
    try {
      if (tab === 'kho' && selectedLot) { const h = `#/kho/${selectedLot}`; if (window.location.hash !== h) window.history.replaceState(null, '', h); }
      else if (window.location.hash.startsWith('#/kho/')) window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch { /* bỏ qua */ }
  }, [tab, selectedLot]);


  async function saveSettings() {
    const normalized: DashboardSettings = {
      sapNgay: clampNum(draftSettings.sapNgay, 1, 30),
      banMode: draftSettings.banMode,
      banMonths: draftSettings.banMode === 'custom' ? clampNum(draftSettings.banMonths, 1, 12) : (draftSettings.banMode === '2' ? 2 : draftSettings.banMode === '3' ? 3 : 1),
      datMode: draftSettings.datMode,
      datNgay: clampNum(draftSettings.datNgay, 1, 30),
      tonMode: draftSettings.tonMode,
      soLoTrangChu: clampNum(Math.round(Number(draftSettings.soLoTrangChu) || 10), 1, 50),
    };
    if (normalized.banMode !== 'custom') normalized.banMonths = normalized.banMode === '2' ? 2 : normalized.banMode === '3' ? 3 : 1;
    setDraftSettings(normalized);
    setSettings(normalized);
    setAdminMsg('');
    setAdminSaving(true);
    try {
      const saved = await backend.saveSettings(normalized);
      setSettings(saved); setDraftSettings(saved);
      setAdminMsg('Đã lưu cài đặt. Trang chủ đã cập nhật.');
      setToast('Đã lưu cài đặt Trang chủ.');
    } catch (e) { setAdminMsg(errMsg(e)); setToast(errMsg(e)); }
    finally { setAdminSaving(false); }
  }
  async function restoreDefaultSettings() {
    setDraftSettings(DEFAULT_SETTINGS);
    setSettings(DEFAULT_SETTINGS);
    setAdminMsg('');
    setAdminSaving(true);
    try {
      await backend.saveSettings(DEFAULT_SETTINGS);
      setAdminMsg('Đã khôi phục mặc định.');
      setToast('Đã khôi phục cài đặt mặc định.');
    } catch (e) { setAdminMsg(errMsg(e)); setToast(errMsg(e)); }
    finally { setAdminSaving(false); }
  }

  /** Thêm/sửa loại giống (tên + ký hiệu + số ngày ăn giống). Server kiểm tra trùng không phân biệt hoa thường. */
  async function saveStrain(id: number | null, v: { name: string; code: string }) {
    const body = { name: v.name.trim(), code: v.code.trim() };
    try {
      if (id === null) await backend.createStrain(body); else await backend.updateStrain(id, body);
      await reloadRecords();
      setToast(id === null ? `Đã thêm giống ${body.name} (${body.code}).` : `Đã lưu giống ${body.name} (${body.code}).`);
      return true;
    } catch (e) { setToast(errMsg(e)); return false; }
  }

  async function createLot(payload: { maGiong: string; tongKg: number; tongBich: number; ngayCay: string; nguoiCay: string; ghiChu: string }): Promise<boolean> {
    const strain = giongs.find(c => c.ma === payload.maGiong);
    if (!strain) { setFormError('Chưa chọn được loại giống.'); return false; }
    const body = { strain_id: strain.id, total_kg: payload.tongKg, quantity: payload.tongBich, production_date: payload.ngayCay, planter: payload.nguoiCay, note: payload.ghiChu };
    setSaving(true); setSaveNote(''); setFormError('');
    try {
      const b = await backend.createBatch(body, idemKeyFor('lot', body));
      clearIdem('lot');
      const lot = toLot(b);
      await reloadRecords();
      setSelectedLot(lot.maLo); setTab('lots'); setCreatedLotInfo(lot);
      const msg = `Đã tạo lô ${lot.maLo} — ${lotGiongLabel(lot)}, ${lot.tongBich} bịch.`;
      setToast(msg); speak(msg);
      return true;
    } catch (e) {
      // Server là nơi chặn: sai giống, sai số, ngày tương lai... Hiện đúng lý do, không lưu tạm giả.
      setFormError(errMsg(e)); setToast(errMsg(e));
      return false;
    } finally { setSaving(false); }
  }

  /** Xóa form sau khi tạo xong để không vô tình bấm tạo lại đúng lô đó. */
  function resetCreateForm() {
    setFGiong(giongs[0]?.ma || ''); setFKg(0); setFBich(0); setFNgayCay(todayISO()); setFNgaySanSang(''); setFGhiChu('');
  }
  async function confirmCreateLot() {
    if (creatingRef.current || saving) return; // đã có một yêu cầu tạo đang chạy
    creatingRef.current = true;
    setPendingCreate(false);
    try {
      const ok = await createLot({ maGiong: fGiong, tongKg: fKg, tongBich: fBich, ngayCay: fNgayCay, nguoiCay: fNguoiCay.trim() || '—', ghiChu: fGhiChu });
      if (ok) resetCreateForm();
    } finally { creatingRef.current = false; }
  }

  async function createAlloc(payload: { maLo: string; ten: string; soBich: number; mode: 'RESERVE' | 'SELL'; ngayHenLay?: string }): Promise<boolean> {
    const body = { customer: payload.ten, quantity: payload.soBich, mode: payload.mode, ...(payload.mode === 'RESERVE' && payload.ngayHenLay ? { pickup_date: payload.ngayHenLay } : {}) };
    setSaving(true);
    try {
      await backend.splitBatch(payload.maLo, body, idemKeyFor(`split-${payload.maLo}`, body));
      clearIdem(`split-${payload.maLo}`);
      await reloadRecords();
      return true;
    } catch (e) { setKhoError(errMsg(e)); return false; }
    finally { setSaving(false); }
  }
  async function changeAllocStatus(a: Alloc, next: 'DA_BAN' | 'DA_HUY') {
    setSaving(true);
    try {
      if (next === 'DA_BAN') await backend.sellAllocation(a.id); else await backend.cancelAllocation(a.id);
      await reloadRecords();
      const msg = next === 'DA_BAN' ? `Đã bán ${a.soBich} bịch cho ${a.ten} từ lô ${a.maLo}.` : `Đã hủy đặt ${a.soBich} bịch của ${a.ten}. Tồn kho đã trả lại.`;
      setToast(msg); speak(msg);
    } catch (e) { setToast(errMsg(e)); }
    finally { setSaving(false); }
  }

  function startEditLot(lot: Lot) {
    if (lot.trangThaiLo === 'DA_HUY') return;
    setEditingLotId(lot.maLo);
    setFGiong(lot.maGiong); setFKg(lot.tongKg); setFBich(lot.tongBich); setFNgayCay(lot.ngayCay);
    setFNguoiCay(lot.nguoiCay); setFGhiChu(lot.ghiChu); setFNgaySanSang(lot.ngaySanSang || '');
    setFormError(''); setCreatedLotInfo(null); setTab('lots');
  }
  function cancelEdit() {
    setEditingLotId(null); setFormError('');
    setFGiong(giongs[0]?.ma || ''); setFKg(30); setFBich(30); setFNgayCay(todayISO());
    setFNguoiCay('Anh Hùng'); setFGhiChu(''); setFNgaySanSang('');
    setTab('kho');
  }
  async function confirmCancelLot() {
    if (!cancelTarget) return;
    const lot = cancelTarget;
    setCancelSaving(true);
    try {
      await backend.cancelBatch(lot.maLo, cancelReason.trim());
      await reloadRecords();
      setToast(`Đã hủy lô ${lot.maLo}.`);
      speak(`Đã hủy lô ${lot.maLo}`);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setCancelSaving(false); setCancelTarget(null); setCancelReason('');
    }
  }
  function handleCreateLotForm(e: React.FormEvent) {
    e.preventDefault();
    if (!fKg || fKg <= 0) { setToast('Vui lòng nhập tổng kg lớn hơn 0.'); return; }
    if (!fBich || fBich <= 0) { setToast('Vui lòng nhập số bịch lớn hơn 0.'); return; }
    if (!fNgayCay) { setToast('Vui lòng chọn ngày cấy.'); return; }
    if (editingLotId) {
      const lot = lots.find(l => l.maLo === editingLotId);
      if (!lot) { setToast('Không tìm thấy lô cần sửa.'); return; }
      if (lot.trangThaiLo === 'DA_HUY') { setFormError('Lô đã hủy không sửa được.'); return; }
      const used = daBan(lot.maLo) + daDat(lot.maLo);
      if (fBich < used) { setFormError('Không thể giảm tổng bịch xuống dưới số đã bán + đã đặt'); return; }
      setFormError('');
      const updated: Lot = { ...lot, maGiong: fGiong, tongKg: fKg, tongBich: fBich, ngayCay: fNgayCay, nguoiCay: fNguoiCay.trim() || '—', ghiChu: fGhiChu, ngaySanSang: fNgaySanSang || undefined };
      const finish = async () => {
        const strain = giongs.find(c => c.ma === updated.maGiong);
        setSaving(true);
        try {
          await backend.updateBatch(updated.maLo, { strain_id: strain?.id, total_kg: updated.tongKg, quantity: updated.tongBich, production_date: updated.ngayCay, ready_date: fNgaySanSang || null, planter: updated.nguoiCay, note: updated.ghiChu });
          await reloadRecords();
          setEditingLotId(null); setSelectedLot(updated.maLo); setTab('kho');
          setToast(`Đã lưu thay đổi cho lô ${updated.maLo}.`); speak(`Đã lưu thay đổi cho lô ${updated.maLo}`);
        } catch (e) { setFormError(errMsg(e)); setToast(errMsg(e)); }
        finally { setSaving(false); }
      };
      finish();
      return;
    }
    // Tạo mới: luôn hỏi xác nhận trước khi ghi (tránh bấm nhầm / bấm liên tục tạo trùng).
    setCreatedLotInfo(null); setPendingCreate(true);
  }

  function handleDatPhieu() {
    if (!selected) return;
    setKhoError('');
    if (!datTen.trim()) { setKhoError('Vui lòng nhập tên người đặt.'); return; }
    if (!datBich || datBich <= 0) { setKhoError('Số bịch phải lớn hơn 0.'); return; }
    if (datBich > tonKho(selected.maLo)) { setKhoError(`Không đủ tồn kho. Lô ${selected.maLo} chỉ còn ${tonKho(selected.maLo)} bịch.`); return; }
    createAlloc({ maLo: selected.maLo, ten: datTen.trim(), soBich: datBich, mode: 'RESERVE', ngayHenLay: datHen }).then(ok => { if (!ok) return; setToast(`Đã đặt ${datBich} bịch lô ${selected.maLo} cho ${datTen.trim()}, hẹn lấy ${fmt(datHen)}.`); speak(`Đã đặt ${datBich} bịch cho ${datTen.trim()}`); setDatTen(''); });
  }
  function handleBanTrucTiep() {
    if (!selected) return; setKhoError('');
    if (!banTen.trim()) { setKhoError('Vui lòng nhập tên người mua.'); return; }
    if (!banBich || banBich <= 0) { setKhoError('Số bịch phải lớn hơn 0.'); return; }
    if (banBich > tonKho(selected.maLo)) { setKhoError(`Không đủ tồn kho. Lô ${selected.maLo} chỉ còn ${tonKho(selected.maLo)} bịch.`); return; }
    createAlloc({ maLo: selected.maLo, ten: banTen.trim(), soBich: banBich, mode: 'SELL' }).then(ok => { if (!ok) return; setToast(`Đã bán trực tiếp ${banBich} bịch cho ${banTen.trim()}.`); speak(`Đã bán ${banBich} bịch cho ${banTen.trim()}`); setBanTen(''); });
  }

  // ---- Trợ lý: mọi câu chat đi qua POST /agent/chat. Frontend không giữ API key, không tự phân tích lệnh.
  async function callAgent(body: { message?: string; confirm?: boolean }) {
    setChatBusy(true);
    try {
      const r = await backend.agentChat({ conversation_id: conversationId, ...body });
      if (r.conversation_id !== conversationId) { setConversationId(r.conversation_id); try { localStorage.setItem('qlgn_conversation', r.conversation_id); } catch { /* bỏ qua */ } }
      setChat(h => [...h, { role: 'ai', text: r.text, kind: r.kind, confirm: r.confirm, result: r.result, ui: r.ui, links: r.links ?? (r.ui ? [r.ui] : undefined) }]);
      if (r.changed) { try { await reloadRecords(); } catch { /* giữ dữ liệu cũ */ } }
      if (voiceRef.current && r.kind !== 'confirm') speak(r.text);
    } catch (e) {
      setChat(h => [...h, { role: 'ai', kind: 'error', text: errMsg(e) }]);
    } finally { setChatBusy(false); voiceRef.current = false; }
  }
  async function sendChat(text?: string) {
    const raw = (text ?? assistantInput).trim();
    if (!raw || chatBusy) return;
    setChat(h => [...h, { role: 'user', text: raw }]);
    setAssistantInput('');
    await callAgent({ message: raw });
  }
  async function answerConfirm(yes: boolean) {
    if (chatBusy) return;
    setChat(h => { const i = h.map(m => m.kind === 'confirm' && !m.resolved).lastIndexOf(true); return i < 0 ? h : h.map((m, k) => k === i ? { ...m, resolved: yes ? 'yes' as const : 'no' as const } : m); });
    await callAgent({ confirm: yes });
  }
  function resetChat() {
    setChat([WELCOME]); setConversationId(undefined);
    try { localStorage.removeItem('qlgn_conversation'); } catch { /* bỏ qua */ }
  }
  function openStats(from: string | undefined, to: string | undefined, strainId?: number, bucket?: string, status?: string) {
    // Trợ lý tìm "tất cả các ngày" (không có ngày) => mở Thống kê với khoảng ngày rất rộng.
    setStTu(from ?? '2000-01-01'); setStDen(to ?? '2099-12-31');
    const g = strainId ? giongs.find(x => x.id === strainId) : undefined;
    setStGiong(g ? g.ma : 'all');
    setStBucket(bucket === 'AVAILABLE' || bucket === 'RESERVED' || bucket === 'SOLD' ? bucket : 'all');
    setStTrangThai(({ READY: 'SanSang', SOLD_OUT: 'HetHang', CANCELLED: 'DaHuy' } as Record<string, string>)[status ?? ''] ?? 'all');
    setTab('stats'); setAssistantOpen(false);
  }
  function startListening() {
    const rec = startSpeechRecognition(
      (t) => { voiceRef.current = true; setAssistantInput(t); sendChat(t); },
      () => setListening(false),
      () => setListening(false),
    );
    if (!rec) { setToast('Trình duyệt chưa hỗ trợ giọng nói, bạn gõ lệnh bên dưới nhé.'); return; }
    setListening(true);
  }

  // Khối “Lô sắp sẵn bán” ở Trang chủ: chỉ lô đã được nhập ngày sẵn bán (tay), ngày đó chưa qua, còn tồn, chưa hủy.
  // Hiển thị N lô MỚI NHẤT theo ngày tạo lô (N cấu hình ở Admin, mặc định 10); cùng thời điểm tạo thì mã lô lớn hơn xếp trước.
  const soLoTrangChu = Math.max(1, settings.soLoTrangChu ?? 10);
  const previewLots = lots
    .filter(l => l.trangThaiLo !== 'DA_HUY' && !!l.ngaySanSang && l.ngaySanSang >= today && tonKho(l.maLo) > 0)
    .sort((a, b) => (b.ngayTao || '').localeCompare(a.ngayTao || '') || b.maLo.localeCompare(a.maLo))
    .slice(0, soLoTrangChu);

  const { Home, Boxes, Store, BarChart3, Settings } = requireIcons();
  const navItems = [
    { id: 'home' as const, label: 'Trang chủ', icon: Home },
    { id: 'lots' as const, label: 'Phòng cấy giống', icon: Boxes },
    { id: 'kho' as const, label: 'Phòng quản lý giống', icon: Store },
    { id: 'stats' as const, label: 'Thống kê', icon: BarChart3 },
    { id: 'admin' as const, label: 'Admin', icon: Settings },
  ];

  const value: MushroomStore = {
    tab, setTab, lots, allocs, giongs, loading, loadError, selectedLot, setSelectedLot,
    filterGiong, setFilterGiong, filterTrangThai, setFilterTrangThai,
    filterTuNgayCay, setFilterTuNgayCay, filterDenNgayCay, setFilterDenNgayCay,
    filterTuNgayDat, setFilterTuNgayDat, filterDenNgayDat, setFilterDenNgayDat,
    filterTuNgayHen, setFilterTuNgayHen, filterDenNgayHen, setFilterDenNgayHen,
    searchLot, setSearchLot, khoPage, setKhoPage, toast, setToast,
    createdLotInfo, setCreatedLotInfo, saving, saveNote, setSaveNote,
    assistantOpen, setAssistantOpen, assistantInput, setAssistantInput,
    listening, chat, chatBusy, sendChat, answerConfirm, resetChat, openStats,
    settings, draftSettings, setDraftSettings, adminSaving, adminMsg,
    fGiong, setFGiong, fKg, setFKg, fBich, setFBich, fNgayCay, setFNgayCay,
    fNguoiCay, setFNguoiCay, fGhiChu, setFGhiChu,
    handleFGiongChange, handleFNgayCayChange,
    datTen, setDatTen, datBich, setDatBich, datHen, setDatHen, banTen, setBanTen,
    banBich, setBanBich, khoError, setKhoError, khoMode, setKhoMode,
    editingLotId, setEditingLotId, formError, setFormError,
    cancelTarget, setCancelTarget, cancelReason, setCancelReason, cancelSaving,
    showCancelled, setShowCancelled,
    stTu, setStTu, stDen, setStDen, stGiong, setStGiong, stTrangThai, setStTrangThai,
    today, tonKho, daBan, daDat, statusOf, ngaySanSang,
    totalTon, sapSanSang, choLay, daBanTheoCaiDat,
    filteredLots, khoTotalPages, khoSafePage, paginatedLots, activeKhoFilters,
    selected, selectedAllocs, sameTypeOthers, statsData, statsLoading, statsError, stBucket, setStBucket,
    previewLots, fNgaySanSang, setFNgaySanSang, pendingCreate, setPendingCreate, confirmCreateLot,
    clearKhoFilters, goToKhoAll, goToKhoWithStatus, openLotDetail, openKho,
    reloadRecords, saveSettings, restoreDefaultSettings,
    saveStrain, createLot, createAlloc, changeAllocStatus, startEditLot, cancelEdit, confirmCancelLot,
    handleCreateLotForm, handleDatPhieu, handleBanTrucTiep,
    startListening, navItems,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function requireIcons() {
  // Import tĩnh ở đầu file sẽ bị circular nếu để trong store, nên import trực tiếp ở đây qua dynamic import đã được bundler xử lý.
  // Thực tế file này import ở top-level trong bản build cuối — hàm này chỉ để giữ navItems gọn.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return { Home: HomeIcon, Boxes: BoxesIcon, Store: StoreIcon, BarChart3: BarChart3Icon, Settings: SettingsIcon };
}

// Icons — import tĩnh để Vite / TS hiểu, đặt cuối file để tránh nhiễu phần logic store ở trên.
import { BarChart3 as BarChart3Icon, Boxes as BoxesIcon, Home as HomeIcon, Settings as SettingsIcon, Store as StoreIcon } from 'lucide-react';
