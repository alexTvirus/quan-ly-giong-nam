import { DEFAULT_SO_NGAY } from '../shared/constants';
import { addDaysISO } from '../shared/utils/date';
import type { Alloc, Lot, LotStatus } from '../shared/types';

// Tồn kho KHÔNG lưu sẵn — luôn tính: Tổng bịch − Đã bán − Đã đặt.
// Lô đã hủy = 0. Đây là quy tắc gốc của bản demo, giữ nguyên.
export function ngaySanSangOf(lot: Lot) {
  // Server luôn trả ready_date; fallback chỉ để an toàn.
  return lot.ngaySanSang || addDaysISO(lot.ngayCay, DEFAULT_SO_NGAY);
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

export function statusOfLot(lot: Lot, lots: Lot[], allocs: Alloc[], today: string): LotStatus {
  if (lot.trangThaiLo === 'DA_HUY') return 'DaHuy';
  if (tonKhoOf(lots, allocs, lot.maLo) <= 0) return 'HetHang';
  return lot.ngayCay && ngaySanSangOf(lot) <= today ? 'SanSang' : 'ChuaSanSang';
}
