import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { strains } from '../db/schema';
import { compactKey, normKey, removeDiacritics } from '../domain/text';
import { AppError, notFound } from './errors';
import type { Ctx } from './context';
import type { AuditService } from './audit.service';
import { createStrainInput, parseOrThrow, updateStrainInput } from './schemas';

export type StrainDto = { id: number; code: string; name: string; description: string; shelf_days: number; created_at: string };
const toDto = (r: typeof strains.$inferSelect): StrainDto => ({
  id: r.id, code: r.code, name: r.name, description: r.description, shelf_days: r.shelfDays, created_at: r.createdAt,
});

export class StrainService {
  constructor(private db: Db, private audit: AuditService) {}

  async list(): Promise<StrainDto[]> {
    return this.db.select().from(strains).orderBy(strains.id).all().map(toDto);
  }

  async get(id: number): Promise<StrainDto> {
    const r = this.db.select().from(strains).where(eq(strains.id, id)).get();
    if (!r) throw notFound('loại giống');
    return toDto(r);
  }

  /**
   * ĐIỂM DUY NHẤT để đổi tên/ký hiệu giống thành đối tượng: khớp theo ký hiệu (code) HOẶC tên (name),
   * không phân biệt hoa thường/dấu/khoảng trắng. Mọi nơi khác (Agent, thống kê, REST) chỉ gọi hàm này,
   * và lưu `strain.id` chứ không lưu ký hiệu, nên đổi ký hiệu không làm hỏng dữ liệu hay logic.
   * Trả 0, 1 hoặc nhiều kết quả — validator dựa vào đây để hỏi lại.
   */
  async search(text: string): Promise<StrainDto[]> {
    const q = removeDiacritics(text).replace(/\s+/g, ' ').trim();
    const qc = compactKey(text);
    if (!qc) return [];
    const all = await this.list();
    const bySymbol = all.filter((s) => compactKey(s.code) === qc);
    if (bySymbol.length) return bySymbol;
    const byName = all.filter((s) => compactKey(s.name) === qc);
    if (byName.length) return byName;
    const tokens = q.split(' ').filter(Boolean);
    return all.filter((s) => {
      const hay = removeDiacritics(s.name + ' ' + s.code);
      return tokens.every((t) => hay.includes(t));
    });
  }

  /** Mọi cách người dùng có thể gọi các giống (tên + ký hiệu), dùng cho bộ phân tích câu. */
  async aliases(): Promise<string[]> {
    return (await this.list()).flatMap((s) => [s.name, s.code]);
  }

  private assertUnique(all: (typeof strains.$inferSelect)[], name: string, code: string, exceptId?: number) {
    const others = all.filter((s) => s.id !== exceptId);
    const clash = others.find((s) =>
      normKey(s.name) === normKey(name) || normKey(s.code) === normKey(code) ||
      compactKey(s.code) === compactKey(name) || compactKey(s.name) === compactKey(code) ||
      compactKey(s.code) === compactKey(code) || compactKey(s.name) === compactKey(name));
    if (clash) throw new AppError('CONFLICT', `Trùng với giống "${clash.name}" (ký hiệu ${clash.code}). Tên và ký hiệu không được trùng nhau, không phân biệt hoa thường.`);
  }

  async create(raw: unknown, ctx: Ctx): Promise<StrainDto> {
    return this.audit.wrap(ctx, 'strain.create', raw, async () => {
      if (ctx.role !== 'manager') throw new AppError('FORBIDDEN', 'Chỉ quản lý mới được thêm loại giống.');
      const input = parseOrThrow(createStrainInput, raw);
      const code = input.code ?? input.name;
      // Không phân biệt hoa thường: "Nấm mèo" và "nấm mèo" là CÙNG một giống.
      this.assertUnique(this.db.select().from(strains).all(), input.name, code);
      const row = this.db.insert(strains).values({
        code: code.trim().replace(/\s+/g, ' '), name: input.name.trim().replace(/\s+/g, ' '), nameKey: normKey(input.name), description: input.description ?? '', shelfDays: input.shelf_days ?? 15, createdAt: new Date().toISOString(),
      }).returning().get();
      return toDto(row);
    });
  }

  /** Sửa tên / ký hiệu / số ngày ăn giống. Lô cũ giữ ngày sẵn bán đã tính; lô sửa hoặc tạo mới dùng số ngày mới. */
  async update(id: number, raw: unknown, ctx: Ctx): Promise<StrainDto> {
    return this.audit.wrap(ctx, 'strain.update', { id, ...(raw as object) }, async () => {
      if (ctx.role !== 'manager') throw new AppError('FORBIDDEN', 'Chỉ quản lý mới được sửa loại giống.');
      const input = parseOrThrow(updateStrainInput, raw);
      const all = this.db.select().from(strains).all();
      const cur = all.find((s) => s.id === id);
      if (!cur) throw notFound('loại giống');
      const name = (input.name ?? cur.name).trim().replace(/\s+/g, ' ');
      const code = (input.code ?? cur.code).trim().replace(/\s+/g, ' ');
      this.assertUnique(all, name, code, id);
      const row = this.db.update(strains).set({
        name, code, nameKey: normKey(name), description: input.description ?? cur.description, shelfDays: input.shelf_days ?? cur.shelfDays,
      }).where(eq(strains.id, id)).returning().get();
      return toDto(row);
    });
  }
}

/** Nhãn hiển thị thống nhất: "Sò tím 30 (t30)". Mọi chỗ hiển thị giống đi qua đây. */
export const strainLabel = (s: { name: string; code: string }) => (normKey(s.name) === normKey(s.code) ? s.name : `${s.name} (${s.code})`);
