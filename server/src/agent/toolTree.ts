import { z } from 'zod';
import { TOOLS, type ToolName } from '../tools';

/** Cây tool: nhóm lớn → nhóm nhỏ → vài tool liên quan. Router chọn nhóm, backend lọc tool, LLM thực thi chỉ thấy 2-4 tool. */
export const TOOL_TREE = {
  batch: {
    label: 'Quản lý lô giống',
    groups: {
      batch_create: { label: 'Tạo lô giống mới', tools: ['list_strains', 'create_batch'] },
      batch_query: { label: 'Tra cứu / tìm kiếm lô, tồn kho, lô còn hàng có thể đặt, chi tiết lô', tools: ['list_strains', 'list_batches', 'get_batch'] },
      batch_modify: { label: 'Chia lô (đặt trước / bán trực tiếp) hoặc hủy lô', tools: ['list_batches', 'get_batch', 'split_batch', 'cancel_batch'] },
    },
  },
  report: {
    label: 'Báo cáo',
    groups: {
      stats_report: { label: 'Thống kê / tìm kiếm theo khoảng ngày, loại giống, và tìm đơn đặt phôi theo ngày hẹn lấy', tools: ['list_strains', 'get_stats'] },
    },
  },
} as const satisfies Record<string, { label: string; groups: Record<string, { label: string; tools: readonly ToolName[] }> }>;

export type LargeGroup = keyof typeof TOOL_TREE;
export type SmallGroup = { [L in LargeGroup]: keyof (typeof TOOL_TREE)[L]['groups'] }[LargeGroup];
export type GroupSel = { large_group: LargeGroup; small_group: SmallGroup };

export const LARGE_GROUPS = Object.keys(TOOL_TREE) as LargeGroup[];
export const SMALL_GROUPS = Object.values(TOOL_TREE).flatMap((l) => Object.keys(l.groups)) as SmallGroup[];

export function isValidSelection(sel: { large_group?: string; small_group?: string }): sel is GroupSel {
  const l = TOOL_TREE[sel.large_group as LargeGroup];
  return !!l && !!sel.small_group && sel.small_group in l.groups;
}

export function toolsOf(sel: GroupSel): ToolName[] {
  return [...(TOOL_TREE[sel.large_group].groups as Record<string, { tools: readonly ToolName[] }>)[sel.small_group].tools];
}

/** Mô tả cây cho prompt của Router — chỉ chứa tên nhóm, không chứa tool. */
export function describeTree(): string {
  return Object.entries(TOOL_TREE)
    .map(([l, v]) => `- ${l} (${v.label})\n` + Object.entries(v.groups).map(([s, g]) => `    • ${s}: ${g.label}`).join('\n'))
    .join('\n');
}

/**
 * Schema tool CHO AGENT: mọi trường ghi đều optional để LLM được phép gọi dở dang,
 * backend (validator) mới là nơi quyết định còn thiếu gì và hỏi lại người dùng.
 */
export function agentShape(name: ToolName): z.ZodRawShape {
  const t = TOOLS[name];
  const { idempotency_key: _omit, ...rest } = t.shape as Record<string, z.ZodTypeAny>;
  if (!t.write) return rest;
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const [k, v] of Object.entries(rest)) shape[k] = v.optional();
  if (name === 'create_batch') {
    shape.strain_name = z.string().optional().describe('Tên HOẶC ký hiệu giống người dùng nói (vd "sò trắng 45" hoặc "p45"). Dùng khi chưa chắc strain_id; backend sẽ đối chiếu và hỏi lại nếu mơ hồ.');
  }
  return shape;
}
