import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { NOT_COLUMNS, selectColumns, STAMPED_TABLES, syncTableNames, syncTables, type SyncTable } from '../sync-tables.js';
import { canWrite, hidesCost, needsApproval, readableTables } from '../roles.js';
import { checkApproval } from './approve.js';
import { hasFeature, nextPlanWith, planFor, planOf, upgradeNote, type Feature } from '../plans.js';

/** Tables that need a plan feature to write. */
const TABLE_FEATURE: Partial<Record<SyncTable, Feature>> = {
  money_accounts: 'money', money_moves: 'money',
  suppliers: 'suppliers', purchases: 'suppliers', supplier_payments: 'suppliers',
  invoices: 'invoices', invoice_items: 'invoices', credit_notes: 'invoices', payment_proofs: 'invoices',
  purchase_orders: 'suppliers', purchase_returns: 'suppliers',
  shifts: 'money', drawer_moves: 'money',
  batches: 'advanced_stock',
  customer_groups: 'customer_statements',
  staff_members: 'payroll', attendance: 'payroll', payslips: 'payroll', salary_advances: 'payroll',
  documents: 'documents',
  loans: 'full_reports', loan_repayments: 'full_reports',
  branches: 'branches', stock_transfers: 'branches',
  online_orders: 'online_shop', discount_codes: 'online_shop',
};
/** Rows too small or too many to be worth a line in the activity log. */
const QUIET = new Set<SyncTable>(['sale_items', 'invoice_items', 'attendance']);
const TABLE_WORDS: Partial<Record<SyncTable, string>> = {
  items: 'product', stock_moves: 'stock change', customers: 'customer', sales: 'sale', payments: 'payment', expenses: 'expense',
  sale_returns: 'return', suppliers: 'supplier', purchases: 'purchase', supplier_payments: 'supplier payment', money_accounts: 'money account',
  invoices: 'invoice', money_moves: 'money move', shifts: 'shift', drawer_moves: 'cash drawer move', stock_counts: 'stock count',
  batches: 'batch', credit_notes: 'credit note', payment_proofs: 'proof of payment', purchase_orders: 'purchase order',
  purchase_returns: 'goods sent back', customer_groups: 'customer group', staff_members: 'staff record', payslips: 'payslip',
  salary_advances: 'salary advance', documents: 'document', loans: 'loan', loan_repayments: 'loan repayment', branches: 'branch',
  stock_transfers: 'stock transfer', online_orders: 'online order', discount_codes: 'discount code',
};

/** One line for the activity log, such as "sale R-0012 ₦4,500". */
export function describe(table: SyncTable, row: Record<string, unknown>): string {
  const name = row.receipt_no ?? row.number ?? row.name ?? row.lender ?? row.code ?? row.category ?? row.reason ?? '';
  const amount = row.total ?? row.amount ?? row.net ?? row.refund ?? null;
  const money = typeof amount === 'number' ? ` ₦${(amount / 100).toLocaleString('en-NG')}` : '';
  return `${TABLE_WORDS[table] ?? table}${name ? ' ' + String(name).slice(0, 60) : ''}${money}`;
}
/** Words for the upgrade note when a plan stops a feature. */
const FEATURE_WORDS: Partial<Record<Feature, string>> = {
  money: 'money accounts, the cash book and shifts', suppliers: 'suppliers, purchase orders and purchases', invoices: 'invoices, quotes and credit notes',
  advanced_stock: 'batches and expiry dates', customer_statements: 'customer groups', payroll: 'staff pay and attendance', documents: 'the document vault',
  full_reports: 'loans', branches: 'branches and transfers', online_shop: 'online orders and discount codes',
};

const MAX_PUSH = 200;
const PULL_LIMIT = 500;
const PULL_BYTES = 2_500_000;

const pushBody = z.object({
  changes: z
    .array(z.object({ table: z.enum(syncTableNames as [SyncTable, ...SyncTable[]]), row: z.record(z.string(), z.unknown()) }))
    .max(MAX_PUSH),
});

/** Whether a sale's discount is no more than its discount code gives. */
async function codeAllows(tx: { query: Db['query'] }, sale: { code_id?: string | null; discount?: number; total?: number; cancelled_at?: number | null }): Promise<boolean> {
  if (!sale.code_id || sale.cancelled_at != null) return false;
  const { rows } = await tx.query<{ kind: string; value: string | number; min_total: string | number; ends_on: string | number | null; active: boolean; deleted: boolean }>(
    'SELECT kind, value, min_total, ends_on, active, deleted FROM discount_codes WHERE id = $1',
    [sale.code_id],
  );
  const c = rows[0];
  if (!c || !c.active || c.deleted) return false;
  if (c.ends_on != null && Number(c.ends_on) < Date.now()) return false;
  const before = Number(sale.total ?? 0) + Number(sale.discount ?? 0);
  if (before < Number(c.min_total)) return false;
  const allowed = c.kind === 'percent' ? Math.round((before * Number(c.value)) / 100) : Number(c.value);
  return Number(sale.discount ?? 0) <= allowed;
}

export async function syncRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;

  /**
   * Receives changed records from a phone. Each record is upserted by id.
   * The newer updated_at wins, and a record that belongs to another business is never touched.
   */
  app.post('/sync/push', { onRequest: [app.authenticate] }, async (req) => {
    const businessId = req.user.bid;
    const { role, uid } = req.user;
    const { changes } = pushBody.parse(req.body);
    const rejected: { id: unknown; table: string; error: string }[] = [];
    let applied = 0;

    await withTenant(db, businessId, async (tx) => {
      for (const change of changes) {
        const parsed = syncTables[change.table].safeParse(change.row);
        if (!parsed.success) {
          rejected.push({ id: change.row.id, table: change.table, error: parsed.error.issues[0]?.message ?? 'invalid' });
          continue;
        }
        let approvedBy: string | null = null;
        if (needsApproval(role, change.table, parsed.data)) {
          approvedBy = checkApproval(app, (parsed.data as { approval?: string | null }).approval, businessId);
        }
        // A cashier may give the discount a live discount code allows without a manager.
        let codeOk = false;
        if (approvedBy === null && change.table === 'sales' && needsApproval(role, change.table, parsed.data)) {
          codeOk = await codeAllows(tx, parsed.data as { code_id?: string | null; discount?: number; total?: number; cancelled_at?: number | null });
        }
        if (!canWrite(role, change.table, parsed.data, approvedBy !== null || codeOk)) {
          rejected.push({ id: change.row.id, table: change.table, error: 'Your role cannot make this change.' });
          continue;
        }
        const needs = TABLE_FEATURE[change.table];
        if (needs && !hasFeature(req.user.plan, needs)) {
          rejected.push({ id: change.row.id, table: change.table, error: upgradeNote(FEATURE_WORDS[needs] ?? 'this', planFor(needs)) });
          continue;
        }
        if (change.table === 'stock_moves' && (parsed.data as { reason?: string }).reason === 'purchase' && !hasFeature(req.user.plan, 'suppliers')) {
          rejected.push({ id: change.row.id, table: change.table, error: upgradeNote('suppliers and purchases', planFor('suppliers')) });
          continue;
        }
        if (change.table === 'items' && !parsed.data.deleted) {
          const limit = planOf(req.user.plan).products;
          if (Number.isFinite(limit)) {
            const exists = await tx.query('SELECT 1 FROM items WHERE id = $1', [parsed.data.id]);
            if (!exists.rows.length) {
              const count = await tx.query<{ n: string | number }>('SELECT count(*) AS n FROM items WHERE NOT deleted');
              if (Number(count.rows[0]?.n ?? 0) >= limit) {
                const next = nextPlanWith(req.user.plan, (p) => p.products > limit);
                rejected.push({ id: change.row.id, table: change.table, error: `Your plan holds ${limit} products. ${next ? upgradeNote('more products', next) : ''}`.trim() });
                continue;
              }
            }
          }
        }
        const row: Record<string, unknown> = { ...parsed.data, business_id: businessId };
        for (const c of NOT_COLUMNS) delete row[c];
        if (STAMPED_TABLES.has(change.table)) row.created_by = uid;
        if (approvedBy) row.approved_by = approvedBy;
        if (change.table === 'sale_items' && hidesCost(role) && row.item_id) {
          // A cashier's phone never holds buying prices, so the server fills in the cost for profit reports.
          const cost = await tx.query<{ cost_price: string | number }>('SELECT cost_price FROM items WHERE id = $1', [row.item_id]);
          row.unit_cost = Number(cost.rows[0]?.cost_price ?? 0);
        }
        const cols = Object.keys(row);
        // Lists and objects (such as the parts of a split payment) are stored as JSON.
        const values = cols.map((c) => (row[c] !== null && typeof row[c] === 'object' ? JSON.stringify(row[c]) : row[c]));
        const placeholders = cols.map((_, i) => `$${i + 1}`);
        // created_by keeps the person who first recorded the row.
        const updates = cols
          .filter((c) => c !== 'id' && c !== 'business_id' && c !== 'created_by' && c !== 'approved_by')
          .map((c) => `${c} = EXCLUDED.${c}`);
        const sql = `
          INSERT INTO ${change.table} (${cols.join(', ')}, server_seq)
          VALUES (${placeholders.join(', ')}, nextval('sync_seq'))
          ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}, server_seq = nextval('sync_seq')
          WHERE ${change.table}.business_id = EXCLUDED.business_id
            AND ${change.table}.updated_at <= EXCLUDED.updated_at
          RETURNING id, (xmax = 0) AS inserted`;
        // A savepoint per record, so one refused record does not undo the rest of the batch.
        await tx.query('SAVEPOINT rec');
        try {
          const res = await tx.query<{ inserted: boolean }>(sql, values);
          await tx.query('RELEASE SAVEPOINT rec');
          if (res.rows.length) {
            applied++;
            const quiet = QUIET.has(change.table) || (change.table === 'stock_moves' && row.reason === 'sale');
            if (!quiet) {
              const action = row.deleted ? 'deleted' : row.cancelled_at != null ? 'cancelled' : res.rows[0]!.inserted ? 'added' : 'changed';
              await tx.query(
                'INSERT INTO activity_log (business_id, user_id, at, table_name, row_id, action, summary) VALUES ($1, $2, $3, $4, $5, $6, $7)',
                [businessId, uid, Date.now(), change.table, String(row.id), action, describe(change.table, row) + (approvedBy ? ' (approved by a manager)' : '')],
              );
            }
          }
        } catch {
          await tx.query('ROLLBACK TO SAVEPOINT rec');
          rejected.push({ id: row.id, table: change.table, error: 'not allowed' });
        }
      }
    });

    return { applied, rejected };
  });

  /** Returns records changed since the cursor, oldest first, across all synced tables. */
  app.get('/sync/pull', { onRequest: [app.authenticate] }, async (req) => {
    const businessId = req.user.bid;
    const since = z.coerce.number().int().min(0).default(0).parse((req.query as any)?.since);

    const role = req.user.role;
    const parts = readableTables(role).map(
      (t) =>
        `SELECT '${t}' AS tbl, server_seq, row_to_json(x) AS data
         FROM (SELECT ${selectColumns(t, { hideCost: hidesCost(role) })} FROM ${t} WHERE business_id = $1 AND server_seq > $2) x`,
    );
    const sql = `${parts.join(' UNION ALL ')} ORDER BY server_seq LIMIT ${PULL_LIMIT}`;
    const { rows } = await withTenant(db, businessId, (tx) =>
      tx.query<{ tbl: SyncTable; server_seq: string | number; data: any }>(sql, [businessId, since]),
    );

    const changes: Record<string, unknown[]> = {};
    let cursor = since;
    let size = 0;
    let cut = false;
    for (const r of rows) {
      const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      // Keep each answer small enough for slow networks and the host's response limit; receipt photos are large.
      const rowSize = JSON.stringify(data).length;
      if (size > 0 && size + rowSize > PULL_BYTES) { cut = true; break; }
      size += rowSize;
      (changes[r.tbl] ??= []).push(data);
      cursor = Math.max(cursor, Number(r.server_seq));
    }
    return { changes, cursor, hasMore: cut || rows.length === PULL_LIMIT };
  });
}
