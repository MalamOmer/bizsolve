import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import { eveningJob, morningJob } from '../jobs.js';
import { planOf } from '../plans.js';
import type { Pusher } from '../push.js';
import { textsThisMonth, type SmsSender } from '../sms.js';

const subscribeBody = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/**
 * Phone notifications, the text allowance, and the two daily jobs that Vercel calls on a schedule.
 */
export async function notifyRoutes(app: FastifyInstance, opts: { db: Db; sms: SmsSender; pusher: Pusher; cronSecret: string; appUrl?: string }) {
  const { db, sms, pusher } = opts;
  const appUrl = (opts.appUrl || process.env.APP_URL || 'https://bizsolve.vercel.app').replace(/\/+$/, '');

  app.get('/push/key', async () => ({ key: await pusher.publicKey() }));

  /** This phone asks to get notifications for the signed-in person. */
  app.post('/push/subscribe', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = subscribeBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'This phone could not switch on notifications.' });
    const { endpoint, keys } = parsed.data;
    await db.query(
      `INSERT INTO push_subscriptions (endpoint, business_id, user_id, p256dh, auth, created_at) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (endpoint) DO UPDATE SET business_id = EXCLUDED.business_id, user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [endpoint, req.user.bid, req.user.uid, keys.p256dh, keys.auth, Date.now()],
    );
    return { ok: true };
  });

  app.delete('/push/subscribe', { onRequest: [app.authenticate] }, async (req) => {
    const endpoint = z.object({ endpoint: z.string().max(1000) }).safeParse(req.body);
    if (endpoint.success) await db.query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [endpoint.data.endpoint, req.user.uid]);
    return { ok: true };
  });

  /** How many texts the business has sent this month, out of its plan's allowance. */
  app.get('/business/texts', { onRequest: [app.authenticate, app.ownerOnly] }, async (req) => ({
    ready: sms.ready,
    used: await textsThisMonth(db, req.user.bid),
    limit: planOf(req.user.plan).texts,
  }));

  const cronAllowed = (req: FastifyRequest, reply: FastifyReply) => {
    if (!opts.cronSecret) return true;
    const given = Buffer.from(req.headers.authorization ?? '');
    const want = Buffer.from(`Bearer ${opts.cronSecret}`);
    if (given.length === want.length && timingSafeEqual(given, want)) return true;
    reply.code(401).send({ error: 'Not allowed.' });
    return false;
  };

  app.get('/cron/morning', async (req, reply) => {
    if (!cronAllowed(req, reply)) return reply;
    return { ok: true, ...(await morningJob({ db, sms, pusher, appUrl })) };
  });

  app.get('/cron/evening', async (req, reply) => {
    if (!cronAllowed(req, reply)) return reply;
    return { ok: true, ...(await eveningJob({ db, sms, pusher, appUrl })) };
  });
}
