import type { Alloc, Lot, LotStatus } from '../shared/types';

// Tồn kho KHÔNG lưu sẵn — luôn tính: Tổng bịch − Đã bán − Đã đặt.
// Lô đã hủy = 0. Đây là quy tắc gốc của bản demo, giữ nguyên.
export function ngaySanSangOf(lot: Lot): string | undefined {
  return lot.ngaySanSang || undefined; // không tự suy ra: null thì không hiển thị
}

export function daBanOf(allocs: Alloc[], maLo: string) {
  return allocs.filter((a) => a.maLo === maLo && a.trangThai === 'DA_BAN').reduce((s, a) => s + a.soBich, 0);
}

export function daDatOf(allocs: Alloc[], maLo: string) {
  return allocs.filter((a) => a.maLo === maLo && a.trangThai === 'DAT_TRUOC').reduce((s, a) => s + a.soBich, 0);
}

export function tonKhoOf(lots: Lot[], allocs: Alloc[], maLo: string) {
  const lot = lots.find((l) => l.maLo === maLo);
  if (!lot) return 0;
  if (lot.trangThaiLo === 'DA_HUY') return 0;
  const used = allocs
    .filter((a) => a.maLo === maLo && (a.trangThai === 'DA_BAN' || a.trangThai === 'DAT_TRUOC'))
    .reduce((s, a) => s + a.soBich, 0);
  return lot.tongBich - used;
}

export function statusOfLot(lot: Lot, lots: Lot[], allocs: Alloc[], _today?: string): LotStatus {
  if (lot.trangThaiLo === 'DA_HUY') return 'DaHuy';
  if (tonKhoOf(lots, allocs, lot.maLo) <= 0) return 'HetHang';
  return 'SanSang'; // còn hàng và chưa hủy là sẵn bán, không phụ thuộc ngày sẵn bán
}
