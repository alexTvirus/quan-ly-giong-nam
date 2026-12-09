export type Giong = { id: number; ma: string; ten: string; soNgay: number; moTa: string };

export type Lot = {
  maLo: string;
  /** Ký hiệu giống (vd t30). Chỉ dùng để hiển thị/lọc; có thể đổi nên không lưu ở đâu khác ngoài server. */
  maGiong: string;
  tenGiong: string;
  tongKg: number;
  tongBich: number;
  ngayCay: string;
  nguoiCay: string;
  ghiChu: string;
  clientId: string;
  /** Thời điểm tạo lô (ISO) — dùng để xếp “lô mới nhất” ở Trang chủ. */
  ngayTao: string;
  /** Do người cấy nhập tay sau; không có thì undefined (đừng hiển thị). */
  ngaySanSang?: string;
  trangThaiLo?: 'HOAT_DONG' | 'DA_HUY';
  lyDoHuy?: string;
};

export type Alloc = {
  id: number;
  clientId: string;
  maLo: string;
  ten: string;
  soBich: number;
  trangThai: 'DAT_TRUOC' | 'DA_BAN' | 'DA_HUY';
  ngayDat: string;
  ngayHenLay: string;
  ngayBan: string;
  ghiChu?: string;
};

export type DashboardSettings = {
  sapNgay: number;
  banMode: '1' | '2' | '3' | 'custom';
  banMonths: number;
  datMode: 'all' | 'upcoming';
  datNgay: number;
  tonMode: 'all' | 'ready';
  /** Số lô hiển thị ở khối “Lô sắp sẵn bán” (lô mới nhất theo ngày tạo). */
  soLoTrangChu: number;
};

export type Tab = 'home' | 'lots' | 'kho' | 'stats' | 'admin';
/** Trạng thái BỊCH dùng để lọc thống kê. */
export type StatBucket = 'all' | 'AVAILABLE' | 'RESERVED' | 'SOLD';
/** Lô đã tạo + có ngày cấy là SanSang ngay; không còn "chưa sẵn bán". */
export type LotStatus = 'SanSang' | 'HetHang' | 'DaHuy';

export type ChatUi =
  | { type: 'open_stats'; from?: string; to?: string; strain_id?: number; bucket?: string; status?: string }
  | { type: 'open_kho'; strain_id?: number; from?: string; to?: string; status?: string; q?: string; pickup_from?: string; pickup_to?: string; count: number }
  | { type: 'open_batch'; code: string; label?: string };

export type ChatMessage = {
  role: 'user' | 'ai';
  text: string;
  kind?: 'text' | 'question' | 'confirm' | 'result' | 'error';
  confirm?: { pending_id: string; title: string; rows: { label: string; value: string }[] };
  /** Đã bấm Đồng ý / Hủy trên thẻ xác nhận này chưa. */
  resolved?: 'yes' | 'no';
  result?: { type: 'batch_created' | 'allocation_created' | 'batch_cancelled'; batch_code: string };
  ui?: ChatUi;
  links?: ChatUi[];
};

/** Nhãn hiển thị giống thống nhất: "Sò tím 30 (t30)". */
export const giongLabel = (g: { ten: string; ma: string }) => (g.ten.trim().toLowerCase() === g.ma.trim().toLowerCase() ? g.ten : `${g.ten} (${g.ma})`);
export const lotGiongLabel = (l: { tenGiong: string; maGiong: string }) => giongLabel({ ten: l.tenGiong, ma: l.maGiong });
