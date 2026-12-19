import { z } from 'zod';

/** Receipt photos are shrunk on the phone; this is the most the server keeps for one. */
export const MAX_PHOTO = 160_000;
/** Product photos are smaller still, because the whole product list syncs to every phone. */
export const MAX_ITEM_PHOTO = 50_000;

const kobo = z.number().int().min(0).max(1e15);
const ms = z.number().int().min(0);
const text = (max = 200) => z.string().max(max);
const method = z.enum(['cash', 'transfer', 'pos']);
const accountId = z.string().uuid().nullable().default(null);

const base = {
  id: z.string().uuid(),
  created_at: ms,
  updated_at: ms,
  deleted: z.boolean().default(false),
};

/** Tables the phone may sync, with the columns it may write. business_id always comes from the token. */
export const syncTables = {
  items: z.object({
    ...base,
    name: text(),
    unit: text(20).default('pcs'),
    cost_price: kobo,
    sell_price: kobo,
    low_stock_at: z.number().int().min(0).default(0),
    archived: z.boolean().default(false),
    code: text(60).default(''),
    category: text(60).default(''),
    pack_unit: text(20).default(''),
    pack_size: z.number().min(0).max(1e6).finite().default(0),
    wholesale_price: kobo.default(0),
    wholesale_min: z.number().min(0).max(1e9).finite().default(0),
    /** A small product photo, shrunk on the phone, as a JPEG, PNG or WebP data URL. */
    photo: z
      .string()
      .max(MAX_ITEM_PHOTO, 'The product photo is too big.')
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The product photo must be a picture')
      .nullable()
      .default(null),
  }),
  stock_moves: z.object({
    ...base,
    item_id: z.string().uuid(),
    qty_change: z.number().finite(),
    reason: z.enum(['restock', 'sale', 'adjust', 'damage', 'return', 'purchase', 'expired', 'theft', 'gift', 'other']),
    sale_id: z.string().uuid().nullable().default(null),
    return_id: z.string().uuid().nullable().default(null),
    purchase_id: z.string().uuid().nullable().default(null),
    unit_cost: kobo.nullable().default(null),
    note: text(500).default(''),
  }),
  customers: z.object({
    ...base,
    name: text(),
    phone: text(20).default(''),
    note: text(500).default(''),
    address: text(300).default(''),
    email: text(254).default(''),
  }),
  sales: z.object({
    ...base,
    receipt_no: text(40),
    customer_id: z.string().uuid().nullable().default(null),
    total: kobo,
    paid: kobo,
    payment_method: z.enum(['cash', 'transfer', 'pos', 'ussd', 'credit', 'split']),
    account_id: accountId,
    note: text(500).default(''),
    discount: kobo.default(0),
    channel: z.enum(['shop', 'whatsapp', 'instagram', 'phone', 'market', 'other']).default('shop'),
    parts: z.array(z.object({ method: z.enum(['cash', 'transfer', 'pos', 'ussd']), account_id: accountId, amount: kobo.min(1) })).min(2).max(4).nullable().default(null),
    cancelled_at: ms.nullable().default(null),
    invoice_id: z.string().uuid().nullable().default(null),
  }),
  sale_items: z.object({
    ...base,
    sale_id: z.string().uuid(),
    item_id: z.string().uuid().nullable().default(null),
    name: text(),
    qty: z.number().positive().finite(),
    unit_price: kobo,
    unit_cost: kobo.default(0),
  }),
  payments: z.object({
    ...base,
    customer_id: z.string().uuid(),
    sale_id: z.string().uuid().nullable().default(null),
    amount: kobo,
    method,
    account_id: accountId,
    note: text(500).default(''),
  }),
  expenses: z.object({
    ...base,
    category: text(60),
    amount: kobo,
    method,
    account_id: accountId,
    note: text(500).default(''),
    spent_on: ms,
    /** A small photo of the receipt, as a JPEG, PNG or WebP data URL. */
    photo: z
      .string()
      .max(MAX_PHOTO, 'The receipt photo is too big.')
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The receipt photo must be a picture')
      .nullable()
      .optional(),
  }),
  sale_returns: z.object({
    ...base,
    sale_id: z.string().uuid(),
    refund: kobo,
    method: z.enum(['cash', 'transfer', 'pos', 'credit']),
    account_id: accountId,
    note: text(500).default(''),
    returned_on: ms,
  }),
  suppliers: z.object({
    ...base,
    name: text(),
    phone: text(20).default(''),
    note: text(500).default(''),
    opening_balance: kobo.default(0),
  }),
  purchases: z
    .object({
      ...base,
      supplier_id: z.string().uuid().nullable().default(null),
      total: kobo,
      paid: kobo,
      method,
      account_id: accountId,
      ref: text(60).default(''),
      note: text(500).default(''),
      bought_on: ms,
    })
    .refine((p) => p.paid <= p.total, { message: 'Paid cannot be more than the total' }),
  supplier_payments: z.object({
    ...base,
    supplier_id: z.string().uuid(),
    amount: kobo.min(1),
    method,
    account_id: accountId,
    note: text(500).default(''),
    paid_on: ms,
  }),
  money_accounts: z.object({
    ...base,
    name: text(60),
    kind: z.enum(['cash', 'bank', 'pos', 'mobile']),
    opening_balance: z.number().int().min(-1e15).max(1e15).default(0),
    archived: z.boolean().default(false),
  }),
  invoices: z.object({
    ...base,
    kind: z.enum(['invoice', 'quote']),
    number: text(40),
    customer_id: z.string().uuid(),
    issued_on: ms,
    due_on: ms.nullable().default(null),
    discount: kobo.default(0),
    total: kobo,
    note: text(1000).default(''),
    terms: text(2000).default(''),
    status: z.enum(['draft', 'sent', 'accepted', 'cancelled']),
    sent_at: ms.nullable().default(null),
    sale_id: z.string().uuid().nullable().default(null),
    quote_id: z.string().uuid().nullable().default(null),
    remind_on: ms.nullable().default(null),
    reminded_at: ms.nullable().default(null),
  }),
  invoice_items: z.object({
    ...base,
    invoice_id: z.string().uuid(),
    item_id: z.string().uuid().nullable().default(null),
    name: text(),
    qty: z.number().positive().max(1e9).finite(),
    unit_price: kobo,
  }),
  money_moves: z
    .object({
      ...base,
      kind: z.enum(['transfer', 'owner_in', 'owner_out', 'other_income']),
      account_id: z.string().uuid(),
      to_account_id: accountId,
      amount: kobo.min(1),
      category: text(60).default(''),
      note: text(500).default(''),
      happened_on: ms,
    })
    .refine((m) => m.kind !== 'transfer' || (m.to_account_id && m.to_account_id !== m.account_id), {
      message: 'A move needs two different accounts',
    }),
} as const;

export type SyncTable = keyof typeof syncTables;

/** The columns of a table, also for tables with an extra rule (refine) on top. */
export function shapeOf(table: SyncTable): Record<string, unknown> {
  const schema = syncTables[table] as unknown as { shape?: Record<string, unknown>; def?: { schema?: { shape: Record<string, unknown> } } };
  return schema.shape ?? schema.def?.schema?.shape ?? {};
}
export const syncTableNames = Object.keys(syncTables) as SyncTable[];

/** Columns returned to the phone on pull. NUMERIC columns are cast so JSON gives numbers, not strings. */
const COST_COLUMNS = new Set(['cost_price', 'unit_cost', 'opening_balance']);
/** Tables where the server records who wrote the row (created_by). */
export const STAMPED_TABLES = new Set<SyncTable>(['sales', 'payments', 'expenses', 'stock_moves', 'money_moves', 'sale_returns', 'purchases', 'supplier_payments', 'invoices']);

export function selectColumns(table: SyncTable, opts: { hideCost?: boolean } = {}): string {
  const cols = Object.keys(shapeOf(table)).map((c) => {
    if (c === 'qty_change' || c === 'qty' || c === 'pack_size' || c === 'wholesale_min') return `${c}::float8 AS ${c}`;
    if (opts.hideCost && COST_COLUMNS.has(c)) return `0 AS ${c}`;
    return c;
  });
  if (STAMPED_TABLES.has(table)) cols.push('created_by');
  // Columns only the server writes: sent down to phones, never taken from them.
  if (table === 'invoices') cols.push('viewed_at');
  return [...cols, 'server_seq'].join(', ');
}
