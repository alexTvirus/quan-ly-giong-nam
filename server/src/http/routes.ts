import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../config';
import type { Services } from '../services';
import type { Ctx } from '../services/context';
import { AppError, invalid } from '../services/errors';
import { resolveUser } from './auth';

export function ctxOf(req: FastifyRequest, cfg: Config, svc: Services): Ctx {
  return { ...resolveUser(req, cfg, svc), channel: 'manual' };
}

const idemKey = (req: FastifyRequest) => {
  const v = req.headers['idempotency-key'];
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null;
};

const intParam = (v: unknown, name = 'id') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw invalid(`${name} phải là số nguyên dương.`);
  return n;
};

export function registerApiRoutes(app: FastifyInstance, cfg: Config, svc: Services) {
  app.get('/api/health', async () => ({ ok: true, today: svc.clock() }));
  app.get('/api/me', async (req) => {
    const { userId, userName, role } = ctxOf(req, cfg, svc);
    return { id: userId, name: userName, role };
  });

  // --- strains ---
  app.get('/api/strains', async () => svc.strains.list());
  app.get('/api/strains/:id', async (req) => svc.strains.get(intParam((req.params as any).id)));
  app.post('/api/strains', async (req, reply) => {
    const out = await svc.strains.create(req.body, ctxOf(req, cfg, svc));
    return reply.code(201).send(out);
  });

  app.patch('/api/strains/:id', async (req) => svc.strains.update(intParam((req.params as any).id), req.body, ctxOf(req, cfg, svc)));

  // --- batches ---
  app.get('/api/batches', async (req) => svc.batches.list(req.query));
  app.get('/api/batches/:id', async (req) => svc.batches.get((req.params as any).id));
  app.post('/api/batches', async (req, reply) => {
    const out = await svc.batches.create(req.body, ctxOf(req, cfg, svc), idemKey(req));
    return reply.code(out.idempotent_replay ? 200 : 201).send(out);
  });
  app.patch('/api/batches/:id', async (req) => svc.batches.update((req.params as any).id, req.body, ctxOf(req, cfg, svc)));
  app.post('/api/batches/:id/split', async (req, reply) => {
    const out = await svc.batches.split((req.params as any).id, req.body, ctxOf(req, cfg, svc), idemKey(req));
    return reply.code(out.idempotent_replay ? 200 : 201).send(out);
  });
  app.post('/api/batches/:id/cancel', async (req) => svc.batches.cancel((req.params as any).id, req.body ?? {}, ctxOf(req, cfg, svc)));

  // --- allocations ---
  app.get('/api/allocations', async () => svc.batches.listAllocations());
  app.post('/api/allocations/:id/sell', async (req) => svc.batches.sellAllocation(intParam((req.params as any).id), ctxOf(req, cfg, svc)));
  app.post('/api/allocations/:id/cancel', async (req) => svc.batches.cancelAllocation(intParam((req.params as any).id), ctxOf(req, cfg, svc)));

  // --- stats / settings / audit ---
  app.get('/api/stats', async (req) => svc.stats.compute(req.query));
  app.get('/api/settings', async () => svc.settings.get());
  app.put('/api/settings', async (req) => svc.settings.put(req.body, ctxOf(req, cfg, svc)));
  app.get('/api/audit-logs', async (req) => {
    const ctx = ctxOf(req, cfg, svc);
    if (ctx.role !== 'manager') throw new AppError('FORBIDDEN', 'Chỉ quản lý mới xem được nhật ký.');
    return svc.audit.list(Number((req.query as any)?.limit ?? 100));
  });
}
