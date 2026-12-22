import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { PLAN_IDS, PLANS } from '../plans.js';

const planBody = z.object({
  plan: z.enum(PLAN_IDS),
  // When the paid plan runs out, in milliseconds since 1970. Empty means it does not run out.
  until: z.number().int().min(0).nullable().default(null),
});
const pauseBody = z.object({ paused: z.boolean(), reason: z.string().trim().max(300).default('') });
const listQuery = z.object({
  q: z.string().trim().max(100).default(''),
  plan: z.enum([...PLAN_IDS, 'all', 'paused']).default('all'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

function sameKey(given: unknown, key: string): boolean {
  if (typeof given !== 'string' || !key) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

const DAY = 86_400_000;
/** The plan a business is on now: a paid plan whose end date has passed counts as free. */
const CURRENT_PLAN = "CASE WHEN b.plan_until IS NOT NULL AND b.plan_until < $1 THEN 'free' ELSE b.plan END";

/**
 * The Kirgasolve admin console: every business, its plan and use, and the controls the team needs.
 * Off unless BIZSOLVE_ADMIN_KEY is set; every call must carry that key in the x-admin-key header.
 * Reads run as the read-only bizsolve_admin role, whose own policy lets it see every business. Plan and pause change only the businesses table.
 * Paying for a plan inside the app comes with subscription billing; until then the team sets plans here.
 */
export async function adminRoutes(app: FastifyInstance, opts: { db: Db; adminKey: string }) {
  /** Reads across businesses as bizsolve_admin, which may only read (migrations/013). */
  const read = <T,>(fn: (tx: Db) => Promise<T>) =>
    opts.db.transaction(async (tx) => {
      await tx.query('SET LOCAL ROLE bizsolve_admin');
      return fn(tx);
    });
  const db = opts.db;
  const guard = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!sameKey(req.headers['x-admin-key'], opts.adminKey)) return reply.code(404).send({ error: 'Not found' });
  };

  app.get('/admin/overview', { onRequest: guard }, async () => read(async (db) => {
    const now = Date.now();
    const one = async (sql: string, values: unknown[] = []) =>
      Number((await db.query<{ n: string | number }>(sql, values)).rows[0]?.n ?? 0);
    const byPlan = await db.query<{ plan: string; n: string | number }>(
      `SELECT ${CURRENT_PLAN} AS plan, count(*) AS n FROM businesses b WHERE b.suspended_at IS NULL GROUP BY 1`,
      [now],
    );
    const plans: Record<string, number> = Object.fromEntries(PLAN_IDS.map((p) => [p, 0]));
    for (const r of byPlan.rows) plans[r.plan] = (plans[r.plan] ?? 0) + Number(r.n);
    return {
      businesses: await one('SELECT count(*) AS n FROM businesses'),
      paused: await one('SELECT count(*) AS n FROM businesses WHERE suspended_at IS NOT NULL'),
      logins: await one('SELECT count(*) AS n FROM users WHERE active'),
      newThisWeek: await one('SELECT count(*) AS n FROM businesses WHERE created_at > $1', [now - 7 * DAY]),
      newThisMonth: await one('SELECT count(*) AS n FROM businesses WHERE created_at > $1', [now - 30 * DAY]),
      activeThisWeek: await one('SELECT count(DISTINCT business_id) AS n FROM sales WHERE created_at > $1 AND NOT deleted', [now - 7 * DAY]),
      salesThisWeek: await one('SELECT count(*) AS n FROM sales WHERE created_at > $1 AND NOT deleted', [now - 7 * DAY]),
      plans,
      /** What the businesses on paid plans bring in each month at list prices, in kobo. */
      monthlyValue: PLANS.reduce((a, p) => a + p.price * (plans[p.id] ?? 0), 0),
    };
  }));

  app.get('/admin/businesses', { onRequest: guard }, async (req) => {
    const q = listQuery.parse(req.query ?? {});
    const values: unknown[] = [Date.now()];
    const where: string[] = [];
    if (q.q) {
      values.push(`%${q.q.toLowerCase()}%`);
      const p = `$${values.length}`;
      where.push(
        `(lower(b.name) LIKE ${p} OR b.phone LIKE ${p} OR EXISTS (SELECT 1 FROM users u2 WHERE u2.business_id = b.id AND (lower(u2.name) LIKE ${p} OR u2.phone LIKE ${p} OR lower(coalesce(u2.email, '')) LIKE ${p})))`,
      );
    }
    if (q.plan === 'paused') where.push('b.suspended_at IS NOT NULL');
    else if (q.plan !== 'all') {
      values.push(q.plan);
      where.push(`${CURRENT_PLAN} = $${values.length}`);
    }
    values.push(q.limit, q.offset);
    const { rows } = await read((db) => db.query<Record<string, unknown>>(
      `SELECT b.id, b.name, b.business_type, b.phone, b.plan AS paid_plan, ${CURRENT_PLAN} AS plan, b.plan_until, b.created_at,
              b.suspended_at, b.suspend_reason, o.name AS owner_name, o.email AS owner_email,
              (SELECT count(*) FROM users u WHERE u.business_id = b.id AND u.active) AS logins,
              (SELECT count(*) FROM items i WHERE i.business_id = b.id AND NOT i.deleted) AS items,
              (SELECT count(*) FROM sales s WHERE s.business_id = b.id AND NOT s.deleted) AS sales,
              (SELECT max(s.created_at) FROM sales s WHERE s.business_id = b.id AND NOT s.deleted) AS last_sale_at
       FROM businesses b LEFT JOIN users o ON o.business_id = b.id AND o.role = 'owner'
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY b.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    ));
    const num = (v: unknown) => (v == null ? null : Number(v));
    return {
      businesses: rows.map((r) => ({
        ...r,
        plan_until: num(r.plan_until),
        created_at: num(r.created_at),
        suspended_at: num(r.suspended_at),
        last_sale_at: num(r.last_sale_at),
        logins: Number(r.logins),
        items: Number(r.items),
        sales: Number(r.sales),
      })),
    };
  });

  app.put('/admin/businesses/:id/plan', { onRequest: guard }, async (req, reply) => {
    const id = z.string().uuid().parse((req.params as { id: string }).id);
    const { plan, until } = planBody.parse(req.body);
    const res = await db.query('UPDATE businesses SET plan = $1, plan_until = $2 WHERE id = $3 RETURNING id, name, plan, plan_until', [plan, until, id]);
    if (!res.rows.length) return reply.code(404).send({ error: 'Business not found.' });
    return { business: res.rows[0] };
  });

  app.put('/admin/businesses/:id/pause', { onRequest: guard }, async (req, reply) => {
    const id = z.string().uuid().parse((req.params as { id: string }).id);
    const { paused, reason } = pauseBody.parse(req.body);
    const res = await db.query(
      'UPDATE businesses SET suspended_at = $1, suspend_reason = $2 WHERE id = $3 RETURNING id, name, suspended_at, suspend_reason',
      [paused ? Date.now() : null, paused ? reason : null, id],
    );
    if (!res.rows.length) return reply.code(404).send({ error: 'Business not found.' });
    return { business: res.rows[0] };
  });

  /**
   * What support sees when the owner has turned on support access: counts and the latest records, read only.
   * Refused once the owner's time runs out. Every look is written in the business's activity log.
   */
  app.get('/admin/businesses/:id/support', { onRequest: guard }, async (req, reply) => {
    const id = z.string().uuid().parse((req.params as { id: string }).id);
    const b = (await db.query<any>('SELECT id, name, support_until FROM businesses WHERE id = $1', [id])).rows[0];
    if (!b) return reply.code(404).send({ error: 'Business not found.' });
    if (!b.support_until || Number(b.support_until) < Date.now()) return reply.code(403).send({ error: 'The owner has not turned on support access.' });
    return withTenant(db, id, async (tx) => {
      await tx.query(
        "INSERT INTO activity_log (business_id, user_id, at, table_name, row_id, action, summary) VALUES ($1, NULL, $2, 'support', '', 'viewed', 'Kirgasolve support looked at the records')",
        [id, Date.now()],
      );
      const q = async (sql: string) => (await tx.query<any>(sql, [id])).rows;
      return {
        business: { id: b.id, name: b.name, support_until: Number(b.support_until) },
        items: await q('SELECT id, name, sell_price, archived FROM items WHERE business_id = $1 AND NOT deleted ORDER BY updated_at DESC LIMIT 50'),
        sales: await q('SELECT id, receipt_no, total, paid, payment_method, created_at::float8 AS created_at FROM sales WHERE business_id = $1 AND NOT deleted ORDER BY created_at DESC LIMIT 30'),
        stock_moves: await q('SELECT id, item_id, qty_change::float8 AS qty_change, reason, created_at::float8 AS created_at FROM stock_moves WHERE business_id = $1 AND NOT deleted ORDER BY created_at DESC LIMIT 30'),
      };
    });
  });

  /** News, grants and short lessons shown to every business under Learn. */
  app.post('/admin/announcements', { onRequest: guard }, async (req, reply) => {
    const body = z.object({
      title: z.string().trim().min(1).max(160),
      body: z.string().trim().max(4000).default(''),
      link: z.union([z.literal(''), z.string().url().max(500).refine((u) => u.startsWith('https://'), 'Use an https link')]).default(''),
      kind: z.enum(['news', 'grant', 'lesson']).default('news'),
    }).parse(req.body);
    const { rows } = await db.query('INSERT INTO announcements (title, body, link, kind, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id', [body.title, body.body, body.link, body.kind, Date.now()]);
    return reply.code(201).send({ id: rows[0].id });
  });
}
