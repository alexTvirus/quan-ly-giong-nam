import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { normKey } from '../domain/text';
import * as schema from './schema';

export type Db = BetterSQLite3Database<typeof schema>;

const DDL = `
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'worker', token TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS strains (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', name_key TEXT NOT NULL DEFAULT '', shelf_days INTEGER NOT NULL DEFAULT 15, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS batches (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, strain_id INTEGER NOT NULL REFERENCES strains(id), total_kg REAL NOT NULL, quantity INTEGER NOT NULL, production_date TEXT NOT NULL, ready_date TEXT, planter TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'ACTIVE', cancel_reason TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS batches_strain_idx ON batches(strain_id);
CREATE INDEX IF NOT EXISTS batches_date_idx ON batches(production_date);
CREATE TABLE IF NOT EXISTS allocations (id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL REFERENCES batches(id), customer TEXT NOT NULL, quantity INTEGER NOT NULL, status TEXT NOT NULL, order_date TEXT NOT NULL, pickup_date TEXT NOT NULL DEFAULT '', sold_date TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS alloc_batch_idx ON allocations(batch_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, channel TEXT NOT NULL, action TEXT NOT NULL, input TEXT NOT NULL, result TEXT NOT NULL, ok INTEGER NOT NULL, source_text TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, state_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversation_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS msg_conv_idx ON conversation_messages(conversation_id);
CREATE TABLE IF NOT EXISTS idempotency_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, key TEXT NOT NULL, result_json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idem_scope_key ON idempotency_keys(scope, key);
CREATE TABLE IF NOT EXISTS llm_usage (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL, stage TEXT NOT NULL, model TEXT NOT NULL, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
`;

export function createDb(url: string): { db: Db; sqlite: Database.Database } {
  if (url !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(url)), { recursive: true });
  const sqlite = new Database(url);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(DDL);
  migrate(sqlite);
  return { db: drizzle(sqlite, { schema }), sqlite };
}

/** Nâng cấp DB cũ: thêm name_key (chữ thường) cho strains + chỉ mục duy nhất không phân biệt hoa thường. */
function migrate(sqlite: Database.Database) {
  const cols = sqlite.prepare('PRAGMA table_info(strains)').all() as { name: string }[];
  if (!cols.some((c) => c.name === 'name_key')) sqlite.exec("ALTER TABLE strains ADD COLUMN name_key TEXT NOT NULL DEFAULT ''");
  const rows = sqlite.prepare("SELECT id, name FROM strains WHERE name_key = ''").all() as { id: number; name: string }[];
  const upd = sqlite.prepare('UPDATE strains SET name_key = ? WHERE id = ?');
  for (const r of rows) upd.run(normKey(r.name), r.id);
  makeReadyDateNullable(sqlite);
  try {
    sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS strains_name_key ON strains(name_key)');
  } catch {
    console.warn('[db] Có giống trùng tên khác hoa/thường trong DB cũ, chưa tạo được chỉ mục duy nhất. Hãy gộp/xóa bản trùng.');
  }
}

/** DB cũ có ready_date NOT NULL: dựng lại bảng batches (giữ nguyên dữ liệu) để ngày sẵn bán có thể để trống. */
function makeReadyDateNullable(sqlite: Database.Database) {
  const col = (sqlite.prepare('PRAGMA table_info(batches)').all() as { name: string; notnull: number }[]).find((c) => c.name === 'ready_date');
  if (!col || col.notnull === 0) return;
  const sql = (sqlite.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='batches'").get() as { sql: string }).sql;
  const next = sql.replace(/CREATE TABLE\s+(IF NOT EXISTS\s+)?"?batches"?/i, 'CREATE TABLE batches_new').replace(/ready_date\s+TEXT\s+NOT NULL/i, 'ready_date TEXT');
  sqlite.pragma('foreign_keys = OFF');
  try {
    sqlite.transaction(() => {
      sqlite.exec(next);
      sqlite.exec('INSERT INTO batches_new SELECT * FROM batches');
      sqlite.exec('DROP TABLE batches');
      sqlite.exec('ALTER TABLE batches_new RENAME TO batches');
      sqlite.exec('CREATE INDEX IF NOT EXISTS batches_strain_idx ON batches(strain_id); CREATE INDEX IF NOT EXISTS batches_date_idx ON batches(production_date);');
    })();
  } finally {
    sqlite.pragma('foreign_keys = ON');
  }
}
