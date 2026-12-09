import { describe, expect, it } from 'vitest';
import { auditLogs, llmUsage } from '../src/db/schema';
import { makeApp } from './helpers';

async function session(opts: Parameters<typeof makeApp>[0] = {}) {
  const t = await makeApp(opts);
  let cid: string | undefined;
  const say = async (message: string) => {
    const r = await t.app.inject({ method: 'POST', url: '/agent/chat', payload: { conversation_id: cid, message } });
    expect(r.statusCode, r.body).toBe(200);
    const j = r.json();
    cid = j.conversation_id;
    return j;
  };
  const confirm = async (yes: boolean) => {
    const r = await t.app.inject({ method: 'POST', url: '/agent/chat', payload: { conversation_id: cid, confirm: yes } });
    expect(r.statusCode, r.body).toBe(200);
    return r.json();
  };
  const batches = async () => t.svc.batches.list({});
  return { ...t, say, confirm, batches, cid: () => cid! };
}

describe('Agent (Giai đoạn 3) — 5 kịch bản nghiệm thu của t1.md', () => {
  it('1. Tạo lô đủ thông tin ngay: hỏi xác nhận, CHƯA ghi; xác nhận xong mới ghi + AuditLog', async () => {
    const s = await session();
    const r = await s.say('Tạo lô sò tím 30, 30 ký, cấy hôm nay');
    expect(r.kind).toBe('confirm');
    expect(r.text).toMatch(/Tạo lô Sò tím 30, 30 bịch, cấy 07\/12\/2026, sẵn bán 22\/12\/2026/);
    expect(r.confirm.rows.map((x: any) => x.label)).toContain('Loại giống');
    expect(await s.batches()).toHaveLength(3); // chưa ghi gì

    const done = await s.say('đồng ý');
    expect(done.kind).toBe('result');
    expect(done.changed).toBe(true);
    expect(done.result).toEqual({ type: 'batch_created', batch_code: '20261207-01' });
    expect(await s.batches()).toHaveLength(4);

    const log = s.db.select().from(auditLogs).all().find((a) => a.action === 'batch.create')!;
    expect(log).toMatchObject({ channel: 'chat', ok: true, userId: 1 });
    expect(log.sourceText).toContain('Tạo lô sò tím 30, 30 ký, cấy hôm nay');
  });

  it('2. Thiếu thông tin: hỏi tiếp từng phần, gom slot qua nhiều lượt', async () => {
    const s = await session();
    const a = await s.say('Tạo lô sò tím 30');
    expect(a.kind).toBe('question');
    expect(a.text).toMatch(/tổng số kg, ngày cấy/);
    expect(a.slots.strain.status).toBe('filled');
    expect(a.slots.total_kg.status).toBe('missing');
    const b = await s.say('30 ký');
    expect(b.kind).toBe('question');
    expect(b.text).toMatch(/ngày cấy/);
    expect(b.text).not.toMatch(/tổng số kg/);
    const c = await s.say('hôm nay');
    expect(c.kind).toBe('confirm');
    expect(c.text).toMatch(/Sò tím 30, 30 bịch/);
    expect(await s.batches()).toHaveLength(3);
  });

  it('3. Tên giống mơ hồ: backend hỏi lại, chọn bằng số 1/2', async () => {
    const s = await session();
    const a = await s.say('Tạo lô sò, 20 ký, cấy hôm nay');
    expect(a.kind).toBe('question');
    expect(a.slots.strain.status).toBe('ambiguous');
    expect(a.text).toMatch(/khớp 3 giống: 1\) Sò tím 30 \(t30\), 2\) Sò trắng 45 \(p45\), 3\) Sò trắng 60 \(p60\)/);
    const b = await s.say('2');
    expect(b.kind).toBe('confirm');
    expect(b.text).toMatch(/Sò trắng 45, 20 bịch/);
    const done = await s.say('ok');
    expect(done.result.batch_code).toBe('20261207-01');
    expect((await s.svc.batches.get('20261207-01')).strain_name).toBe('Sò trắng 45');
  });

  it('3b. Giống không tồn tại (tìm thấy 0): báo và liệt kê giống hiện có', async () => {
    const s = await session();
    const a = await s.say('Tạo lô nấm bào ngư, 10 ký, cấy hôm nay');
    expect(a.kind).toBe('question');
    expect(a.text).toMatch(/Không tìm thấy giống/);
    expect(a.text).toMatch(/Sò tím 30 \(t30\), Sò trắng 45 \(p45\), Sò trắng 60 \(p60\), Nấm rơm \(nr\), Nấm mèo \(nm\)/);
  });

  it('4. Chia lô vượt số lượng: báo lỗi, gợi ý, sửa số thì xác nhận được', async () => {
    const s = await session();
    const a = await s.say('Đặt 50 bịch lô 20261201-01 cho chị Lan lấy ngày 20/12');
    expect(a.kind).toBe('question');
    expect(a.text).toMatch(/chỉ còn 15 bịch, không đủ 50/);
    expect(a.slots.quantity.status).toBe('invalid');
    const b = await s.say('5 bịch');
    expect(b.kind).toBe('confirm');
    expect(b.text).toMatch(/Đặt 5 bịch lô 20261201-01 cho Chị Lan, hẹn lấy 20\/12\/2026/);
    const c = await s.confirm(true);
    expect(c.kind).toBe('result');
    expect(c.text).toMatch(/Lô còn 10 bịch/);
    expect((await s.svc.batches.get('20261201-01')).stock).toBe(10);
  });

  it('5. Đổi chủ đề giữa chừng (tạo lô -> thống kê): lọc lại từ đầu, bỏ slot dở dang', async () => {
    const s = await session();
    await s.say('Tạo lô nấm mèo');
    const r = await s.say('Thống kê từ 01/12 đến 31/12');
    expect(r.kind).toBe('text');
    expect(r.text).toMatch(/3 lô, 65 bịch cấy, đã bán 5, đã đặt 16, tồn kho 44/);
    expect(r.ui).toMatchObject({ type: 'open_stats', from: '2026-12-01', to: '2026-12-31' });
    // quay lại tạo lô: không dính slot cũ ("nấm mèo")
    const again = await s.say('Tạo lô, 10 ký');
    expect(again.slots.strain.status).toBe('missing');
    expect(await s.batches()).toHaveLength(3);
  });

  it('Hủy ở bước xác nhận: không ghi gì', async () => {
    const s = await session();
    await s.say('Tạo lô nấm rơm, 8 ký, cấy hôm nay');
    const r = await s.say('hủy');
    expect(r.text).toMatch(/Đã hủy lệnh/);
    expect(await s.batches()).toHaveLength(3);
    expect((await s.confirm(true)).text).toMatch(/không có lệnh nào/);
  });

  it('Ngày cấy tương lai bị validator chặn trước khi hỏi xác nhận', async () => {
    const s = await session();
    const r = await s.say('Tạo lô sò tím 30, 10 ký, cấy ngày 20/12');
    expect(r.kind).toBe('question');
    expect(r.text).toMatch(/đang ở tương lai/);
  });

  it('Hỏi tồn kho: đọc qua tool, trả số liệu thật, không cần xác nhận', async () => {
    const s = await session();
    const r = await s.say('Còn bao nhiêu bịch sò tím 30?');
    expect(r.kind).toBe('text');
    expect(r.text).toMatch(/Sò tím 30: còn 0 bịch sẵn bán, tổng tồn kho 15 bịch \(1 lô\)/);
    const d = await s.say('Chi tiết lô 20261201-01');
    expect(d.text).toMatch(/tổng 30, đã bán 5, đã đặt 10, còn 15/);
    expect(d.ui).toEqual({ type: 'open_batch', code: '20261201-01' });
  });

  it('Hủy lô qua chat: quản lý được, nhân viên bị từ chối ngay từ validator', async () => {
    const boss = await session();
    const a = await boss.say('Hủy lô 20261203-01 vì nhiễm mốc');
    expect(a.kind).toBe('confirm');
    expect(a.confirm.rows.find((x: any) => x.label === 'Đặt trước sẽ bị hủy').value).toBe('6');
    const done = await boss.say('đồng ý');
    expect(done.text).toMatch(/Đã hủy lô 20261203-01, kèm 1 dòng đặt trước/);
    expect((await boss.svc.batches.get('20261203-01')).cancel_reason).toBe('nhiễm mốc');

    const staff = await session({ env: { AUTH_MODE: 'dev' } });
    const r = await staff.app.inject({ method: 'POST', url: '/agent/chat', headers: { 'x-user-id': '2' }, payload: { message: 'Hủy lô 20261203-01' } });
    expect(r.json().text).toMatch(/Chỉ quản lý mới được hủy lô/);
  });

  it('Bấm xác nhận 2 lần liên tiếp không tạo trùng (idempotency + state)', async () => {
    const s = await session();
    await s.say('Tạo lô nấm rơm, 8 ký, cấy hôm nay');
    await s.confirm(true);
    const again = await s.confirm(true);
    expect(again.text).toMatch(/không có lệnh nào/);
    expect(await s.batches()).toHaveLength(4);
  });

  it('Tồn kho đổi giữa lúc hỏi và lúc xác nhận: kiểm tra lại, không ghi sai', async () => {
    const s = await session();
    await s.say('Đặt 10 bịch lô 20261201-01 cho chị Mai lấy ngày 20/12');
    await s.svc.batches.split('20261201-01', { customer: 'Khác', quantity: 10, mode: 'SELL' }, { userId: 1, userName: 'x', role: 'manager', channel: 'manual' });
    const r = await s.confirm(true);
    expect(r.kind).toBe('question');
    expect(r.text).toMatch(/chưa ghi.*chỉ còn 5 bịch/s);
    expect((await s.svc.batches.get('20261201-01')).stock).toBe(5);
  });

  it('Người khác không đọc được cuộc trò chuyện của mình; câu lạc đề được trả lời bằng hướng dẫn', async () => {
    const s = await session();
    const hi = await s.say('hôm nay trời đẹp quá');
    expect(hi.text).toMatch(/Mình có thể giúp/);
    const r = await s.app.inject({ method: 'GET', url: `/agent/conversations/${s.cid()}`, headers: { 'x-user-id': '2' } });
    expect(r.statusCode).toBe(403);
    expect((await s.app.inject({ method: 'GET', url: `/agent/conversations/${s.cid()}` })).json().messages.length).toBe(2);
  });

  it('rate limit /agent/chat', async () => {
    const s = await session({ env: { AGENT_RATE_LIMIT_MAX: '3' } });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await s.app.inject({ method: 'POST', url: '/agent/chat', payload: { message: 'xin chào' } })).statusCode);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });
});

describe('LLM: bỏ model + log request/response', () => {
  it('LLM_MODEL trống => request không có "model"; LLM_LOG=full ghi file, không lộ API key; basic không lộ nội dung', async () => {
    const http = await import('node:http');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const bodies: any[] = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        bodies.push(JSON.parse(raw));
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'gateway-picked', choices: [{ index: 0, finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'select_group', arguments: JSON.stringify({ large_group: 'none', small_group: 'none' }) } }] } }], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as any).port;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llmlog-'));
    try {
      for (const mode of ['full', 'basic'] as const) {
        const file = path.join(dir, `${mode}.jsonl`);
        const s = await session({ env: { LLM_PROVIDER: 'llm', LLM_API_KEY: 'sk-SECRET', LLM_BASE_URL: `http://127.0.0.1:${port}/v1`, LLM_MODEL: '', LLM_LOG: mode, LLM_LOG_FILE: file } });
        await s.say('bí mật: tạo lô nấm mèo');
        const last = bodies[bodies.length - 1];
        expect('model' in last).toBe(false);
        const text = fs.readFileSync(file, 'utf8');
        const lines = text.trim().split('\n').map((l) => JSON.parse(l));
        expect(lines.map((l) => l.dir)).toEqual(['request', 'response']);
        expect(lines[0]).toMatchObject({ stage: 'router', method: 'POST' });
        expect(lines[0].conversation_id).toBeTruthy();
        expect(lines[1]).toMatchObject({ status: 200, stage: 'router' });
        expect(text).not.toContain('sk-SECRET');
        if (mode === 'full') expect(text).toContain('bí mật: tạo lô nấm mèo');
        else {
          expect(text).not.toContain('bí mật');
          expect(lines[0].summary).toMatchObject({ model: '(không gửi)', tools: ['select_group'] });
          expect(lines[1].summary.usage.prompt_tokens).toBe(7);
        }
      }
    } finally { server.close(); }
  });
});

describe('LLM không hỗ trợ tool calling (model nhỏ/local) — chế độ json', () => {
  it('parse nhóm & JSON lẫn trong chữ', async () => {
    const { parseGroupText, extractJsonObject } = await import('../src/agent/llm');
    expect(parseGroupText('batch_modify.')?.small_group).toBe('batch_modify');
    expect(parseGroupText('Nhóm: stats_report')?.large_group).toBe('report');
    expect(parseGroupText('report')?.small_group).toBe('stats_report');
    expect(parseGroupText('batch\n')).toBeNull(); // nhóm lớn có nhiều nhóm nhỏ: không đoán bừa
    expect(parseGroupText('none')).toBeNull();
    expect(extractJsonObject('Đây: ```json\n{"tool":"x","args":{"a":"}{"}}\n``` hết')).toEqual({ tool: 'x', args: { a: '}{' } });
    expect(extractJsonObject('không có json')).toBeNull();
  });

  it('auto: thử native, model trả chữ "batch" => tự chuyển json; router 1 từ, thực thi bằng JSON, vẫn xin xác nhận trước khi ghi', async () => {
    const http = await import('node:http');
    const reqs: any[] = [];
    const reply = (res: any, content: string) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'gemma', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }], usage: { prompt_tokens: 10, completion_tokens: 3 } })); };
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const b = JSON.parse(raw); reqs.push(b);
        const sys = String(b.messages[0]?.content ?? '');
        const last = String(b.messages[b.messages.length - 1]?.content ?? '');
        if (b.tools) return reply(res, 'batch\n');                 // model không biết tool calling
        if (sys.includes('ĐÚNG MỘT TỪ')) return reply(res, 'batch_create');
        if (last.includes('[Kết quả tool list_strains]')) return reply(res, '{"tool":"create_batch","args":{"strain_name":"nấm mèo","total_kg":25,"production_date":"2026-12-07"}}');
        return reply(res, '```json\n{"tool":"list_strains","args":{}}\n```');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as any).port;
    try {
      const s = await session({ env: { LLM_PROVIDER: 'llm', LLM_API_KEY: 'k', LLM_BASE_URL: `http://127.0.0.1:${port}/v1`, LLM_MODEL: 'gemma', LLM_MAX_RETRIES: '0' } });
      const r = await s.say('tạo lô nấm mèo 25 ký hôm nay');
      expect(r.kind).toBe('confirm');
      expect(r.text).toMatch(/Tạo lô Nấm mèo, 25 bịch/);
      expect(await s.batches()).toHaveLength(3);
      expect(reqs[0].tools).toBeTruthy();                // lần đầu thử native
      const n = reqs.length;
      await s.say('hủy');
      await s.say('tạo lô nấm mèo 25 ký hôm nay');
      expect(reqs.slice(n).every((q) => !q.tools)).toBe(true); // đã nhớ: không gửi tools nữa
      const done = await s.say('đồng ý');
      expect(done.result.batch_code).toBe('20261207-01');
    } finally { server.close(); }
  });

  it('LLM_TOOL_MODE=json: không bao giờ gửi tools', async () => {
    const http = await import('node:http');
    const reqs: any[] = [];
    const server = http.createServer((req, res) => {
      let raw = ''; req.on('data', (c) => (raw += c));
      req.on('end', () => { reqs.push(JSON.parse(raw)); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'none' } }], usage: {} })); });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const s = await session({ env: { LLM_PROVIDER: 'llm', LLM_API_KEY: 'k', LLM_BASE_URL: `http://127.0.0.1:${(server.address() as any).port}/v1`, LLM_TOOL_MODE: 'json' } });
      const r = await s.say('xin chào');
      expect(r.text).toMatch(/Mình có thể giúp/);
      expect(reqs).toHaveLength(1);
      expect(reqs[0].tools).toBeUndefined();
    } finally { server.close(); }
  });
});

describe('LLM: kiểm soát header/body của request', () => {
  it('LLM_AUTH=none không gửi Authorization; thêm header, xoá/gộp body; log chỉ ghi tên header', async () => {
    const http = await import('node:http');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const seen: { headers: any; body: any }[] = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        seen.push({ headers: req.headers, body: JSON.parse(raw) });
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'select_group', arguments: JSON.stringify({ large_group: 'none', small_group: 'none' }) } }] } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as any).port;
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'llmreq-')), 'l.jsonl');
    try {
      const base = { LLM_PROVIDER: 'llm', LLM_BASE_URL: `http://127.0.0.1:${port}/v1`, LLM_MODEL: 'm', LLM_LOG: 'basic', LLM_LOG_FILE: file };
      const s1 = await session({ env: { ...base, LLM_API_KEY: 'sk-SECRET', LLM_AUTH: 'none', LLM_HEADERS: '{"x-team":"giong-nam"}', LLM_BODY_OMIT: 'tool_choice', LLM_BODY_EXTRA: '{"metadata":{"app":"qlgn"}}' } });
      await s1.say('xin chào');
      expect(seen[0].headers.authorization).toBeUndefined();
      expect(JSON.stringify(seen[0].headers)).not.toContain('sk-SECRET');
      expect(seen[0].headers['x-team']).toBe('giong-nam');
      expect('tool_choice' in seen[0].body).toBe(false);
      expect(seen[0].body.metadata).toEqual({ app: 'qlgn' });
      expect(seen[0].body.model).toBe('m');
      const log = JSON.parse(fs.readFileSync(file, 'utf8').split('\n')[0]);
      expect(log.header_names).toContain('x-team');
      expect(log.header_names).not.toContain('authorization');

      const s2 = await session({ env: { ...base, LLM_API_KEY: 'sk-SECRET', LLM_AUTH: 'header:x-api-key' } });
      await s2.say('xin chào');
      const h = seen[seen.length - 1].headers;
      expect([h.authorization, h['x-api-key']]).toEqual([undefined, 'sk-SECRET']);

      // không key, chỉ khai báo LLM_BASE_URL + LLM_AUTH=none => tự chọn LLM thật (không rơi về bộ luật)
      const { loadConfig } = await import('../src/config');
      expect(loadConfig({ LLM_AUTH: 'none', LLM_BASE_URL: 'http://gw/v1' } as any).llm.provider).toBe('llm');
      expect(loadConfig({ LLM_AUTH: 'none' } as any).llm.provider).toBe('rule');
    } finally { server.close(); }
  });
});

describe('Agent + LLM thật (mock server tương thích OpenAI)', () => {
  it('Router chọn nhóm -> chỉ gửi tool đã lọc -> LLM gọi tool đọc rồi tool ghi -> backend xin xác nhận -> ghi + log token', async () => {
    const http = await import('node:http');
    const seen: { tools: string[]; stage: string }[] = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const b = JSON.parse(raw);
        const names: string[] = (b.tools ?? []).map((t: any) => t.function.name);
        const last = b.messages[b.messages.length - 1];
        let message: any;
        if (b.tool_choice?.function?.name === 'select_group') {
          seen.push({ tools: names, stage: 'router' });
          message = { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'select_group', arguments: JSON.stringify({ large_group: 'batch', small_group: 'batch_create' }) } }] };
        } else if (last.role === 'tool') {
          seen.push({ tools: names, stage: 'exec-2' });
          message = { role: 'assistant', content: null, tool_calls: [{ id: 'c2', type: 'function', function: { name: 'create_batch', arguments: JSON.stringify({ strain_id: 5, total_kg: 25, production_date: '2026-12-07' }) } }] };
        } else {
          seen.push({ tools: names, stage: 'exec-1' });
          message = { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'list_strains', arguments: '{}' } }] };
        }
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: 'mock', choices: [{ index: 0, finish_reason: 'tool_calls', message }], usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 } }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as any).port;
    try {
      const s = await session({ env: { LLM_PROVIDER: 'llm', LLM_API_KEY: 'sk-test', LLM_BASE_URL: `http://127.0.0.1:${port}/v1`, LLM_MODEL: 'mock' } });
      const r = await s.say('tạo lô nấm mèo 25 ký hôm nay');
      expect(r.kind).toBe('confirm');
      expect(r.text).toMatch(/Tạo lô Nấm mèo, 25 bịch, cấy 07\/12\/2026, sẵn bán 25\/12\/2026/);
      // router chỉ thấy 1 tool select_group; thực thi chỉ thấy đúng 2 tool của nhóm batch_create
      expect(seen[0]).toEqual({ stage: 'router', tools: ['select_group'] });
      expect(seen[1].tools.sort()).toEqual(['create_batch', 'list_strains']);
      expect(await s.batches()).toHaveLength(3);
      const done = await s.say('đồng ý');
      expect(done.result.batch_code).toBe('20261207-01');
      const usage = (await s.app.inject(`/agent/conversations/${s.cid()}/usage`)).json();
      expect(usage.total_input_tokens).toBeGreaterThanOrEqual(300);
      expect(s.db.select().from(llmUsage).all().map((u) => u.stage)).toContain('router');
    } finally {
      server.close();
    }
  });

  it('LLM lỗi mạng: trả lời thân thiện, không ghi gì', async () => {
    const s = await session({ env: { LLM_PROVIDER: 'llm', LLM_API_KEY: 'sk-test', LLM_BASE_URL: 'http://127.0.0.1:9/v1', LLM_MAX_RETRIES: '0' } });
    const r = await s.say('tạo lô nấm mèo');
    expect(r.kind).toBe('error');
    expect(await s.batches()).toHaveLength(3);
  });
});
