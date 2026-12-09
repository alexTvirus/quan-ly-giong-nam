import { loadConfig } from './config';
import { createDb } from './db/client';
import { seedBase } from './db/seed';
import { buildApp } from './http/app';

const cfg = loadConfig();
const { db } = createDb(cfg.databaseUrl);
seedBase(db);
const { app } = await buildApp({ cfg, db });
await app.listen({ port: cfg.port, host: cfg.host });
console.log(`[app] http://localhost:${cfg.port}  REST /api • MCP /mcp • Agent POST /agent/chat`);
console.log(`[app] auth=${cfg.authMode} • LLM provider=${cfg.llm.provider}${cfg.llm.provider === 'llm' ? ` (${cfg.llm.model} @ ${cfg.llm.baseUrl})` : ' (luật, không cần API key)'}`);
