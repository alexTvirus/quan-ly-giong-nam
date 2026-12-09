import { addDaysISO } from '../domain/dates';
import { compactKey, removeDiacritics } from '../domain/text';
import type { ToolName } from '../tools';
import type { ExecInput, ExecOutput, LlmProvider, RouteInput } from './llm';
import type { GroupSel } from './toolTree';
import { fmtDate } from './validator';

/**
 * Provider "luật" (không gọi LLM): port bộ phân tích tiếng Việt của bản demo (voice.ts).
 * Dùng khi chưa có LLM_API_KEY để chạy demo offline và để test. Nó đi qua ĐÚNG cùng đường ống
 * Router -> lọc tool -> validator -> xác nhận -> Service như LLM thật.
 */
const NUM_WORDS: Record<string, number> = {
  mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10,
  'muoi mot': 11, 'muoi hai': 12, 'muoi ba': 13, 'muoi bon': 14, 'muoi lam': 15, 'muoi sau': 16, 'muoi bay': 17, 'muoi tam': 18, 'muoi chin': 19,
  'hai muoi': 20, 'ba muoi': 30, 'bon muoi': 40, 'nam muoi': 50,
};
const NUM_WORD_RE = Object.keys(NUM_WORDS).sort((a, b) => b.length - a.length).join('|');

const norm = removeDiacritics;
const CODE_RE = /\b(\d{8}-\d{2})\b/;
/** Câu nhắc tới ngày hẹn lấy của đơn đặt phôi ("hẹn lấy", "ngày lấy", "lấy hàng"). */
/** "có thể đặt (phôi) (trước)", "muốn đặt", "để đặt", "có thể mua": người hỏi đang TÌM LÔ CÒN HÀNG ĐỂ ĐẶT — khác "đã đặt trước" (đơn đã có). */
const CAN_ORDER_RE = /\b(co the|duoc phep|muon|can|dang can|de|con)\s+(dat|mua)\b/;
const PICKUP_RE = /\b(hen lay|ngay lay|lay hang|den lay)\b/;

export function extractKg(text: string): number | null {
  const n = norm(text);
  const m = n.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|ky|ki)\b/);
  if (m) return Number(m[1].replace(',', '.'));
  const w = n.match(new RegExp(`(${NUM_WORD_RE})\\s*(?:kg|ky|ki)\\b`));
  return w ? NUM_WORDS[w[1]] : null;
}
export function extractBich(text: string): number | null {
  const n = norm(text);
  const m = n.match(/(\d+)\s*bich/);
  if (m) return parseInt(m[1], 10);
  const w = n.match(new RegExp(`(${NUM_WORD_RE})\\s*bich`));
  return w ? NUM_WORDS[w[1]] : null;
}
export function extractDate(text: string, base: string): string | null {
  const n = norm(text);
  if (n.includes('hom nay')) return base;
  if (n.includes('hom qua')) return addDaysISO(base, -1);
  if (n.includes('ngay mai')) return addDaysISO(base, 1);
  if (n.includes('ngay kia')) return addDaysISO(base, 2);
  const m = n.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (m) {
    const y = m[3] ? Number(m[3]) : Number(base.slice(0, 4));
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}
export function extractRange(text: string, base: string): { from: string; to: string } | null {
  const m = norm(text).match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*(?:den|-|toi)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (!m) return null;
  const y = Number(base.slice(0, 4));
  const iso = (d: string, mo: string, yy?: string) => `${yy ? Number(yy) : y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return { from: iso(m[1], m[2], m[3]), to: iso(m[4], m[5], m[6]) };
}

/** "tháng 11/2026", "tháng 11", "tháng này", "tháng trước" -> khoảng ngày của cả tháng. */
export function extractMonth(text: string, base: string): { from: string; to: string } | null {
  const n = norm(text);
  let y = Number(base.slice(0, 4)); let mo = Number(base.slice(5, 7));
  if (/thang (nay|hien tai)/.test(n)) { /* giữ tháng hiện tại */ }
  else if (/thang (truoc|vua roi|qua)/.test(n)) { mo -= 1; if (mo === 0) { mo = 12; y -= 1; } }
  else {
    const m = n.match(/thang\s*(\d{1,2})(?:\s*(?:\/|-|nam)?\s*(\d{4}))?/);
    if (!m || +m[1] < 1 || +m[1] > 12) return null;
    mo = Number(m[1]); if (m[2]) y = Number(m[2]);
  }
  const first = `${y}-${String(mo).padStart(2, '0')}-01`;
  return { from: first, to: lastDay(first) };
}

/** Khoảng thời gian trong câu: từ A đến B | tháng M/YYYY | N ngày qua | một ngày. null nếu không nói gì về thời gian. */
export function extractPeriod(raw: string, today: string): { from: string; to: string } | null {
  const n = norm(raw);
  const r = extractRange(raw, today);
  if (r) return r;
  const mon = extractMonth(raw, today);
  if (mon) return mon;
  const lastN = n.match(/(\d+)\s*ngay\s*(?:qua|gan day)/);
  if (lastN) return { from: addDaysISO(today, -(Number(lastN[1]) - 1)), to: today };
  // "7 ngày tới" = từ hôm nay đến hôm nay + 7 (giống cách Trang chủ tính "hẹn lấy trong N ngày tới")
  const nextN = n.match(/(\d+)\s*ngay\s*(?:toi|sap toi|tiep theo)/);
  if (nextN) return { from: today, to: addDaysISO(today, Number(nextN[1])) };
  const one = extractDate(raw, today);
  return one ? { from: one, to: one } : null;
}

/** Nếu câu có đúng ký hiệu của một giống (cả từ, vd "p45") thì đó là cách gọi chính xác nhất, thắng mọi cách khớp tên một phần ("sò trắng"). */
export function symbolPhrase(text: string, strains: { code: string }[]): string | null {
  const tokens = new Set(norm(text).split(/[^a-z0-9]+/).filter(Boolean));
  const hit = strains.find((s) => { const c = compactKey(s.code); return c.length > 0 && tokens.has(c); });
  return hit ? hit.code : null;
}

/** Tìm đoạn tên giống dài nhất (theo từ) xuất hiện trong câu. "sò" -> "so" (mơ hồ), "sò trắng 30" -> đủ tên. */
export function matchStrainPhrase(text: string, strainNames: string[]): string | null {
  const msg = ` ${norm(text).split(/[^a-z0-9]+/).filter(Boolean).join(' ')} `;
  let best = '';
  for (const name of strainNames) {
    const w = norm(name).split(/[^a-z0-9]+/).filter(Boolean);
    for (let len = w.length; len >= 1; len--) {
      for (let s = 0; s + len <= w.length; s++) {
        const slice = w.slice(s, s + len);
        if (slice.every((x) => /^\d+$/.test(x))) continue;
        const phrase = slice.join(' ');
        if (msg.includes(` ${phrase} `) && (phrase.length > best.length)) best = phrase;
      }
    }
  }
  return best || null;
}

/** Bỏ động từ "tìm / tìm kiếm" khỏi câu trước khi dò tên giống: sau khi bỏ dấu "tìm" thành "tim" và bị nhầm với chữ "tím" trong "Sò tím 30". */
const forStrain = (text: string) => text.replace(/\btìm(\s+kiếm)?\b/gi, ' ').replace(/^\s*tim(\s+kiem)?\s+/i, ' ');

const titleCase = (s: string) => s.trim().replace(/\s+/g, ' ').split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

export class RuleProvider implements LlmProvider {
  readonly name = 'rule';
  readonly model = 'rule-based';

  async route(i: RouteInput): Promise<GroupSel | null> {
    const n = norm(i.message);
    const pick = (large: GroupSel['large_group'], small: GroupSel['small_group']) => ({ large_group: large, small_group: small }) as GroupSel;
    if (/\b(thong ke|bao cao)\b/.test(n)) return pick('report', 'stats_report');
    // Tìm đơn đặt phôi theo ngày hẹn lấy: "đơn nào hẹn lấy ngày 20/12", "tìm đặt phôi hẹn lấy trong 7 ngày tới".
    // Phân biệt với LỆNH ĐẶT ("đặt 4 bịch lô … cho chị Lan hẹn lấy 20/12"): lệnh đặt có số bịch / mã lô / "cho <tên>".
    if (PICKUP_RE.test(n)) {
      const strongSearch = /\b(tim|loc|liet ke|tra cuu|danh sach|don nao|nhung don|cac don|bao nhieu don)\b/.test(n);
      const looksWrite = extractBich(i.message) !== null || CODE_RE.test(i.message) || (/\b(dat|ban|chia)\b/.test(n) && /\bcho\b/.test(n));
      const inWriteFlow = i.current?.small_group === 'batch_modify';
      if (strongSearch || (!looksWrite && !inWriteFlow)) return pick('report', 'stats_report');
    }
    // Tìm theo trạng thái bịch + ngày: "tìm bịch đã bán ngày 5/12", "tồn chưa đặt từ 01/12 đến 07/12"
    const canOrder = CAN_ORDER_RE.test(n);
    const hasNumberOrCode = extractBich(i.message) !== null || CODE_RE.test(i.message);
    // "Tìm tất cả sò tím 30, có thể đặt phôi trước" = tra cứu lô còn hàng, KHÔNG phải lệnh đặt (không có số bịch / mã lô).
    if (!hasNumberOrCode && (canOrder || /^\s*tim(\s+kiem)?\b/.test(n) || /tìm/i.test(i.message) || /\btat ca\b/.test(n))) return pick('batch', 'batch_query');
    if (!canOrder && /\b(da ban|da dat|chua dat|chua bi dat|dat truoc)\b/.test(n) && /(\d{1,2}\/\d{1,2}|hom nay|hom qua|thang (nay|truoc|\d)|\d+ ngay qua)/.test(n)) return pick('report', 'stats_report');
    if (/\bhuy\b.*\blo\b/.test(n)) return pick('batch', 'batch_modify');
    if (/con bao nhieu|ton kho|chi tiet|danh sach|lo nao|xem lo|\bton\b|\btim (kiem )?(cac |tat ca |nhung )?(lo|bich)\b|\b(loc|liet ke|tra cuu)\b|\bcac lo\b/.test(n)) return pick('batch', 'batch_query');
    if (/\b(dat|ban|chia)\b/.test(n) && /(bich|\blo\b|\d{8}-\d{2})/.test(n)) return pick('batch', 'batch_modify');
    if (/\b(tao|them|cay)\b/.test(n)) return pick('batch', 'batch_create');
    return i.current;
  }

  async execute(i: ExecInput): Promise<ExecOutput> {
    const { small_group } = i.group;
    const raw = i.message;
    const n = norm(raw);
    const today = i.today;

    if (small_group === 'batch_create') {
      const strains = (await i.runRead('list_strains', {})) as { name: string; code: string }[];
      const args: Record<string, any> = {};
      const spoken = raw.match(/(?:tạo|tao|thêm|them)\s+(?:lô|lo)\s+(?:giống\s+)?([^,.;\d]+?)(?=\s*(?:[,.;\d]|cấy|cay\b|kg\b|$))/i)?.[1]?.trim();
      // Người dùng gọi giống bằng TÊN hoặc KÝ HIỆU (có thể kèm số như "sò trắng 45" / "p45"), nên ưu tiên cụm khớp dài nhất.
      const known = matchStrainPhrase(raw, strains.flatMap((s) => [s.name, s.code]));
      const sym = symbolPhrase(raw, strains);
      const phrase = sym ?? (spoken && known ? (norm(known).includes(norm(spoken)) ? known : spoken) : (spoken || known));
      if (phrase) args.strain_name = phrase;
      const kg = extractKg(raw);
      const bare = n.match(/^\s*(\d+(?:[.,]\d+)?)\s*$/);
      if (kg) args.total_kg = kg;
      else if (bare && i.ongoing && args.total_kg === undefined && !('total_kg' in i.ongoing.args)) args.total_kg = Number(bare[1].replace(',', '.'));
      const bich = extractBich(raw);
      if (bich) args.quantity = bich;
      const d = extractDate(raw, today);
      if (d) args.production_date = d;
      const pl = raw.match(/ng[ưu]ời\s+c[ấa]y\s+([^,.;]+)/i);
      if (pl) args.planter = titleCase(pl[1]);
      if (i.ongoing && !phrase && !Object.keys(args).length && !('strain_id' in i.ongoing.args) && !i.ongoing.args.strain_name && !/\d/.test(raw)) args.strain_name = raw.trim();
      // chọn bằng số khi trợ lý vừa đưa danh sách "1) … 2) …" được xử lý ở agent.service
      return { kind: 'write', tool: 'create_batch', args };
    }

    if (small_group === 'batch_modify') {
      const code = raw.match(CODE_RE)?.[1];
      const isCancel = /\bhuy\b/.test(n) && (/\blo\b/.test(n) || i.ongoing?.tool === 'cancel_batch');
      if (isCancel || i.ongoing?.tool === 'cancel_batch') {
        const args: Record<string, any> = {};
        if (code) args.batch = code;
        const why = raw.match(/(?:l[ýy] do|vì|do)\s*:?\s*(.+)$/i);
        if (why) args.reason = why[1].trim();
        return { kind: 'write', tool: 'cancel_batch', args };
      }
      const args: Record<string, any> = {};
      if (code) args.batch = code;
      if (/\bdat\b/.test(n)) args.mode = 'RESERVE';
      else if (/\bban\b/.test(n)) args.mode = 'SELL';
      const q = extractBich(raw);
      const bare = n.match(/^\s*(\d+)\s*(?:bich)?\s*$/);
      if (q) args.quantity = q;
      else if (bare && i.ongoing && !('quantity' in i.ongoing.args)) args.quantity = Number(bare[1]);
      const cm = raw.match(/\bcho\s+(.+?)(?=\s+(?:lấy|lay|ngày|ngay|hẹn|hen|vào)(?:\s|$)|\s*[,.;]|$)/i);
      if (cm && !/^\d/.test(cm[1])) args.customer = titleCase(cm[1]);
      else if (i.ongoing && !('customer' in i.ongoing.args) && !/\d/.test(raw) && !/\b(dat|ban)\b/.test(n) && raw.trim().split(/\s+/).length <= 4) args.customer = titleCase(raw.replace(/[.!?]+$/, ''));
      if (/\b(lay|hen)\b/.test(n)) { const d = extractDate(raw, today); if (d) args.pickup_date = d; }
      return { kind: 'write', tool: 'split_batch', args };
    }

    if (small_group === 'batch_query') {
      const code = raw.match(CODE_RE)?.[1];
      if (code) {
        const b = (await i.runRead('get_batch', { batch: code })) as any;
        const lines = b.allocations.map((a: any) => `${a.customer} ${a.quantity} bịch (${a.status === 'DA_BAN' ? 'đã bán' : a.status === 'DAT_TRUOC' ? 'đặt trước' : 'đã hủy'})`);
        return { kind: 'text', text: `Lô ${b.code} • ${b.strain_name}: tổng ${b.quantity}, đã bán ${b.sold}, đã đặt ${b.reserved}, còn ${b.stock} bịch. Sẵn bán ${fmtDate(b.ready_date)}.${lines.length ? ' Chia: ' + lines.join('; ') + '.' : ''}` };
      }
      const strains = (await i.runRead('list_strains', {})) as { id: number; name: string; code: string }[];
      const phrase = symbolPhrase(forStrain(raw), strains) ?? matchStrainPhrase(forStrain(raw), strains.flatMap((s) => [s.name, s.code]));
      const matched = phrase ? strains.filter((s) => norm(`${s.name} ${s.code}`).includes(phrase)) : strains;
      if (phrase && matched.length > 1) return { kind: 'text', text: `“${phrase}” khớp ${matched.length} giống: ${matched.map((s, k) => `${k + 1}) ${s.name}`).join(', ')}. Bạn muốn hỏi giống nào?` };
      // Tìm lô theo giống / ngày cấy / "có thể đặt": liệt kê từng lô (kèm link ở giao diện). Không nói ngày => tìm ở MỌI ngày.
      const period = extractPeriod(raw, today);
      const canOrder = CAN_ORDER_RE.test(n);
      const searching = /^\s*tim(\s+kiem)?\b/.test(n) || /tìm/i.test(raw) || /\btat ca\b/.test(n);
      if (period || canOrder || (searching && phrase)) {
        const found: any[] = [];
        for (const s of matched.length === strains.length ? [undefined] : matched) {
          const part = (await i.runRead('list_batches', {
            ...(s ? { strain_id: s.id } : {}),
            ...(period ? { from: period.from, to: period.to } : {}),
            ...(canOrder ? { status: 'READY' } : {}),
          })) as any[];
          found.push(...part);
        }
        found.sort((x, y) => x.production_date.localeCompare(y.production_date) || x.code.localeCompare(y.code));
        const what = `${matched.length === strains.length ? 'lô' : `lô ${matched.map((s) => `${s.name} (${s.code})`).join(' / ')}`}${canOrder ? ' còn hàng, có thể đặt' : ''}`;
        const when = period ? ` có ngày cấy ${fmtDate(period.from)}${period.from === period.to ? '' : ` – ${fmtDate(period.to)}`}` : '';
        if (!found.length) return { kind: 'text', text: `Không có ${what} nào${when}.` };
        const shown = found.slice(0, 12).map((b) => `${b.code} (${b.total_kg}kg${matched.length === strains.length || matched.length > 1 ? `, ${b.strain_name}` : ''}, cấy ${fmtDate(b.production_date)}, còn ${b.stock} bịch)`);
        return { kind: 'text', text: `Có ${found.length} ${what}${when}${period ? '' : ' (tất cả các ngày)'}: ${shown.join('; ')}${found.length > shown.length ? `; … (+${found.length - shown.length} lô nữa)` : ''}.` };
      }
      const lines: string[] = [];
      for (const s of matched) {
        const lots = (await i.runRead('list_batches', { strain_id: s.id })) as any[];
        const ready = lots.filter((b) => b.readiness === 'READY').reduce((t, b) => t + Math.max(0, b.stock), 0);
        const all = lots.reduce((t, b) => t + Math.max(0, b.stock), 0);
        lines.push(`${s.name}: còn ${ready} bịch sẵn bán, tổng tồn kho ${all} bịch (${lots.length} lô)`);
      }
      return { kind: 'text', text: lines.join('. ') + '.' };
    }

    if (small_group === 'stats_report') {
      const strains = (await i.runRead('list_strains', {})) as { id: number; name: string; code: string }[];
      const phrase = symbolPhrase(forStrain(raw), strains) ?? matchStrainPhrase(forStrain(raw), strains.flatMap((s) => [s.name, s.code]));

      // ---- Tìm đơn đặt phôi theo NGÀY HẸN LẤY ----
      if (PICKUP_RE.test(n)) {
        const period = extractPeriod(raw, today);
        // Không nói khoảng nào => từ hôm nay trở đi (các đơn sắp đến hạn lấy).
        const args: Record<string, any> = period ? { pickup_from: period.from, pickup_to: period.to } : { pickup_from: today };
        if (phrase) args.strain = phrase;
        const st = (await i.runRead('get_stats', args)) as any;
        if (st.error) return { kind: 'text', text: st.error };
        const when = period
          ? (period.from === period.to ? `ngày ${fmtDate(period.from)}` : `từ ${fmtDate(period.from)} đến ${fmtDate(period.to)}`)
          : `từ hôm nay (${fmtDate(today)}) trở đi`;
        const strainName = st.strain_id ? strains.find((s) => s.id === st.strain_id)?.name : '';
        const items = st.items as any[];
        if (!st.items_total) return { kind: 'text', text: `Không có đơn đặt phôi${strainName ? ` ${strainName}` : ''} nào hẹn lấy ${when}.` };
        const rows = items.slice(0, 10).map((x) => `• ${fmtDate(x.pickup_date)} • ${x.customer}: ${x.quantity} bịch — lô ${x.batch_code} ${x.strain_name} ${x.link}`);
        const more = st.items_total > rows.length ? `\n(+${st.items_total - rows.length} đơn nữa, mở Phòng quản lý giống để xem đủ)` : '';
        return { kind: 'text', text: `Có ${st.items_total} đơn đặt phôi${strainName ? ` ${strainName}` : ''} hẹn lấy ${when}, tổng ${st.reserved} bịch:\n${rows.join('\n')}${more}` };
      }

      // Không nói ngày cụ thể => KHÔNG giới hạn ngày (thống kê tất cả các ngày).
      const period = extractPeriod(raw, today);
      const args: Record<string, any> = period ? { from: period.from, to: period.to } : {};
      if (phrase) args.strain = phrase;
      // trạng thái bịch: đã bán / đã đặt trước / tồn kho chưa đặt
      if (/\b(da ban|ban duoc)\b/.test(n)) args.bucket = 'SOLD';
      else if (CAN_ORDER_RE.test(n) || /(chua (bi )?dat|ton kho|con lai|san co)/.test(n)) args.bucket = 'AVAILABLE';
      else if (/\b(da dat|dat truoc)\b/.test(n)) args.bucket = 'RESERVED';
      const st = (await i.runRead('get_stats', args)) as any;
      if (st.error) return { kind: 'text', text: st.error };
      const label = { AVAILABLE: 'tồn chưa đặt', RESERVED: 'đã đặt', SOLD: 'đã bán' } as const;
      const strainName = st.strain_id ? strains.find((s) => s.id === st.strain_id)?.name : '';
      const head = `Thống kê ${period ? `${fmtDate(period.from)}${period.from === period.to ? '' : ` – ${fmtDate(period.to)}`}` : 'tất cả các ngày'}${strainName ? ` (${strainName})` : ''}${args.bucket ? ` • ${label[args.bucket as keyof typeof label]}` : ''}: ${st.total_batches} lô, ${st.total_planted} bịch cấy, đã bán ${st.sold}, đã đặt ${st.reserved}, tồn kho ${st.stock}.`;
      const rows = (st.items as any[]).slice(0, 8).map((x) => `• ${x.batch_code} ${x.strain_name}: ${label[x.bucket as keyof typeof label]} ${x.quantity} bịch${x.customer ? ` (${x.customer})` : ''}${x.pickup_date ? `, hẹn lấy ${fmtDate(x.pickup_date)}` : ''} ${x.link}`);
      const more = st.items_total > rows.length ? `\n(+${st.items_total - rows.length} dòng nữa, mở trang Thống kê để xem đủ)` : '';
      return { kind: 'text', text: head + (rows.length ? '\n' + rows.join('\n') + more : '') };
    }

    return { kind: 'text', text: 'Mình chưa hiểu lệnh này.' };
  }
}

function lastDay(iso: string) {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(d).padStart(2, '0')}`;
}
