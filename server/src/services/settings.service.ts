import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { settings } from '../db/schema';
import { AppError } from './errors';
import type { Ctx } from './context';
import type { AuditService } from './audit.service';
import { parseOrThrow, settingsInput, type SettingsInput } from './schemas';

export const DEFAULT_SETTINGS: SettingsInput = { sapNgay: 3, banMode: '1', banMonths: 1, datMode: 'all', datNgay: 7, tonMode: 'all', soLoTrangChu: 10 };
const KEY = 'home_dashboard';

export class SettingsService {
  constructor(private db: Db, private audit: AuditService) {}

  async get(): Promise<SettingsInput> {
    const row = this.db.select().from(settings).where(eq(settings.key, KEY)).get();
    if (!row) return DEFAULT_SETTINGS;
    const parsed = settingsInput.safeParse(JSON.parse(row.valueJson));
    return parsed.success ? parsed.data : DEFAULT_SETTINGS;
  }

  async put(raw: unknown, ctx: Ctx): Promise<SettingsInput> {
    return this.audit.wrap(ctx, 'settings.put', raw, async () => {
      if (ctx.role !== 'manager') throw new AppError('FORBIDDEN', 'Chỉ quản lý mới được sửa cài đặt.');
      const v = parseOrThrow(settingsInput, raw);
      const now = new Date().toISOString();
      this.db.insert(settings).values({ key: KEY, valueJson: JSON.stringify(v), updatedAt: now })
        .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(v), updatedAt: now } }).run();
      return v;
    });
  }
}
