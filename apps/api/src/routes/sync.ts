import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { selectColumns, STAMPED_TABLES, syncTableNames, syncTables, type SyncTable } from '../sync-tables.js';
import { canWrite, hidesCost, readableTables } from '../roles.js';
import { hasFeature, nextPlanWith, planFor, planOf, upgradeNote, type Feature } from '../plans.js';

/** Tables that need a plan feature to write. */
const TABLE_FEATURE: Partial<Record<SyncTable, Feature>> = {
  money_accounts: 'money', money_moves: 'money',
  suppliers: 'suppliers', purchases: 'suppliers', supplier_payments: 'suppliers',
  invoices: 'invoices', invoice_items: 'invoices',
};
/** Words for the upgrade note when a plan stops a feature. */
const FEATURE_WORDS: Partial<Record<Feature, string>> = { money: 'money accounts and the cash book', suppliers: 'suppliers and purchases', invoices: 'invoices and quotes' };

const MAX_PUSH = 200;
const PULL_LIMIT = 500;
const PULL_BYTES = 2_500_000;

const pushBody = z.object({
  changes: z
    .array(z.object({ table: z.enum(syncTableNames as [SyncTable, ...SyncTable[]]), row: z.record(z.string(), z.unknown()) }))
    .max(MAX_PUSH),
});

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
        if (!canWrite(role, change.table, parsed.data)) {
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
        if (STAMPED_TABLES.has(change.table)) row.created_by = uid;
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
          .filter((c) => c !== 'id' && c !== 'business_id' && c !== 'created_by')
          .map((c) => `${c} = EXCLUDED.${c}`);
        const sql = `
          INSERT INTO ${change.table} (${cols.join(', ')}, server_seq)
          VALUES (${placeholders.join(', ')}, nextval('sync_seq'))
          ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}, server_seq = nextval('sync_seq')
          WHERE ${change.table}.business_id = EXCLUDED.business_id
            AND ${change.table}.updated_at <= EXCLUDED.updated_at
          RETURNING id`;
        // A savepoint per record, so one refused record does not undo the rest of the batch.
        await tx.query('SAVEPOINT rec');
        try {
          const res = await tx.query(sql, values);
          await tx.query('RELEASE SAVEPOINT rec');
          if (res.rows.length) applied++;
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
