import type { ToolName } from '../tools';

export type SlotStatus = 'missing' | 'filled' | 'invalid' | 'ambiguous';
export type SlotInfo = { required: boolean; status: SlotStatus; value?: unknown; message?: string; options?: { label: string; value: unknown }[] };
export type SlotState = Record<string, SlotInfo>;

export type SlotDef = { name: string; label: string; required: boolean; note?: string };

/** Slot của từng tool ghi. required=false: có mặc định hợp lý, không cần hỏi. */
export const SLOT_DEFS: Record<'create_batch' | 'split_batch' | 'cancel_batch', SlotDef[]> = {
  create_batch: [
    { name: 'strain', label: 'loại giống (tên hoặc ký hiệu)', required: true },
    { name: 'total_kg', label: 'tổng số kg', required: true },
    { name: 'production_date', label: 'ngày cấy', required: true },
    { name: 'ready_date', label: 'ngày sẵn bán', required: false, note: 'không bắt buộc, không hỏi; người cấy nhập tay sau' },
    { name: 'quantity', label: 'số bịch', required: false, note: 'mặc định = số kg' },
    { name: 'planter', label: 'người cấy', required: false, note: 'mặc định = người đang đăng nhập' },
    { name: 'note', label: 'ghi chú', required: false },
  ],
  split_batch: [
    { name: 'batch', label: 'mã lô', required: true },
    { name: 'mode', label: 'đặt trước hay bán ngay', required: true },
    { name: 'customer', label: 'tên người đặt/mua', required: true },
    { name: 'quantity', label: 'số bịch', required: true },
    { name: 'pickup_date', label: 'ngày hẹn lấy', required: false, note: 'mặc định = hôm nay + 5 ngày (chỉ khi đặt trước)' },
  ],
  cancel_batch: [
    { name: 'batch', label: 'mã lô', required: true },
    { name: 'reason', label: 'lý do hủy', required: false },
  ],
};

export const isWriteSlotTool = (t: ToolName): t is keyof typeof SLOT_DEFS => t in SLOT_DEFS;

export function emptySlots(tool: keyof typeof SLOT_DEFS): SlotState {
  return Object.fromEntries(SLOT_DEFS[tool].map((d) => [d.name, { required: d.required, status: 'missing' as SlotStatus }]));
}

/** Rút gọn slot thành chữ cho prompt thực thi. */
export function slotsToPrompt(tool: keyof typeof SLOT_DEFS, slots: SlotState): string {
  return SLOT_DEFS[tool].map((d) => {
    const s = slots[d.name];
    const v = s?.value !== undefined ? ` = ${JSON.stringify(s.value)}` : '';
    return `- ${d.name} (${d.label}${d.required ? ', bắt buộc' : `, tùy chọn${d.note ? ': ' + d.note : ''}`}): ${s?.status ?? 'missing'}${v}${s?.message ? ` — ${s.message}` : ''}`;
  }).join('\n');
}
