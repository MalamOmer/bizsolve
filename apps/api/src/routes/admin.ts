import type { FastifyInstance } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db.js';
import { PLAN_IDS } from '../plans.js';

const body = z.object({
  plan: z.enum(PLAN_IDS),
  // When the paid plan runs out, in milliseconds since 1970. Empty means it does not run out.
  until: z.number().int().min(0).nullable().default(null),
});

function sameKey(given: unknown, key: string): boolean {
  if (typeof given !== 'string' || !key) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * For the Bizsolve team: sets a business's plan after it has paid. Off unless BIZSOLVE_ADMIN_KEY is set.
 * Paying for a plan inside the app comes with subscription billing.
 */
export async function adminRoutes(app: FastifyInstance, opts: { db: Db; adminKey: string }) {
  app.put('/admin/businesses/:id/plan', async (req, reply) => {
    if (!sameKey(req.headers['x-admin-key'], opts.adminKey)) return reply.code(404).send({ error: 'Not found' });
    const id = z.string().uuid().parse((req.params as { id: string }).id);
    const { plan, until } = body.parse(req.body);
    const res = await opts.db.query('UPDATE businesses SET plan = $1, plan_until = $2 WHERE id = $3 RETURNING id, name, plan, plan_until', [plan, until, id]);
    if (!res.rows.length) return reply.code(404).send({ error: 'Business not found.' });
    return { business: res.rows[0] };
  });
}
