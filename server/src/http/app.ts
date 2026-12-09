import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { makeClock, type Clock } from '../domain/dates';
import { createServices, type Services } from '../services';
import { AppError } from '../services/errors';
import { registerApiRoutes } from './routes';
import { registerMcp } from '../mcp';
import { registerAgentRoutes } from '../agent/routes';
import type { LlmProvider } from '../agent/llm';

export type BuildOpts = { cfg: Config; db: Db; clock?: Clock; llm?: LlmProvider };

export async function buildApp({ cfg, db, clock, llm }: BuildOpts) {
  const app = Fastify({ logger: false, bodyLimit: 1_000_000 });
  const svc: Services = createServices(db, clock ?? makeClock(cfg.tz), { appBaseUrl: cfg.appBaseUrl });

  await app.register(cors, { origin: cfg.corsOrigin, allowedHeaders: ['content-type', 'authorization', 'idempotency-key', 'x-user-id'], methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'] });

  // ---- Content-Type khoan dung (tránh 415 Unsupported Media Type) ----
  // Nhận: application/json (kể cả body rỗng), text/plain, form-urlencoded, không khai báo Content-Type, và mọi loại khác nếu nội dung là JSON.
  const parseJsonLoose = (raw: string) => {
    const t = raw.trim();
    if (!t) return {};
    try { return JSON.parse(t); } catch { throw new AppError('VALIDATION', 'Body không phải JSON hợp lệ. Hãy gửi JSON và header Content-Type: application/json.'); }
  };
  const NUMERIC_FORM_KEYS = new Set(['strain_id', 'total_kg', 'quantity', 'shelf_days', 'sapNgay', 'banMonths', 'datNgay']);
  app.removeContentTypeParser(['application/json', 'text/plain']);
  app.addContentTypeParser('text/plain', { parseAs: 'string' }, (_req, body, done) => { try { done(null, parseJsonLoose(String(body))); } catch (e) { done(e as Error); } });
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => { try { done(null, parseJsonLoose(String(body))); } catch (e) { done(e as Error); } });
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of new URLSearchParams(String(body))) out[k] = NUMERIC_FORM_KEYS.has(k) && v.trim() !== '' && !Number.isNaN(Number(v)) ? Number(v) : v;
    done(null, out);
  });
  app.addContentTypeParser('*', { parseAs: 'string' }, (_req, body, done) => { try { done(null, parseJsonLoose(String(body))); } catch (e) { done(e as Error); } });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err?.statusCode === 415) {
      return reply.code(415).send({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Loại nội dung không được hỗ trợ. Gửi JSON với header Content-Type: application/json.' } });
    }
    if (err?.statusCode === 429) {
      return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Bạn gửi quá nhiều tin nhắn, thử lại sau ít phút.' } });
    }
    if (err?.statusCode && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: { code: 'VALIDATION', message: err.message } });
    }
    console.error('[server]', err);
    return reply.code(500).send({ error: { code: 'INTERNAL', message: 'Lỗi máy chủ.' } });
  });

  registerApiRoutes(app, cfg, svc);
  await registerMcp(app, cfg, svc);
  await registerAgentRoutes(app, cfg, svc, db, llm);

  // Production: 1 container phục vụ luôn bản build của web.
  if (cfg.staticDir && fs.existsSync(cfg.staticDir)) {
    await app.register(fastifyStatic, { root: path.resolve(cfg.staticDir) });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api') && !req.url.startsWith('/agent') && !req.url.startsWith('/mcp')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Không có ${req.method} ${req.url}` } });
    });
  }
  return { app, svc };
}
