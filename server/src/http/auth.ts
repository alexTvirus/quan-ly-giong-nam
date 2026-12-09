import type { FastifyRequest } from 'fastify';
import type { Config } from '../config';
import type { Ctx } from '../services/context';
import type { Services } from '../services';
import { AppError } from '../services/errors';

/** Lấy người dùng từ request. Agent và MCP đều đi qua đây nên luôn chạy dưới quyền đúng người. */
export function resolveUser(req: FastifyRequest, cfg: Config, svc: Services): Omit<Ctx, 'channel'> {
  const header = req.headers.authorization;
  if (cfg.authMode === 'token') {
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const u = token ? svc.findUserByToken(token) : undefined;
    if (!u) throw new AppError('UNAUTHORIZED', 'Thiếu hoặc sai token. Gửi header Authorization: Bearer <token>.');
    return { userId: u.id, userName: u.name, role: u.role };
  }
  const wanted = Number(req.headers['x-user-id'] ?? 1);
  const u = svc.findUserById(Number.isFinite(wanted) ? wanted : 1) ?? svc.findUserById(1);
  if (!u) return { userId: 0, userName: 'dev', role: 'manager' };
  return { userId: u.id, userName: u.name, role: u.role };
}
