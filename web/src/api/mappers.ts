// Server dùng tên tiếng Anh (snake_case) cho API/MCP; giao diện giữ nguyên kiểu Lot/Alloc của bản demo.
import type { Alloc, Giong, Lot } from '../shared/types';

export type StrainDto = { id: number; code: string; name: string; description: string; shelf_days: number };
export type BatchDto = {
  id: number; code: string; strain_id: number; strain_name: string; strain_code: string; total_kg: number; quantity: number;
  production_date: string; ready_date: string | null; planter: string; note: string; status: 'ACTIVE' | 'CANCELLED'; cancel_reason: string; created_at: string;
};
export type AllocDto = {
  id: number; batch_code: string; customer: string; quantity: number; status: 'DAT_TRUOC' | 'DA_BAN' | 'DA_HUY';
  order_date: string; pickup_date: string; sold_date: string; note: string;
};

export const toGiong = (s: StrainDto): Giong => ({ id: s.id, ma: s.code, ten: s.name, soNgay: s.shelf_days, moTa: s.description });

export const toLot = (b: BatchDto): Lot => ({
  maLo: b.code, maGiong: b.strain_code, tenGiong: b.strain_name, tongKg: b.total_kg, tongBich: b.quantity, ngayCay: b.production_date,
  nguoiCay: b.planter, ghiChu: b.note, clientId: b.code, ngayTao: b.created_at, ngaySanSang: b.ready_date || undefined,
  trangThaiLo: b.status === 'CANCELLED' ? 'DA_HUY' : 'HOAT_DONG', lyDoHuy: b.cancel_reason,
});

export const toAlloc = (a: AllocDto): Alloc => ({
  id: a.id, clientId: `a${a.id}`, maLo: a.batch_code, ten: a.customer, soBich: a.quantity, trangThai: a.status,
  ngayDat: a.order_date, ngayHenLay: a.pickup_date, ngayBan: a.sold_date, ghiChu: a.note,
});
