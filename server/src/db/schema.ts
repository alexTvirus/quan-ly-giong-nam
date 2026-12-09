import { sqliteTable, text, integer, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  role: text('role', { enum: ['manager', 'worker'] }).notNull().default('worker'),
  token: text('token').notNull().unique(),
});

// Strain = loại giống (Sò trắng 30, Sò tím 45...). shelf_days = số ngày ăn giống.
export const strains = sqliteTable('strains', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  /** normKey(name): chữ thường để so sánh/duy nhất không phân biệt hoa thường. */
  nameKey: text('name_key').notNull().default(''),
  shelfDays: integer('shelf_days').notNull().default(15),
  createdAt: text('created_at').notNull(),
});

// Batch = lô giống. quantity = tổng bịch.
export const batches = sqliteTable(
  'batches',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    code: text('code').notNull().unique(),
    strainId: integer('strain_id').notNull().references(() => strains.id),
    totalKg: real('total_kg').notNull(),
    quantity: integer('quantity').notNull(),
    productionDate: text('production_date').notNull(),
    readyDate: text('ready_date'), // null = người cấy chưa nhập; nhập tay sau
    planter: text('planter').notNull().default(''),
    note: text('note').notNull().default(''),
    status: text('status', { enum: ['ACTIVE', 'CANCELLED'] }).notNull().default('ACTIVE'),
    cancelReason: text('cancel_reason').notNull().default(''),
    createdBy: integer('created_by'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('batches_strain_idx').on(t.strainId), index('batches_date_idx').on(t.productionDate)],
);

// Allocation = 1 dòng chia lô cho 1 người: đặt trước / đã bán / đã hủy. Hủy chỉ đổi trạng thái.
export const allocations = sqliteTable(
  'allocations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    batchId: integer('batch_id').notNull().references(() => batches.id),
    customer: text('customer').notNull(),
    quantity: integer('quantity').notNull(),
    status: text('status', { enum: ['DAT_TRUOC', 'DA_BAN', 'DA_HUY'] }).notNull(),
    orderDate: text('order_date').notNull(),
    pickupDate: text('pickup_date').notNull().default(''),
    soldDate: text('sold_date').notNull().default(''),
    note: text('note').notNull().default(''),
    createdBy: integer('created_by'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('alloc_batch_idx').on(t.batchId)],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const auditLogs = sqliteTable('audit_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  channel: text('channel', { enum: ['manual', 'chat', 'mcp'] }).notNull(),
  action: text('action').notNull(),
  input: text('input').notNull(),
  result: text('result').notNull(),
  ok: integer('ok', { mode: 'boolean' }).notNull(),
  sourceText: text('source_text').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

export const conversations = sqliteTable('conversations', {
  id: text('id').primaryKey(),
  userId: integer('user_id').notNull(),
  stateJson: text('state_json').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const conversationMessages = sqliteTable(
  'conversation_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    conversationId: text('conversation_id').notNull(),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    content: text('content').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('msg_conv_idx').on(t.conversationId)],
);

export const idempotencyKeys = sqliteTable(
  'idempotency_keys',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    resultJson: text('result_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('idem_scope_key').on(t.scope, t.key)],
);

export const llmUsage = sqliteTable('llm_usage', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  conversationId: text('conversation_id').notNull(),
  stage: text('stage').notNull(),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  createdAt: text('created_at').notNull(),
});
