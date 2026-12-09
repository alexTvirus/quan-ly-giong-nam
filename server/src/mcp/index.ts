import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config';
import { resolveUser } from '../http/auth';
import type { Services } from '../services';
import type { Ctx } from '../services/context';
import { AppError } from '../services/errors';
import { TOOLS } from '../tools';

/** Mỗi tool MCP chỉ là wrapper gọi đúng Service mà REST API đang dùng (xem src/tools.ts). */
export function buildMcpServer(svc: Services, ctx: Ctx) {
  const server = new McpServer({ name: 'quan-ly-giong-nam', version: '2.0.0' });
  for (const t of Object.values(TOOLS)) {
    server.registerTool(
      t.name,
      { description: t.description, inputSchema: t.shape, annotations: { readOnlyHint: !t.write, destructiveHint: t.name === 'cancel_batch' } },
      async (args: any) => {
        try {
          const out = await t.run(svc, ctx, args);
          return { content: [{ type: 'text' as const, text: JSON.stringify(out) }] };
        } catch (e) {
          const msg = e instanceof AppError ? `${e.code}: ${e.message}${e.details ? ' ' + JSON.stringify(e.details) : ''}` : 'Lỗi không xác định';
          return { isError: true, content: [{ type: 'text' as const, text: msg }] };
        }
      },
    );
  }
  return server;
}

export async function registerMcp(app: FastifyInstance, cfg: Config, svc: Services) {
  // Stateless Streamable HTTP: mỗi request 1 server + transport, danh tính lấy từ header Authorization.
  app.post('/mcp', async (req, reply) => {
    const user = resolveUser(req, cfg, svc);
    const server = buildMcpServer(svc, { ...user, channel: 'mcp' });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    // Client MCP tự viết hay quên header: bổ sung để transport không trả 415/406.
    const h = req.raw.headers;
    if (!String(h['content-type'] ?? '').toLowerCase().includes('application/json')) setHeader(req.raw, 'content-type', 'application/json');
    const accept = String(h.accept ?? '');
    if (!accept.includes('application/json') || !accept.includes('text/event-stream')) setHeader(req.raw, 'accept', 'application/json, text/event-stream');
    reply.hijack();
    for (const [k, v] of Object.entries(reply.getHeaders())) if (v !== undefined) reply.raw.setHeader(k, v as string);
    reply.raw.on('close', () => { void transport.close(); void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req.raw, reply.raw, req.body);
  });
  const notAllowed = async (_req: unknown, reply: any) =>
    reply.code(405).send({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. Dùng POST /mcp (Streamable HTTP, stateless).' }, id: null });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}

/** Ghi header vào cả `headers` lẫn `rawHeaders`: transport MCP dựng lại Request từ rawHeaders nên chỉ sửa `headers` là chưa đủ. */
function setHeader(req: import('node:http').IncomingMessage, name: string, value: string) {
  req.headers[name] = value;
  const raw = req.rawHeaders;
  for (let i = 0; i < raw.length; i += 2) {
    if (raw[i].toLowerCase() === name) { raw[i + 1] = value; return; }
  }
  raw.push(name, value);
}
