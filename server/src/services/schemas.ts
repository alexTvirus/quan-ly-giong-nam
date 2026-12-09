import { z } from 'zod';
import { isValidISO } from '../domain/dates';
import { AppError } from './errors';

/** Enum không phân biệt hoa thường: "reserve" = "RESERVE". */
export const ci = <T extends [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(values));
const READINESS = ['READY', 'SOLD_OUT', 'CANCELLED'] as const;

export const isoDate = z.string().refine(isValidISO, { message: 'Ngày phải đúng dạng YYYY-MM-DD và có thật.' });

export const createStrainInput = z.object({
  name: z.string().trim().min(1, 'Thiếu tên giống').max(80),
  /** Ký hiệu giống (vd t30, p45, nm). Đổi được bất cứ lúc nào; logic chỉ dùng strain.id. */
  code: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  shelf_days: z.number().int().min(1).max(120).optional(),
});

export const updateStrainInput = createStrainInput.partial().refine((v) => Object.keys(v).length > 0, { message: 'Không có trường nào để sửa.' });

export const createBatchInput = z.object({
  strain_id: z.number().int().positive(),
  total_kg: z.number().positive('Tổng kg phải lớn hơn 0').max(100_000),
  quantity: z.number().int().positive('Số bịch phải là số nguyên lớn hơn 0').max(1_000_000).optional(),
  production_date: isoDate,
  /** Không bắt buộc, mặc định null: người cấy nhập tay sau (khi sửa lô). Gửi null/"" để xóa. */
  ready_date: z.preprocess((v) => (v === '' ? null : v), isoDate.nullable()).optional(),
  planter: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
});

export const updateBatchInput = createBatchInput.partial().refine((v) => Object.keys(v).length > 0, {
  message: 'Không có trường nào để sửa.',
});

export const splitBatchInput = z.object({
  customer: z.string().trim().min(1, 'Thiếu tên người nhận').max(80),
  quantity: z.number().int().positive('Số bịch phải là số nguyên lớn hơn 0'),
  mode: ci(['RESERVE', 'SELL']),
  pickup_date: isoDate.optional(),
  note: z.string().trim().max(300).optional(),
});

export const cancelBatchInput = z.object({ reason: z.string().trim().max(300).optional() });

export const batchFilter = z.object({
  strain_id: z.coerce.number().int().positive().optional(),
  status: ci([...READINESS]).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  q: z.string().trim().max(80).optional(),
  include_cancelled: z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]).optional(),
});

export const statsFilter = z.object({
  from: isoDate,
  to: isoDate,
  strain_id: z.coerce.number().int().positive().optional(),
  /** Tên giống (không phân biệt hoa thường). Dùng khi chưa biết strain_id. */
  strain: z.string().trim().max(80).optional(),
  /** Trạng thái LÔ: READY (còn hàng) / SOLD_OUT / CANCELLED */
  status: ci([...READINESS]).optional(),
  /** Trạng thái BỊCH: AVAILABLE tồn chưa bị đặt | RESERVED đã đặt trước | SOLD đã bán | ALL */
  bucket: ci(['ALL', 'AVAILABLE', 'RESERVED', 'SOLD']).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
}).refine((v) => v.from <= v.to, { message: 'Ngày bắt đầu không được sau ngày kết thúc.' });

export const settingsInput = z.object({
  sapNgay: z.number().int().min(1).max(30),
  banMode: z.enum(['1', '2', '3', 'custom']),
  banMonths: z.number().int().min(1).max(12),
  datMode: z.enum(['all', 'upcoming']),
  datNgay: z.number().int().min(1).max(30),
  tonMode: z.enum(['all', 'ready']),
});

export type CreateBatchInput = z.infer<typeof createBatchInput>;
export type UpdateBatchInput = z.infer<typeof updateBatchInput>;
export type SplitBatchInput = z.infer<typeof splitBatchInput>;
export type CreateStrainInput = z.infer<typeof createStrainInput>;
export type BatchFilter = z.infer<typeof batchFilter>;
export type StatsFilter = z.infer<typeof statsFilter>;
export type SettingsInput = z.infer<typeof settingsInput>;

export function parseOrThrow<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  const first = issues[0];
  throw new AppError('VALIDATION', first ? (first.field ? `${first.field}: ${first.message}` : first.message) : 'Dữ liệu không hợp lệ', issues);
}

export type UpdateStrainInput = z.infer<typeof updateStrainInput>;
