// QUY TẮC GỐC của bản demo, giữ nguyên: Tồn kho = Tổng bịch − Đã bán − Đã đặt. Không lưu sẵn, luôn tính.
// Lô đã hủy = 0. Hủy chỉ đổi trạng thái, không xóa dòng.
export type AllocStatus = 'DAT_TRUOC' | 'DA_BAN' | 'DA_HUY';
export type BatchStatus = 'ACTIVE' | 'CANCELLED';
export type Readiness = 'READY' | 'NOT_READY' | 'SOLD_OUT' | 'CANCELLED';

export function stockOf(batch: { quantity: number; status: BatchStatus }, sold: number, reserved: number): number {
  if (batch.status === 'CANCELLED') return 0;
  return batch.quantity - sold - reserved;
}

export function readinessOf(batch: { status: BatchStatus; readyDate: string }, stock: number, today: string): Readiness {
  if (batch.status === 'CANCELLED') return 'CANCELLED';
  if (stock <= 0) return 'SOLD_OUT';
  return batch.readyDate <= today ? 'READY' : 'NOT_READY';
}
