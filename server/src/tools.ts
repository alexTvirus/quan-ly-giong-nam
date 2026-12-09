import { z } from 'zod';
import type { Services } from './services';
import type { Ctx } from './services/context';
import { isoDate } from './services/schemas';

/**
 * 1 NƠI ĐỊNH NGHĨA TOOL, dùng cho cả MCP Server lẫn Agent.
 * Tool chỉ là wrapper gọi Service — KHÔNG validate nghiệp vụ ở đây, validate nằm ở Service.
 */
export type ToolName = 'list_strains' | 'create_batch' | 'list_batches' | 'get_batch' | 'split_batch' | 'cancel_batch' | 'get_stats';

export type ToolDef = {
  name: ToolName;
  description: string;
  /** true = ghi dữ liệu. Agent bắt buộc kiểm tra slot + xin xác nhận trước khi chạy. */
  write: boolean;
  shape: z.ZodRawShape;
  run: (svc: Services, ctx: Ctx, args: any) => Promise<unknown>;
};

const idem = z.string().max(200).optional().describe('Khóa chống trùng: gửi lại cùng khóa sẽ không tạo thêm bản ghi.');
const batchRef = z.string().describe('Mã lô (vd 20261201-01) hoặc id số của lô.');

export const TOOLS: Record<ToolName, ToolDef> = {
  list_strains: {
    name: 'list_strains', write: false,
    description: 'Liệt kê các loại giống nấm (id, tên, ký hiệu code, số ngày ăn giống). Dùng để đối chiếu tên giống người dùng nói ra thành strain_id.',
    shape: {},
    run: (svc) => svc.strains.list(),
  },
  create_batch: {
    name: 'create_batch', write: true,
    description: 'Tạo lô giống mới. Cần strain_id (lấy từ list_strains; giống có tên và ký hiệu, vd "Sò tím 30" = t30), total_kg, production_date. Nếu thiếu quantity thì 1 kg = 1 bịch. Lô tạo xong là sẵn bán ngay. ready_date (ngày sẵn bán) KHÔNG bắt buộc, mặc định null, không cần hỏi.',
    shape: {
      strain_id: z.number().int().positive().describe('id loại giống'),
      total_kg: z.number().positive().describe('tổng số kg'),
      quantity: z.number().int().positive().optional().describe('tổng số bịch (mặc định = số kg)'),
      production_date: isoDate.describe('ngày cấy YYYY-MM-DD, không ở tương lai'),
      planter: z.string().optional().describe('người cấy (mặc định là người đang đăng nhập)'),
      ready_date: isoDate.optional().describe('ngày sẵn bán YYYY-MM-DD, KHÔNG bắt buộc, để trống nếu người dùng không nói'),
      note: z.string().optional(),
      idempotency_key: idem,
    },
    run: (svc, ctx, { idempotency_key, ...a }) => svc.batches.create(a, ctx, idempotency_key),
  },
  list_batches: {
    name: 'list_batches', write: false,
    description: 'Danh sách lô giống kèm đã bán / đã đặt / tồn kho. Không truyền from/to nếu người dùng không nói ngày (= mọi ngày). Muốn tìm lô CÒN HÀNG CÓ THỂ ĐẶT/MUA ("có thể đặt phôi", "còn bịch để đặt") thì status=READY. Có thể lọc theo giống, trạng thái (READY còn hàng, SOLD_OUT hết hàng, CANCELLED đã hủy), khoảng ngày cấy, từ khóa, và ngày hẹn lấy của đơn đặt phôi còn chờ lấy (pickup_from/pickup_to).',
    shape: {
      strain_id: z.number().int().positive().optional(),
      status: z.string().optional().describe('READY | SOLD_OUT | CANCELLED (không phân biệt hoa thường)'),
      from: isoDate.optional(), to: isoDate.optional(), q: z.string().optional(),
      pickup_from: isoDate.optional().describe('chỉ lấy lô có đơn đặt phôi (đang chờ lấy) hẹn lấy từ ngày này'),
      pickup_to: isoDate.optional().describe('... đến ngày này'),
    },
    run: (svc, _ctx, a) => svc.batches.list(a),
  },
  get_batch: {
    name: 'get_batch', write: false,
    description: 'Chi tiết 1 lô kèm danh sách chia lô (ai đặt, ai mua, bao nhiêu bịch).',
    shape: { batch: batchRef },
    run: (svc, _ctx, a) => svc.batches.get(a.batch),
  },
  split_batch: {
    name: 'split_batch', write: true,
    description: 'Chia lô: đặt trước (mode=RESERVE) hoặc bán trực tiếp (mode=SELL) một số bịch của lô cho 1 người. Không được vượt tồn kho.',
    shape: {
      batch: batchRef,
      customer: z.string().describe('tên người đặt / người mua'),
      quantity: z.number().int().positive().describe('số bịch'),
      mode: z.string().describe('RESERVE = đặt trước, SELL = bán trực tiếp (không phân biệt hoa thường)'),
      pickup_date: isoDate.optional().describe('ngày hẹn lấy (chỉ khi RESERVE)'),
      note: z.string().optional(),
      idempotency_key: idem,
    },
    run: (svc, ctx, { batch, idempotency_key, ...a }) => svc.batches.split(batch, a, ctx, idempotency_key),
  },
  cancel_batch: {
    name: 'cancel_batch', write: true,
    description: 'Hủy cả lô. Các dòng đặt trước còn lại tự chuyển sang đã hủy; dòng đã bán giữ nguyên. Chỉ quản lý được dùng.',
    shape: { batch: batchRef, reason: z.string().optional().describe('lý do hủy') },
    run: (svc, ctx, { batch, ...a }) => svc.batches.cancel(batch, a, ctx),
  },
  get_stats: {
    name: 'get_stats', write: false,
    description: 'Thống kê + tìm kiếm chi tiết trong khoảng ngày. Lọc theo loại giống (strain_id hoặc tên giống strain), trạng thái lô (status) và trạng thái bịch (bucket): AVAILABLE = tồn kho chưa bị đặt trước, RESERVED = đã đặt trước, SOLD = đã bán, ALL = cả ba. Trả về tổng, theo từng giống và danh sách items, mỗi item có batch_code và link tới vị trí lô. Ngày lọc: ngày cấy (AVAILABLE), ngày đặt (RESERVED), ngày bán (SOLD). from/to KHÔNG bắt buộc: người dùng không nói ngày cụ thể thì KHÔNG truyền from/to (= tất cả các ngày). Để tìm đơn đặt phôi theo NGÀY HẸN LẤY (vd "ai hẹn lấy ngày 20/12", "đơn hẹn lấy trong 7 ngày tới") dùng pickup_from/pickup_to (from/to có thể bỏ trống); kết quả khi đó chỉ gồm đơn đặt trước, xếp theo ngày hẹn lấy, mỗi dòng có customer, quantity, pickup_date.',
    shape: {
      from: isoDate.optional(), to: isoDate.optional(),
      pickup_from: isoDate.optional().describe('ngày hẹn lấy từ (đơn đặt phôi), YYYY-MM-DD'),
      pickup_to: isoDate.optional().describe('ngày hẹn lấy đến, YYYY-MM-DD (cùng giá trị với pickup_from nếu chỉ 1 ngày)'),
      strain_id: z.number().int().positive().optional(),
      strain: z.string().optional().describe('tên HOẶC ký hiệu giống, không phân biệt hoa thường (dùng khi chưa biết strain_id)'),
      status: z.string().optional().describe('trạng thái LÔ: READY | SOLD_OUT | CANCELLED'),
      bucket: z.string().optional().describe('trạng thái BỊCH: AVAILABLE | RESERVED | SOLD | ALL (mặc định ALL)'),
      limit: z.number().int().positive().optional().describe('số dòng items tối đa'),
    },
    run: (svc, _ctx, a) => svc.stats.compute(a),
  },
};
