import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { resolveUser } from '../http/auth';
import type { Services } from '../services';
import { parseOrThrow } from '../services/schemas';
import { AgentService } from './agent.service';
import { AiSdkProvider, type LlmProvider } from './llm';
import { RuleProvider } from './rule';

const body = z.object({
  conversation_id: z.string().uuid().optional(),
  message: z.string().max(1000).optional(),
  confirm: z.boolean().optional(),
}).refine((b) => b.message !== undefined || b.confirm !== undefined, { message: 'Cần message hoặc confirm.' });

export function pickProvider(cfg: Config): LlmProvider {
  return cfg.llm.provider === 'llm' ? new AiSdkProvider(cfg.llm) : new RuleProvider();
}

export async function registerAgentRoutes(app: FastifyInstance, cfg: Config, svc: Services, db: Db, llm?: LlmProvider) {
  const agent = new AgentService(svc, db, llm ?? pickProvider(cfg));
  // Rate limit riêng cho /agent/chat để không bị gọi LLM liên tục gây tốn chi phí.
  await app.register(rateLimit, { global: false });
  const key = (req: any) => (cfg.authMode === 'token' ? String(req.headers.authorization ?? req.ip) : `${req.ip}:${req.headers['x-user-id'] ?? 1}`);

  app.post('/agent/chat', {
    config: { rateLimit: { max: cfg.agent.rateLimitMax, timeWindow: cfg.agent.rateLimitWindow, keyGenerator: key } },
  }, async (req) => agent.chat(parseOrThrow(body, req.body), resolveUser(req, cfg, svc)));

  app.get('/agent/conversations/:id', async (req) => agent.getConversation((req.params as any).id, resolveUser(req, cfg, svc).userId));
  app.get('/agent/conversations/:id/usage', async (req) => agent.usage((req.params as any).id, resolveUser(req, cfg, svc).userId));
  app.get('/agent/info', async () => ({ provider: (llm ?? { name: cfg.llm.provider }).name, model: cfg.llm.provider === 'llm' ? cfg.llm.model : 'rule-based' }));
}
