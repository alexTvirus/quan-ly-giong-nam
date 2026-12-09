import { loadConfig } from '../src/config';
import { createDb } from '../src/db/client';
import { seedDemo } from '../src/db/seed';
import { buildApp } from '../src/http/app';
import type { LlmProvider } from '../src/agent/llm';
import type { Ctx } from '../src/services/context';

export const TODAY = '2026-12-07';
export const manager: Ctx = { userId: 1, userName: 'Anh Hùng', role: 'manager', channel: 'manual' };
export const worker: Ctx = { userId: 2, userName: 'Chị Lan', role: 'worker', channel: 'manual' };

export async function makeApp(opts: { seed?: boolean; env?: Record<string, string>; llm?: LlmProvider } = {}) {
  const cfg = loadConfig({ DATABASE_URL: ':memory:', LLM_PROVIDER: 'rule', ...opts.env } as any);
  const { db } = createDb(':memory:');
  if (opts.seed !== false) seedDemo(db);
  const built = await buildApp({ cfg, db, clock: () => TODAY, llm: opts.llm });
  return { ...built, db, cfg };
}
