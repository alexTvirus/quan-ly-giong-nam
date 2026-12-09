import { z } from 'zod';
import { addDaysISO } from '../domain/dates';
import type { Services } from '../services';
import type { Ctx } from '../services/context';
import { AppError } from '../services/errors';
import { strainLabel } from '../services/strain.service';
import { isoDate } from '../services/schemas';
import type { ToolName } from '../tools';
import { emptySlots, SLOT_DEFS, type SlotInfo, type SlotState } from './slots';

/**
 * VALIDATOR của Agent — 3 lớp, chạy bằng code, KHÔNG phải LLM:
 *   1. Đúng kiểu dữ liệu (zod)
 *   2. Có tồn tại trong DB không (giống tìm thấy 0 / 1 / nhiều; lô có thật không)
 *   3. Đúng luật nghiệp vụ (không vượt tồn, không ở tương lai, lô đã hủy...)
 * LLM chỉ chuẩn hóa "hôm nay" -> 2026-12-07, "giống mẹ" -> enum. Backend quyết định giá trị đó có hợp lệ không.
 * Service vẫn kiểm tra lại lần nữa khi ghi thật — validator chỉ để hỏi lại người dùng sớm và rõ ràng.
 */
export type Row = { label: string; value: string };
export type Validation =
  | { ok: true; args: Record<string, unknown>; slots: SlotState; confirm: { title: string; rows: Row[]; text: string } }
  | { ok: false; slots: SlotState; question: string };

export const fmtDate = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '—');
const present = (v: unknown) => v !== undefined && v !== null && v !== '';

type Deps = { svc: Services; ctx: Ctx };

function set(slots: SlotState, name: string, patch: Partial<SlotInfo>) {
  slots[name] = { ...slots[name], ...patch } as SlotInfo;
}

/** Lớp 1: kiểm kiểu từng trường có mặt. */
function layer1(slots: SlotState, args: Record<string, any>, checks: Record<string, [z.ZodTypeAny, string]>) {
  for (const [name, [schema, msg]] of Object.entries(checks)) {
    const v = args[name];
    if (!present(v)) continue;
    if (schema.safeParse(v).success) set(slots, name, { status: 'filled', value: v });
    else set(slots, name, { status: 'invalid', value: v, message: msg });
  }
}

async function resolveBatch(svc: Services, slots: SlotState, ref: unknown) {
  if (!present(ref)) return null;
  try {
    const b = await svc.batches.get(String(ref));
    if (b.status === 'CANCELLED') { set(slots, 'batch', { status: 'invalid', value: ref, message: `Lô ${b.code} đã hủy.` }); return null; }
    set(slots, 'batch', { status: 'filled', value: b.code });
    return b;
  } catch (e) {
    if (e instanceof AppError) { set(slots, 'batch', { status: 'invalid', value: ref, message: e.code === 'NOT_FOUND' ? `Không có lô “${ref}”.` : e.message }); return null; }
    throw e;
  }
}

async function openBatchesHint(svc: Services) {
  const list = (await svc.batches.list({ include_cancelled: false })).filter((b) => b.stock > 0).slice(0, 6);
  return list.length ? `Các lô còn hàng: ${list.map((b) => `${b.code} (${b.strain_name}, còn ${b.stock})`).join('; ')}.` : '';
}

function buildQuestion(tool: keyof typeof SLOT_DEFS, slots: SlotState, extra = '') {
  const defs = SLOT_DEFS[tool];
  const parts: string[] = [];
  for (const d of defs) {
    const s = slots[d.name];
    if (s?.status === 'invalid') parts.push(`• ${d.label}: ${s.message}`);
    if (s?.status === 'ambiguous') parts.push(`• ${d.label}: ${s.message}`);
  }
  const missing = defs.filter((d) => d.required && slots[d.name]?.status === 'missing').map((d) => d.label);
  let text = '';
  if (parts.length) text += 'Mình chưa thể chuẩn bị lệnh vì:\n' + parts.join('\n');
  if (missing.length) text += (text ? '\n' : '') + `Bạn cho mình biết thêm: ${missing.join(', ')}.`;
  if (extra) text += `\n${extra}`;
  return text.trim();
}

export async function validate(tool: ToolName, rawArgs: Record<string, any>, { svc, ctx }: Deps): Promise<Validation> {
  const today = svc.clock();
  const args = { ...rawArgs };
  if (typeof args.mode === 'string') args.mode = args.mode.trim().toUpperCase(); // 'reserve' = 'RESERVE'

  if (tool === 'create_batch') {
    const slots = emptySlots('create_batch');
    layer1(slots, args, {
      total_kg: [z.number().positive().max(100_000), 'Số kg phải là số lớn hơn 0.'],
      quantity: [z.number().int().positive(), 'Số bịch phải là số nguyên lớn hơn 0.'],
      production_date: [isoDate, 'Ngày cấy chưa đúng, cần dạng ngày/tháng/năm có thật.'],
      ready_date: [isoDate, 'Ngày sẵn bán chưa đúng.'],
      planter: [z.string().max(80), 'Tên người cấy quá dài.'],
      note: [z.string().max(500), 'Ghi chú quá dài.'],
    });
    // Lớp 2: giống
    let strain: Awaited<ReturnType<typeof svc.strains.get>> | null = null;
    const all = await svc.strains.list();
    if (present(args.strain_id)) {
      strain = all.find((s) => s.id === Number(args.strain_id)) ?? null;
      if (strain) set(slots, 'strain', { status: 'filled', value: strain.id });
      else set(slots, 'strain', { status: 'invalid', value: args.strain_id, message: `Không có giống id=${args.strain_id}.` });
    } else if (present(args.strain_name)) {
      const found = await svc.strains.search(String(args.strain_name));
      if (found.length === 1) { strain = found[0]; set(slots, 'strain', { status: 'filled', value: strain.id }); }
      else if (found.length === 0) set(slots, 'strain', { status: 'invalid', value: args.strain_name, message: `Không tìm thấy giống “${args.strain_name}”. Hiện có: ${all.map(strainLabel).join(', ')}.` });
      else set(slots, 'strain', {
        status: 'ambiguous', value: args.strain_name, options: found.map((s) => ({ label: strainLabel(s), value: s.id })),
        message: `“${args.strain_name}” khớp ${found.length} giống: ${found.map((s, i) => `${i + 1}) ${strainLabel(s)}`).join(', ')}. Bạn chọn giống nào?`,
      });
    }
    // Lớp 3: luật nghiệp vụ
    if (slots.production_date.status === 'filled' && args.production_date > today) {
      set(slots, 'production_date', { status: 'invalid', message: `Ngày cấy ${fmtDate(args.production_date)} đang ở tương lai (hôm nay ${fmtDate(today)}).` });
    }
    const prod = slots.production_date.status === 'filled' ? (args.production_date as string) : null;
    if (prod && slots.ready_date.status === 'filled' && args.ready_date < prod) set(slots, 'ready_date', { status: 'invalid', message: 'Ngày sẵn bán không được trước ngày cấy.' });
    const bad = Object.values(slots).some((s) => s.status === 'invalid' || s.status === 'ambiguous' || (s.required && s.status === 'missing'));
    if (bad || !strain || !prod) return { ok: false, slots, question: buildQuestion('create_batch', slots) };

    const quantity = (args.quantity as number | undefined) ?? Math.max(1, Math.round(args.total_kg));
    // Ngày sẵn bán không bắt buộc và không bao giờ hỏi; chỉ nhận nếu người dùng tự nói.
    const ready = slots.ready_date.status === 'filled' ? (args.ready_date as string) : null;
    const planter = (args.planter as string | undefined) || ctx.userName;
    const rows: Row[] = [
      { label: 'Loại giống', value: strainLabel(strain) },
      { label: 'Tổng kg', value: String(args.total_kg) },
      { label: 'Tổng bịch', value: String(quantity) },
      { label: 'Ngày cấy', value: fmtDate(prod) },
      { label: 'Người cấy', value: planter },
    ];
    if (ready) rows.splice(4, 0, { label: 'Sẵn sàng bán', value: fmtDate(ready) });
    if (args.note) rows.push({ label: 'Ghi chú', value: String(args.note) });
    return {
      ok: true, slots,
      args: { strain_id: strain.id, total_kg: args.total_kg, quantity, production_date: prod, ...(ready ? { ready_date: ready } : {}), planter, ...(args.note ? { note: args.note } : {}) },
      confirm: { title: 'Tạo lô giống mới', rows, text: `Tạo lô ${strain.name}, ${quantity} bịch, cấy ${fmtDate(prod)}${ready ? `, sẵn bán ${fmtDate(ready)}` : ''}, người cấy ${planter}. Đúng không?` },
    };
  }

  if (tool === 'split_batch') {
    const slots = emptySlots('split_batch');
    layer1(slots, args, {
      mode: [z.enum(['RESERVE', 'SELL']), 'Chỉ có 2 kiểu: đặt trước hoặc bán trực tiếp.'],
      customer: [z.string().trim().min(1).max(80), 'Tên người nhận chưa hợp lệ.'],
      quantity: [z.number().int().positive(), 'Số bịch phải là số nguyên lớn hơn 0.'],
      pickup_date: [isoDate, 'Ngày hẹn lấy chưa đúng.'],
    });
    const batch = await resolveBatch(svc, slots, args.batch);
    // Lớp 3
    let hint = '';
    if (batch && slots.quantity.status === 'filled' && args.quantity > batch.stock) {
      const others = (await svc.batches.list({ strain_id: batch.strain_id })).filter((b) => b.id !== batch.id && b.stock > 0);
      set(slots, 'quantity', { status: 'invalid', message: `Lô ${batch.code} chỉ còn ${batch.stock} bịch, không đủ ${args.quantity}.${others.length ? ` Lô cùng loại còn hàng: ${others.map((o) => `${o.code} (còn ${o.stock})`).join(', ')}.` : ''}` });
    }
    if (args.mode === 'RESERVE' && slots.pickup_date.status === 'filled' && args.pickup_date < today) {
      set(slots, 'pickup_date', { status: 'invalid', message: 'Ngày hẹn lấy không được ở quá khứ.' });
    }
    if (!present(args.batch)) hint = await openBatchesHint(svc);
    const bad = Object.values(slots).some((s) => s.status === 'invalid' || s.status === 'ambiguous' || (s.required && s.status === 'missing'));
    if (bad || !batch) return { ok: false, slots, question: buildQuestion('split_batch', slots, hint) };

    const reserve = args.mode === 'RESERVE';
    const pickup = reserve ? ((args.pickup_date as string | undefined) ?? addDaysISO(today, 5)) : '';
    const rows: Row[] = [
      { label: 'Lô', value: `${batch.code} • ${batch.strain_name}` },
      { label: 'Hình thức', value: reserve ? 'Đặt trước' : 'Bán trực tiếp' },
      { label: 'Người nhận', value: String(args.customer).trim() },
      { label: 'Số bịch', value: `${args.quantity} (tồn hiện tại ${batch.stock}, sau đó còn ${batch.stock - args.quantity})` },
      ...(reserve ? [{ label: 'Hẹn lấy', value: fmtDate(pickup) }] : []),
    ];
    return {
      ok: true, slots,
      args: { batch: batch.code, customer: String(args.customer).trim(), quantity: args.quantity, mode: args.mode, ...(reserve ? { pickup_date: pickup } : {}) },
      confirm: { title: reserve ? 'Đặt phôi' : 'Bán trực tiếp', rows, text: `${reserve ? 'Đặt' : 'Bán'} ${args.quantity} bịch lô ${batch.code} cho ${String(args.customer).trim()}${reserve ? `, hẹn lấy ${fmtDate(pickup)}` : ''}. Đúng không?` },
    };
  }

  if (tool === 'cancel_batch') {
    const slots = emptySlots('cancel_batch');
    layer1(slots, args, { reason: [z.string().max(300), 'Lý do quá dài.'] });
    const batch = await resolveBatch(svc, slots, args.batch);
    if (ctx.role !== 'manager') {
      return { ok: false, slots, question: 'Chỉ quản lý mới được hủy lô. Bạn nhờ quản lý thực hiện nhé.' };
    }
    const hint = !present(args.batch) ? await openBatchesHint(svc) : '';
    const bad = Object.values(slots).some((s) => s.status === 'invalid' || (s.required && s.status === 'missing'));
    if (bad || !batch) return { ok: false, slots, question: buildQuestion('cancel_batch', slots, hint) };
    const rows: Row[] = [
      { label: 'Lô', value: `${batch.code} • ${batch.strain_name}` },
      { label: 'Đã bán (giữ nguyên)', value: String(batch.sold) },
      { label: 'Đặt trước sẽ bị hủy', value: String(batch.reserved) },
      ...(args.reason ? [{ label: 'Lý do', value: String(args.reason) }] : []),
    ];
    return {
      ok: true, slots,
      args: { batch: batch.code, ...(args.reason ? { reason: args.reason } : {}) },
      confirm: { title: 'Hủy lô giống', rows, text: `Hủy lô ${batch.code}${batch.reserved ? ` (sẽ hủy luôn ${batch.reserved} bịch đặt trước)` : ''}. Đúng không?` },
    };
  }

  return { ok: false, slots: {}, question: 'Tool này không cần xác nhận.' };
}
