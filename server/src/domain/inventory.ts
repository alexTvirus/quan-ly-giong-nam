// QUY TẮC GỐC của bản demo, giữ nguyên: Tồn kho = Tổng bịch − Đã bán − Đã đặt. Không lưu sẵn, luôn tính.
// Lô đã hủy = 0. Hủy chỉ đổi trạng thái, không xóa dòng.
export type AllocStatus = 'DAT_TRUOC' | 'DA_BAN' | 'DA_HUY';
export type BatchStatus = 'ACTIVE' | 'CANCELLED';
/** Lô đã tạo + có ngày cấy là SẴN BÁN ngay (không còn "chưa sẵn bán"). Ngày sẵn bán chỉ là ghi chú nhập tay, có thể trống. */
export type Readiness = 'READY' | 'SOLD_OUT' | 'CANCELLED';

export function stockOf(batch: { quantity: number; status: BatchStatus }, sold: number, reserved: number): number {
  if (batch.status === 'CANCELLED') return 0;
  return batch.quantity - sold - reserved;
}

export function readinessOf(batch: { status: BatchStatus }, stock: number): Readiness {
  if (batch.status === 'CANCELLED') return 'CANCELLED';
  if (stock <= 0) return 'SOLD_OUT';
  return 'READY';
}
