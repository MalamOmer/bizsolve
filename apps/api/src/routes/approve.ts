import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Db } from '../db.js';
import { withTenant } from '../tenant.js';
import { pin } from './auth.js';

/** How long a manager's yes lasts: long enough to finish the sale it was given for. */
const APPROVAL_MINUTES = 10;

interface Approval { kind: 'approval'; bid: string; by: string }

/** The approver's id when the approval is real, for this business and still fresh; otherwise null. */
export function checkApproval(app: FastifyInstance, token: unknown, businessId: string): string | null {
  if (typeof token !== 'string' || !token) return null;
  try {
    const data = app.jwt.verify<Approval>(token);
    return data.kind === 'approval' && data.bid === businessId && typeof data.by === 'string' ? data.by : null;
  } catch {
    return null;
  }
}

/**
 * A manager or the owner types their PIN on a cashier's phone to allow a discount, a cancel or a return.
 * The answer is a short-lived signed note the phone sends with that sale. It cannot be used to log in.
 */
export async function approveRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;
  const tries = new Map<string, { count: number; until: number }>();

  app.post('/approve', { onRequest: [app.authenticate] }, async (req, reply) => {
    const body = z.object({ pin, reason: z.string().max(200).default('') }).parse(req.body);
    const key = req.user.bid;
    const t = tries.get(key);
    if (t && t.count >= 5 && t.until > Date.now()) return reply.code(429).send({ error: 'Too many wrong PINs. Try again in 15 minutes.' });
    const { rows } = await db.query<{ id: string; name: string; pin_hash: string }>(
      "SELECT id, name, pin_hash FROM users WHERE business_id = $1 AND active AND role IN ('owner', 'manager')",
      [req.user.bid],
    );
    for (const u of rows) {
      if (await bcrypt.compare(body.pin, u.pin_hash)) {
        tries.set(key, { count: 0, until: 0 });
        const token = app.jwt.sign({ kind: 'approval', bid: req.user.bid, by: u.id } as never, { expiresIn: `${APPROVAL_MINUTES}m` });
        return { approval: token, by: { id: u.id, name: u.name } };
      }
    }
    tries.set(key, { count: (t && t.until > Date.now() ? t.count : 0) + 1, until: Date.now() + 15 * 60_000 });
    return reply.code(401).send({ error: 'That PIN is not a manager or owner PIN.' });
  });

  /** What happened in the business, newest first. Owner, manager and accountant only. */
  app.get('/activity', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!['owner', 'manager', 'accountant'].includes(req.user.role)) return reply.code(403).send({ error: 'Only the owner or a manager can see this.' });
    const q = z.object({ before: z.coerce.number().int().optional(), user: z.string().uuid().optional() }).parse(req.query ?? {});
    const params: unknown[] = [req.user.bid];
    let where = 'a.business_id = $1';
    if (q.before) { params.push(q.before); where += ` AND a.at < $${params.length}`; }
    if (q.user) { params.push(q.user); where += ` AND a.user_id = $${params.length}`; }
    const names = await db.query<{ id: string; name: string }>('SELECT id, name FROM users WHERE business_id = $1', [req.user.bid]);
    const nameOf = new Map(names.rows.map((u) => [u.id, u.name]));
    const { rows } = await withTenant(db, req.user.bid, (tx) =>
      tx.query<{ user_id: string | null }>(
        `SELECT a.id, a.at::float8 AS at, a.table_name, a.row_id, a.action, a.summary, a.user_id
         FROM activity_log a WHERE ${where} ORDER BY a.at DESC LIMIT 100`,
        params,
      ),
    );
    return { activity: rows.map((r) => ({ ...r, user_name: r.user_id ? nameOf.get(r.user_id) ?? '' : 'Kirgasolve support' })) };
  });

  /** News, grant openings and short lessons from the Kirgasolve team. */
  app.get('/announcements', { onRequest: [app.authenticate] }, async () => {
    const { rows } = await db.query('SELECT id, title, body, link, kind, created_at::float8 AS created_at FROM announcements ORDER BY created_at DESC LIMIT 30');
    return { announcements: rows };
  });
}
