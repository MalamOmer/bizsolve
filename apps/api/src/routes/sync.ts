import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { selectColumns, syncTableNames, syncTables, type SyncTable } from '../sync-tables.js';

const MAX_PUSH = 200;
const PULL_LIMIT = 500;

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
        const row: Record<string, unknown> = { ...parsed.data, business_id: businessId };
        const cols = Object.keys(row);
        const values = cols.map((c) => row[c]);
        const placeholders = cols.map((_, i) => `$${i + 1}`);
        const updates = cols.filter((c) => c !== 'id' && c !== 'business_id').map((c) => `${c} = EXCLUDED.${c}`);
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

    const parts = syncTableNames.map(
      (t) =>
        `SELECT '${t}' AS tbl, server_seq, row_to_json(x) AS data
         FROM (SELECT ${selectColumns(t)} FROM ${t} WHERE business_id = $1 AND server_seq > $2) x`,
    );
    const sql = `${parts.join(' UNION ALL ')} ORDER BY server_seq LIMIT ${PULL_LIMIT}`;
    const { rows } = await withTenant(db, businessId, (tx) =>
      tx.query<{ tbl: SyncTable; server_seq: string | number; data: any }>(sql, [businessId, since]),
    );

    const changes: Record<string, unknown[]> = {};
    let cursor = since;
    for (const r of rows) {
      const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      (changes[r.tbl] ??= []).push(data);
      cursor = Math.max(cursor, Number(r.server_seq));
    }
    return { changes, cursor, hasMore: rows.length === PULL_LIMIT };
  });
}
