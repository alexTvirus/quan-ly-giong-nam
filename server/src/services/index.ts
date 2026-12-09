import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { users } from '../db/schema';
import type { Clock } from '../domain/dates';
import { AuditService } from './audit.service';
import { BatchService } from './batch.service';
import { Idempotency } from './idempotency';
import { SettingsService } from './settings.service';
import { StatsService } from './stats.service';
import { StrainService } from './strain.service';

export function createServices(db: Db, clock: Clock, opts: { appBaseUrl?: string } = {}) {
  const audit = new AuditService(db);
  const idem = new Idempotency(db);
  const strains = new StrainService(db, audit);
  const batches = new BatchService(db, clock, audit, idem, opts.appBaseUrl ?? '');
  const stats = new StatsService(batches, strains);
  const settings = new SettingsService(db, audit);
  const findUserByToken = (token: string) => db.select().from(users).where(eq(users.token, token)).get();
  const findUserById = (id: number) => db.select().from(users).where(eq(users.id, id)).get();
  return { audit, strains, batches, stats, settings, clock, findUserByToken, findUserById };
}
export type Services = ReturnType<typeof createServices>;
