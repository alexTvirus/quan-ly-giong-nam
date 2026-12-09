import { randomUUID } from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { conversationMessages, conversations, llmUsage } from '../db/schema';
import { removeDiacritics } from '../domain/text';
import type { Services } from '../services';
import type { Ctx } from '../services/context';
import { AppError, invalid, notFound } from '../services/errors';
import { TOOLS, type ToolName } from '../tools';
import { llmLogContext } from './llmLog';
import { HELP_TEXT } from './prompts';
import type { ChatMsg, LlmProvider, UsageSink } from './llm';
import { isWriteSlotTool, slotsToPrompt, type SlotState } from './slots';
import { isValidSelection, toolsOf, type GroupSel } from './toolTree';
import { fmtDate, validate, type Row } from './validator';

export type Pending = { id: string; tool: ToolName; args: Record<string, unknown>; title: string; rows: Row[]; text: string };
export type AgentState = {
  group: GroupSel | null;
  tool: ToolName | null;
  args: Record<string, any>;
  slots: SlotState;
  pending: Pending | null;
  sources: string[];
};
export type UiLink =
  | { type: 'open_stats'; from?: string; to?: string; strain_id?: number; bucket?: string; status?: string }
  | { type: 'open_kho'; strain_id?: number; from?: string; to?: string; status?: string; q?: string; pickup_from?: string; pickup_to?: string; count: number }
  | { type: 'open_batch'; code: string; label?: string };

/** Dựng link từ các lần ĐỌC dữ liệu trong lượt này, để người dùng bấm xem đúng kết quả vừa tìm. Chỉ dựa vào dữ liệu thật server vừa trả. */
export function buildLinks(reads: { name: string; args: any; out: unknown }[]): UiLink[] {
  const links: UiLink[] = [];
  const stats = reads.find((r) => r.name === 'get_stats' && r.out && !(r.out as any).error);
  if (stats && ((stats.out as any).pickup_from || (stats.out as any).pickup_to)) {
    // Tìm theo ngày hẹn lấy: mở Phòng quản lý giống đã lọc sẵn theo ngày hẹn lấy + từng lô (nếu ít).
    const o = stats.out as any;
    if (o.total_batches > 0) {
      links.push({
        type: 'open_kho', count: o.total_batches,
        ...(o.pickup_from ? { pickup_from: o.pickup_from } : {}), ...(o.pickup_to ? { pickup_to: o.pickup_to } : {}),
        ...(o.strain_id ? { strain_id: o.strain_id } : {}),
      });
    }
    const codes = [...new Set((o.items as any[]).map((x) => x.batch_code as string))];
    if (!o.items_truncated && codes.length <= 8) for (const c of codes) links.push({ type: 'open_batch', code: c, label: c });
  } else if (stats) {
    const o = stats.out as any;
    links.push({
      type: 'open_stats', ...(o.from ? { from: o.from } : {}), ...(o.to ? { to: o.to } : {}),
      ...(o.strain_id ? { strain_id: o.strain_id } : {}),
      ...(o.bucket && o.bucket !== 'ALL' ? { bucket: o.bucket } : {}),
      ...(stats.args.status ? { status: String(stats.args.status).toUpperCase() } : {}),
    });
  }
  const lists = reads.filter((r) => r.name === 'list_batches' && Array.isArray(r.out) && (r.out as any[]).length > 0);
  if (lists.length) {
    const rows = lists.flatMap((r) => r.out as any[]);
    const a0 = lists[0].args ?? {};
    const sameStrain = lists.length === 1 ? a0.strain_id : undefined;
    links.push({
      type: 'open_kho', count: rows.length,
      ...(sameStrain ? { strain_id: Number(sameStrain) } : {}),
      ...(a0.from ? { from: a0.from } : {}), ...(a0.to ? { to: a0.to } : {}),
      ...(a0.status ? { status: String(a0.status).toUpperCase() } : {}),
      ...(a0.q ? { q: String(a0.q) } : {}),
    });
    if (a0.from && a0.to && !stats) links.push({ type: 'open_stats', from: a0.from, to: a0.to, ...(sameStrain ? { strain_id: Number(sameStrain) } : {}) });
    if (rows.length <= 8) for (const b of rows) links.push({ type: 'open_batch', code: b.code, label: b.code });
  }
  const seen = new Set(links.filter((l) => l.type === 'open_batch').map((l: any) => l.code));
  const one = reads.filter((r) => r.name === 'get_batch' && r.out && !(r.out as any).error);
  if (one.length === 1 && !seen.has((one[0].out as any).code)) links.push({ type: 'open_batch', code: (one[0].out as any).code });
  return links;
}

export type AgentReply = {
  conversation_id: string;
  kind: 'text' | 'question' | 'confirm' | 'result' | 'error';
  text: string;
  confirm?: { pending_id: string; title: string; rows: Row[] };
  result?: { type: 'batch_created' | 'allocation_created' | 'batch_cancelled'; batch_code: string };
  /** Nút/link kèm câu trả lời; giao diện hiển thị để bấm sang tab Thống kê / Phòng quản lý giống / chi tiết lô. */
  ui?: UiLink;
  links?: UiLink[];
  slots?: SlotState;
  /** true khi dữ liệu đã đổi: frontend nên tải lại danh sách lô. */
  changed: boolean;
};

const blank = (): AgentState => ({ group: null, tool: null, args: {}, slots: {}, pending: null, sources: [] });
const YES = new Set(['dong y', 'ok', 'oke', 'okay', 'co', 'dung', 'dung roi', 'xac nhan', 'yes', 'y', 'tao di', 'chot', 'duoc', 'chuan', 'vang', 'u']);
const NO = new Set(['huy', 'khong', 'thoi', 'no', 'bo qua', 'sai', 'dung lai', 'huy bo', 'khong dong y', 'thoi khong']);
const clean = (s: string) => removeDiacritics(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export class AgentService {
  constructor(private svc: Services, private db: Db, private llm: LlmProvider) {}

  // ---------- lưu trữ ----------
  private load(id: string | undefined, userId: number): { id: string; state: AgentState; isNew: boolean } {
    if (id) {
      const row = this.db.select().from(conversations).where(eq(conversations.id, id)).get();
      if (row) {
        if (row.userId !== userId) throw new AppError('FORBIDDEN', 'Cuộc trò chuyện này không thuộc về bạn.');
        return { id, state: { ...blank(), ...JSON.parse(row.stateJson) }, isNew: false };
      }
    }
    const newId = randomUUID();
    const now = new Date().toISOString();
    this.db.insert(conversations).values({ id: newId, userId, stateJson: JSON.stringify(blank()), createdAt: now, updatedAt: now }).run();
    return { id: newId, state: blank(), isNew: true };
  }

  private save(id: string, state: AgentState) {
    this.db.update(conversations).set({ stateJson: JSON.stringify(state), updatedAt: new Date().toISOString() }).where(eq(conversations.id, id)).run();
  }

  private addMessage(id: string, role: 'user' | 'assistant', content: string) {
    this.db.insert(conversationMessages).values({ conversationId: id, role, content, createdAt: new Date().toISOString() }).run();
  }

  private history(id: string, limit = 10): ChatMsg[] {
    return this.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, id))
      .orderBy(desc(conversationMessages.id)).limit(limit).all().reverse().map((m) => ({ role: m.role, content: m.content }));
  }

  getConversation(id: string, userId: number) {
    const row = this.db.select().from(conversations).where(eq(conversations.id, id)).get();
    if (!row) throw notFound('cuộc trò chuyện');
    if (row.userId !== userId) throw new AppError('FORBIDDEN', 'Cuộc trò chuyện này không thuộc về bạn.');
    const state: AgentState = { ...blank(), ...JSON.parse(row.stateJson) };
    const messages = this.db.select().from(conversationMessages).where(eq(conversationMessages.conversationId, id)).orderBy(conversationMessages.id).all()
      .map((m) => ({ role: m.role, content: m.content, at: m.createdAt }));
    return {
      conversation_id: id, messages,
      pending: state.pending ? { pending_id: state.pending.id, title: state.pending.title, rows: state.pending.rows } : null,
    };
  }

  /** Chi phí LLM theo conversation_id — để biết mỗi phiên chat tốn bao nhiêu token. */
  usage(id: string, userId: number) {
    this.getConversation(id, userId);
    const rows = this.db.select({
      stage: llmUsage.stage, model: llmUsage.model, calls: sql<number>`count(*)`,
      input: sql<number>`coalesce(sum(${llmUsage.inputTokens}),0)`, output: sql<number>`coalesce(sum(${llmUsage.outputTokens}),0)`,
    }).from(llmUsage).where(eq(llmUsage.conversationId, id)).groupBy(llmUsage.stage, llmUsage.model).all();
    return {
      conversation_id: id, by_stage: rows,
      total_input_tokens: rows.reduce((s, r) => s + r.input, 0), total_output_tokens: rows.reduce((s, r) => s + r.output, 0),
    };
  }

  // ---------- luồng chính ----------
  async chat(
    input: { conversation_id?: string; message?: string; confirm?: boolean },
    user: Omit<Ctx, 'channel'>,
  ): Promise<AgentReply> {
    const conv = this.load(input.conversation_id, user.userId);
    const state = conv.state;
    const reply = (r: Omit<AgentReply, 'conversation_id' | 'changed'> & { changed?: boolean }): AgentReply => {
      this.addMessage(conv.id, 'assistant', r.text);
      this.save(conv.id, state);
      return { conversation_id: conv.id, changed: false, ...r };
    };

    // 1) Nút Đồng ý / Hủy trên thẻ xác nhận
    if (input.confirm !== undefined) {
      this.addMessage(conv.id, 'user', input.confirm ? '[Bấm Đồng ý]' : '[Bấm Hủy]');
      return reply(await this.resolvePending(conv.id, state, input.confirm, user));
    }

    const message = (input.message ?? '').trim();
    if (!message) throw invalid('Tin nhắn trống.');
    if (message.length > 1000) throw invalid('Tin nhắn quá dài (tối đa 1000 ký tự).');
    const hist = this.history(conv.id);
    this.addMessage(conv.id, 'user', message);

    // 2) Đang chờ xác nhận mà người dùng gõ "đồng ý" / "hủy" — xử lý bằng code, không tốn LLM
    if (state.pending) {
      const c = clean(message);
      if (YES.has(c)) return reply(await this.resolvePending(conv.id, state, true, user));
      if (NO.has(c)) return reply(await this.resolvePending(conv.id, state, false, user));
      state.pending = null; // người dùng muốn sửa: giữ slot, chạy lại bình thường
    }

    const usage: UsageSink = (stage, model, i, o) => {
      this.db.insert(llmUsage).values({ conversationId: conv.id, stage, model, inputTokens: i, outputTokens: o, createdAt: new Date().toISOString() }).run();
    };
    const ctx: Ctx = { ...user, channel: 'chat', sourceText: [...state.sources, message].slice(-4).join(' | ') };

    // 3) Chọn bằng số khi trợ lý vừa liệt kê các giống mơ hồ ("1", "2")
    const pick = clean(message).match(/^(\d)$/);
    const amb = state.slots.strain;
    if (pick && state.tool === 'create_batch' && amb?.status === 'ambiguous' && amb.options?.[Number(pick[1]) - 1]) {
      state.args.strain_id = amb.options[Number(pick[1]) - 1].value;
      delete state.args.strain_name;
      state.sources.push(message);
      return reply(await this.afterWriteCall(conv.id, state, user, ctx));
    }

    // 4) Router (LLM lần 1) — chỉ chọn nhóm
    let sel: GroupSel | null;
    try {
      sel = await llmLogContext.run({ conversationId: conv.id }, () => this.llm.route({ history: hist, message, current: state.group, today: this.svc.clock() }, usage));
    } catch (e) {
      return reply(this.llmDown(e));
    }
    if (!sel || !isValidSelection(sel)) return reply({ kind: 'text', text: HELP_TEXT });

    // Đổi chủ đề giữa chừng: lọc lại từ đầu, bỏ slot dở dang
    if (!state.group || state.group.small_group !== sel.small_group) {
      state.tool = null; state.args = {}; state.slots = {}; state.pending = null; state.sources = [];
    }
    state.group = sel;

    // 5) Backend lọc cây tool, rồi gọi LLM lần 2 — thực thi
    const allowed = toolsOf(sel);
    const reads: { name: ToolName; args: any; out: unknown }[] = [];
    const runRead = async (name: ToolName, args: any) => {
      if (!allowed.includes(name) || TOOLS[name].write) return { error: `Tool ${name} không khả dụng ở bước này.` };
      try {
        const out = await TOOLS[name].run(this.svc, ctx, args ?? {});
        reads.push({ name, args, out });
        if (Array.isArray(out)) return out.slice(0, 30);
        // Thống kê có thể rất nhiều dòng: chỉ đưa 20 dòng đầu cho LLM, kèm cờ cắt bớt.
        if (out && typeof out === 'object' && Array.isArray((out as any).items) && (out as any).items.length > 20) {
          return { ...(out as object), items: (out as any).items.slice(0, 20), items_truncated: true };
        }
        return out;
      } catch (e) {
        return { error: e instanceof AppError ? e.message : 'Lỗi không xác định' };
      }
    };
    const ongoing = state.tool ? { tool: state.tool, args: state.args } : null;
    let out;
    try {
      out = await llmLogContext.run({ conversationId: conv.id }, () => this.llm.execute({
        group: sel, tools: allowed, history: hist, message, today: this.svc.clock(),
        user: { name: user.userName, role: user.role },
        slotsContext: state.tool && isWriteSlotTool(state.tool) ? `Đang thu thập cho ${state.tool}:\n${slotsToPrompt(state.tool, state.slots)}` : '',
        ongoing, runRead,
      }, usage));
    } catch (e) {
      return reply(this.llmDown(e));
    }

    if (out.kind === 'text') {
      const links = buildLinks(reads);
      return reply({ kind: 'text', text: out.text, ui: links[0], ...(links.length ? { links } : {}) });
    }

    // 6) LLM muốn GHI: backend kiểm tra slot bằng code, KHÔNG ghi ngay
    if (state.tool !== out.tool) { state.tool = out.tool; state.args = {}; state.slots = {}; state.sources = []; }
    const incoming = { ...out.args };
    delete incoming.idempotency_key;
    if ('strain_id' in incoming || 'strain_name' in incoming) { delete state.args.strain_id; delete state.args.strain_name; }
    for (const [k, v] of Object.entries(incoming)) if (v !== undefined && v !== null && v !== '') state.args[k] = v;
    state.sources.push(message);
    return reply(await this.afterWriteCall(conv.id, state, user, ctx));
  }

  private llmDown(e: unknown) {
    console.error('[agent] LLM lỗi:', e instanceof Error ? e.message : e);
    return { kind: 'error' as const, text: 'Trợ lý đang không kết nối được tới mô hình ngôn ngữ. Bạn thử lại sau ít phút, hoặc dùng form ở các trang bên cạnh nhé.' };
  }

  /** Validator 3 lớp -> hoặc hỏi lại phần thiếu/sai, hoặc dựng thẻ xác nhận. */
  private async afterWriteCall(convId: string, state: AgentState, user: Omit<Ctx, 'channel'>, ctx: Ctx) {
    const tool = state.tool!;
    const v = await validate(tool, state.args, { svc: this.svc, ctx });
    state.slots = v.slots;
    if (!v.ok) {
      state.pending = null;
      return { kind: 'question' as const, text: v.question, slots: v.slots };
    }
    state.pending = { id: randomUUID().slice(0, 8), tool, args: v.args, title: v.confirm.title, rows: v.confirm.rows, text: v.confirm.text };
    return {
      kind: 'confirm' as const, text: v.confirm.text, slots: v.slots,
      confirm: { pending_id: state.pending.id, title: v.confirm.title, rows: v.confirm.rows },
    };
  }

  /** Người dùng xác nhận -> backend mới gọi Service, ghi AuditLog (trong Service), cập nhật state. */
  private async resolvePending(convId: string, state: AgentState, yes: boolean, user: Omit<Ctx, 'channel'>): Promise<Omit<AgentReply, 'conversation_id' | 'changed'> & { changed?: boolean }> {
    const p = state.pending;
    if (!p) return { kind: 'text', text: 'Hiện không có lệnh nào đang chờ xác nhận.' };
    if (!yes) {
      state.pending = null; state.tool = null; state.args = {}; state.slots = {}; state.sources = [];
      return { kind: 'text', text: 'Đã hủy lệnh, chưa ghi gì cả.' };
    }
    const ctx: Ctx = { ...user, channel: 'chat', sourceText: state.sources.slice(-4).join(' | ') };
    // kiểm tra lại: tồn kho / trạng thái lô có thể đã đổi từ lúc hỏi
    const v = await validate(p.tool, p.args, { svc: this.svc, ctx });
    if (!v.ok) {
      state.pending = null; state.slots = v.slots; state.args = { ...p.args };
      return { kind: 'question', text: `Dữ liệu vừa thay đổi nên mình chưa ghi. ${v.question}`, slots: v.slots };
    }
    try {
      const args = ['create_batch', 'split_batch'].includes(p.tool) ? { ...v.args, idempotency_key: `chat:${convId}:${p.id}` } : v.args;
      const out: any = await TOOLS[p.tool].run(this.svc, ctx, args);
      state.pending = null; state.tool = null; state.args = {}; state.slots = {}; state.sources = [];
      if (p.tool === 'create_batch') {
        return { kind: 'result', changed: true, result: { type: 'batch_created', batch_code: out.code },
          text: `Đã tạo lô ${out.code} — ${out.strain_name}, ${out.quantity} bịch.${out.ready_date ? ` Sẵn bán ${fmtDate(out.ready_date)}.` : ''}` };
      }
      if (p.tool === 'split_batch') {
        const reserve = out.status === 'DAT_TRUOC';
        return { kind: 'result', changed: true, result: { type: 'allocation_created', batch_code: out.batch_code },
          text: `Đã ${reserve ? 'đặt' : 'bán'} ${out.quantity} bịch lô ${out.batch_code} cho ${out.customer}. Lô còn ${out.batch.stock} bịch.` };
      }
      return { kind: 'result', changed: true, result: { type: 'batch_cancelled', batch_code: out.code },
        text: `Đã hủy lô ${out.code}${out.cancelled_allocations ? `, kèm ${out.cancelled_allocations} dòng đặt trước` : ''}.` };
    } catch (e) {
      state.pending = null;
      if (e instanceof AppError) {
        return { kind: 'error', text: `Không ghi được: ${e.message}`, slots: state.slots };
      }
      throw e;
    }
  }
}
