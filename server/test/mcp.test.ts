import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, describe, expect, it } from 'vitest';
import { makeApp } from './helpers';

describe('MCP Server (Giai đoạn 2) — /mcp Streamable HTTP', () => {
  let close: () => Promise<void> = async () => {};
  afterAll(async () => close());

  it('thấy đủ tool, gọi create_batch tạo được lô thật, lỗi nghiệp vụ trả isError', async () => {
    const { app, svc } = await makeApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as any).port;
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
    close = async () => { await client.close(); await app.close(); };

    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(['cancel_batch', 'create_batch', 'get_batch', 'get_stats', 'list_batches', 'list_strains', 'split_batch']);

    const strains = JSON.parse(((await client.callTool({ name: 'list_strains', arguments: {} })) as any).content[0].text);
    expect(strains).toHaveLength(5);

    const created: any = await client.callTool({ name: 'create_batch', arguments: { strain_id: 2, total_kg: 20, production_date: '2026-12-07', idempotency_key: 'mcp-1' } });
    expect(created.isError).toBeFalsy();
    const batch = JSON.parse(created.content[0].text);
    expect(batch.code).toBe('20261207-01');
    // thật sự nằm trong DB, đi qua cùng BatchService như REST
    expect((await svc.batches.get(batch.code)).strain_name).toBe('Sò trắng 45');
    // gọi lại cùng key không nhân đôi
    const again: any = await client.callTool({ name: 'create_batch', arguments: { strain_id: 2, total_kg: 20, production_date: '2026-12-07', idempotency_key: 'mcp-1' } });
    expect(JSON.parse(again.content[0].text).id).toBe(batch.id);
    expect((await svc.batches.list({})).length).toBe(4);

    const bad: any = await client.callTool({ name: 'split_batch', arguments: { batch: '20261201-01', customer: 'A', quantity: 999, mode: 'SELL' } });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/chỉ còn 15/);
    // thao tác qua MCP được ghi AuditLog với channel=mcp
    expect(svc.audit.list().some((r) => r.channel === 'mcp' && r.action === 'batch.create')).toBe(true);
  });
});
