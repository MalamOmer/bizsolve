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

const id = z.string().uuid();
const optId = z.string().uuid().nullable().default(null);
const pct = z.number().min(0).max(100).finite();
const qty = z.number().min(0).max(1e9).finite();
const photoUrl = (max: number) =>
  z
    .string()
    .max(max, 'The photo is too big.')
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The photo must be a picture')
    .nullable()
    .default(null);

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
    parent_id: optId,
    variant: text(60).default(''),
    supplier_id: optId,
    track_expiry: z.boolean().default(false),
    promo_price: kobo.default(0),
    promo_until: ms.nullable().default(null),
  }),
  stock_moves: z.object({
    ...base,
    item_id: z.string().uuid(),
    qty_change: z.number().finite(),
    reason: z.enum(['restock', 'sale', 'adjust', 'damage', 'return', 'purchase', 'expired', 'theft', 'gift', 'other', 'count', 'transfer', 'supplier_return']),
    sale_id: z.string().uuid().nullable().default(null),
    return_id: z.string().uuid().nullable().default(null),
    purchase_id: z.string().uuid().nullable().default(null),
    unit_cost: kobo.nullable().default(null),
    note: text(500).default(''),
    branch_id: optId,
    count_id: optId,
    transfer_id: optId,
    approval: z.string().max(1000).nullable().optional(),
  }),
  customers: z.object({
    ...base,
    name: text(),
    phone: text(20).default(''),
    note: text(500).default(''),
    address: text(300).default(''),
    email: text(254).default(''),
    credit_limit: kobo.default(0),
    group_id: optId,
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
    branch_id: optId,
    shift_id: optId,
    vat: kobo.default(0),
    code_id: optId,
    /** A manager's signed yes for a cashier's discount or cancel. Checked by the server and never stored. */
    approval: z.string().max(1000).nullable().optional(),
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
    branch_id: optId,
  }),
  sale_returns: z.object({
    ...base,
    sale_id: z.string().uuid(),
    refund: kobo,
    method: z.enum(['cash', 'transfer', 'pos', 'credit']),
    account_id: accountId,
    note: text(500).default(''),
    returned_on: ms,
    approval: z.string().max(1000).nullable().optional(),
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
      vat: kobo.default(0),
      order_id: optId,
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
    kind: z.enum(['invoice', 'quote', 'order']),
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
    repeat: z.enum(['none', 'weekly', 'monthly']).default('none'),
    next_on: ms.nullable().default(null),
    repeat_of: optId,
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
  shifts: z.object({
    ...base,
    account_id: optId,
    branch_id: optId,
    opened_at: ms,
    closed_at: ms.nullable().default(null),
    opening_cash: kobo.default(0),
    counted_cash: kobo.nullable().default(null),
    expected_cash: z.number().int().min(-1e15).max(1e15).nullable().default(null),
    note: text(500).default(''),
  }),
  drawer_moves: z.object({
    ...base,
    shift_id: optId,
    account_id: optId,
    kind: z.enum(['in', 'out']),
    amount: kobo.min(1),
    reason: text(200).default(''),
    happened_on: ms,
  }),
  stock_counts: z.object({
    ...base,
    branch_id: optId,
    counted_on: ms,
    lines: z.array(z.object({ item_id: id, expected: z.number().finite(), counted: qty })).max(5000),
    note: text(500).default(''),
  }),
  batches: z.object({
    ...base,
    item_id: id,
    batch_no: text(60).default(''),
    qty: qty.default(0),
    expires_on: ms.nullable().default(null),
    cleared: z.boolean().default(false),
    note: text(500).default(''),
  }),
  credit_notes: z.object({
    ...base,
    number: text(40),
    customer_id: id,
    invoice_id: optId,
    sale_id: optId,
    amount: kobo.min(1),
    reason: text(500).default(''),
    issued_on: ms,
  }),
  payment_proofs: z.object({
    ...base,
    invoice_id: id,
    amount: kobo.default(0),
    payer: text(100).default(''),
    note: text(500).default(''),
    photo: photoUrl(MAX_PHOTO),
    status: z.enum(['new', 'confirmed', 'rejected']).default('new'),
    payment_id: optId,
  }),
  purchase_orders: z.object({
    ...base,
    number: text(40),
    supplier_id: optId,
    ordered_on: ms,
    expected_on: ms.nullable().default(null),
    lines: z.array(z.object({ item_id: optId, name: text(), qty: qty.min(0.0001), unit_cost: kobo, received: qty.default(0) })).max(500),
    status: z.enum(['open', 'part', 'received', 'cancelled']).default('open'),
    note: text(500).default(''),
  }),
  purchase_returns: z.object({
    ...base,
    supplier_id: id,
    purchase_id: optId,
    amount: kobo.min(1),
    note: text(500).default(''),
    returned_on: ms,
  }),
  customer_groups: z.object({
    ...base,
    name: text(60),
    discount_pct: pct.default(0),
  }),
  staff_members: z.object({
    ...base,
    name: text(100),
    phone: text(20).default(''),
    job: text(60).default(''),
    user_id: optId,
    pay: kobo.default(0),
    pay_period: z.enum(['month', 'week', 'day']).default('month'),
    commission_pct: pct.default(0),
    started_on: ms.nullable().default(null),
    active: z.boolean().default(true),
    note: text(500).default(''),
  }),
  attendance: z.object({
    ...base,
    staff_id: id,
    day: ms,
    status: z.enum(['present', 'late', 'absent', 'leave']),
    note: text(200).default(''),
  }),
  payslips: z.object({
    ...base,
    staff_id: id,
    period: z.string().regex(/^\d{4}-\d{2}$/),
    gross: kobo.default(0),
    commission: kobo.default(0),
    advance: kobo.default(0),
    net: kobo,
    method,
    account_id: accountId,
    paid_on: ms,
    note: text(500).default(''),
  }),
  salary_advances: z.object({
    ...base,
    staff_id: id,
    amount: kobo.min(1),
    method,
    account_id: accountId,
    given_on: ms,
    note: text(500).default(''),
  }),
  documents: z.object({
    ...base,
    name: text(100),
    kind: z.enum(['cac', 'tin', 'permit', 'lease', 'insurance', 'contract', 'other']).default('other'),
    expires_on: ms.nullable().default(null),
    photo: photoUrl(MAX_PHOTO),
    note: text(500).default(''),
  }),
  loans: z.object({
    ...base,
    lender: text(100),
    amount: kobo.min(1),
    account_id: accountId,
    received_on: ms,
    due_on: ms.nullable().default(null),
    terms: text(500).default(''),
  }),
  loan_repayments: z
    .object({
      ...base,
      loan_id: id,
      principal: kobo.default(0),
      interest: kobo.default(0),
      account_id: accountId,
      paid_on: ms,
      note: text(500).default(''),
    })
    .refine((r) => r.principal + r.interest > 0, { message: 'Enter an amount' }),
  branches: z.object({
    ...base,
    name: text(60),
    address: text(300).default(''),
    phone: text(20).default(''),
    archived: z.boolean().default(false),
  }),
  stock_transfers: z
    .object({
      ...base,
      from_branch: optId,
      to_branch: optId,
      lines: z.array(z.object({ item_id: id, name: text(), qty: qty.min(0.0001) })).min(1).max(500),
      sent_on: ms,
      note: text(500).default(''),
    })
    .refine((t) => t.from_branch !== t.to_branch, { message: 'Pick two different branches' }),
  online_orders: z.object({
    ...base,
    number: text(40),
    name: text(100),
    phone: text(20),
    address: text(300).default(''),
    note: text(500).default(''),
    lines: z.array(z.object({ item_id: optId, name: text(), qty: qty.min(0.0001), unit_price: kobo })).max(100),
    subtotal: kobo.default(0),
    discount: kobo.default(0),
    total: kobo.default(0),
    code: text(40).default(''),
    status: z.enum(['new', 'accepted', 'done', 'cancelled']).default('new'),
    sale_id: optId,
  }),
  discount_codes: z.object({
    ...base,
    code: z.string().trim().min(2).max(30).regex(/^[A-Za-z0-9_-]+$/, 'Use letters and numbers only'),
    kind: z.enum(['percent', 'amount']).default('percent'),
    value: kobo.min(1),
    min_total: kobo.default(0),
    ends_on: ms.nullable().default(null),
    active: z.boolean().default(true),
    online: z.boolean().default(true),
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
export const STAMPED_TABLES = new Set<SyncTable>([
  'sales', 'payments', 'expenses', 'stock_moves', 'money_moves', 'sale_returns', 'purchases', 'supplier_payments', 'invoices',
  'shifts', 'drawer_moves', 'stock_counts', 'batches', 'credit_notes', 'payment_proofs', 'purchase_orders', 'purchase_returns',
  'customer_groups', 'staff_members', 'attendance', 'payslips', 'salary_advances', 'documents', 'loans', 'loan_repayments',
  'branches', 'stock_transfers', 'online_orders', 'discount_codes',
]);
/** Fields the phone sends for the server to check, which are not columns. */
export const NOT_COLUMNS = new Set(['approval']);
/** NUMERIC columns, cast so JSON gives numbers and not strings. */
const NUMERIC = new Set(['qty_change', 'qty', 'pack_size', 'wholesale_min', 'discount_pct', 'commission_pct']);

export function selectColumns(table: SyncTable, opts: { hideCost?: boolean } = {}): string {
  const cols = Object.keys(shapeOf(table)).filter((c) => !NOT_COLUMNS.has(c)).map((c) => {
    if (NUMERIC.has(c)) return `${c}::float8 AS ${c}`;
    if (opts.hideCost && COST_COLUMNS.has(c)) return `0 AS ${c}`;
    return c;
  });
  if (STAMPED_TABLES.has(table)) cols.push('created_by');
  // Columns only the server writes: sent down to phones, never taken from them.
  if (table === 'invoices') cols.push('viewed_at');
  if (table === 'sales' || table === 'sale_returns') cols.push('approved_by');
  return [...cols, 'server_seq'].join(', ');
}
