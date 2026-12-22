import Fastify from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import jwt from '@fastify/jwt';
import { ZodError } from 'zod';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.js';
import { authRoutes, PAUSED } from './routes/auth.js';
import { approveRoutes } from './routes/approve.js';
import { syncRoutes } from './routes/sync.js';
import { staffRoutes } from './routes/staff.js';
import { businessRoutes } from './routes/business.js';
import { effectivePlan, type PlanId } from './plans.js';
import { hasSeat, NO_SEAT } from './seats.js';
import { adminRoutes } from './routes/admin.js';
import { shopRoutes } from './routes/shop.js';
import { asRole, type Role } from './roles.js';
import { publicInvoiceRoutes } from './routes/public-invoice.js';
import { notifyRoutes } from './routes/notify.js';
import { termiiSender, type SmsSender } from './sms.js';
import { webPusher, type Pusher } from './push.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { uid: string; bid: string; role: string };
    user: { uid: string; bid: string; role: Role; plan: PlanId };
  }
}
declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    ownerOnly: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export async function buildApp(opts: {
  db: Db; jwtSecret: string; corsOrigin?: string; adminKey?: string; logger?: boolean;
  /** Texts through Termii; tests pass a sender that keeps them in memory. */
  sms?: SmsSender;
  /** Phone notifications; tests pass one that keeps them in memory. */
  pusher?: Pusher;
  /** Asked by the daily jobs when set (Vercel sends it as a Bearer token). */
  cronSecret?: string;
  /** Where storage lives, shown on /health: postgres or memory. */
  storage?: string;
}) {
  const sms = opts.sms ?? termiiSender();
  const pusher = opts.pusher ?? webPusher(opts.db);
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 2 * 1024 * 1024 });
  await app.register(cors, { origin: opts.corsOrigin ?? '*' });
  await app.register(compress, { global: true, threshold: 1024 });
  await app.register(jwt, { secret: opts.jwtSecret });

  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
      // A manager's approval note is signed with the same key but is never a login.
      if ((req.user as { kind?: string }).kind) throw new Error('not a login');
    } catch {
      return reply.code(401).send({ error: 'Please log in again.' });
    }
    // Role and access are read fresh on every request, so a role change or a switched-off staff member takes effect at once.
    const { rows } = await opts.db.query<{ role: string; active: boolean; business_id: string; created_at: string; plan: string; plan_until: string | null; suspended_at: string | null }>(
      'SELECT u.role, u.active, u.business_id, u.created_at, b.plan, b.plan_until, b.suspended_at FROM users u JOIN businesses b ON b.id = u.business_id WHERE u.id = $1',
      [req.user.uid],
    );
    const user = rows[0];
    if (!user || !user.active || user.business_id !== req.user.bid) {
      return reply.code(401).send({ error: 'Your access to this business has been switched off. Ask the owner.' });
    }
    if (user.suspended_at) return reply.code(401).send({ error: PAUSED });
    const plan = effectivePlan(user);
    if (!(await hasSeat(opts.db, { ...user, plan }))) return reply.code(401).send({ error: NO_SEAT });
    req.user = { uid: req.user.uid, bid: req.user.bid, role: asRole(user.role), plan };
  });

  app.decorate('ownerOnly', async (req: FastifyRequest, reply: FastifyReply) => {
    if (req.user?.role !== 'owner') return reply.code(403).send({ error: 'Only the owner can do this.' });
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: err.issues[0]?.message ?? 'Invalid request', issues: err.issues });
    }
    app.log.error(err);
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    return reply.code(status).send({ error: status === 500 ? 'Something went wrong' : (err as Error).message });
  });

  app.get('/health', async () => {
    // A real round trip to the database, so the live site shows whether it can read and write records.
    let db: 'ok' | 'down' = 'ok';
    try { await opts.db.query('SELECT 1'); } catch { db = 'down'; }
    return { ok: db === 'ok', service: 'bizsolve-api', storage: opts.storage ?? 'unknown', db, texts: sms.ready };
  });
  await app.register(authRoutes, { db: opts.db, sms, codeSecret: opts.jwtSecret });
  await app.register(syncRoutes, { db: opts.db });
  await app.register(approveRoutes, { db: opts.db });
  await app.register(staffRoutes, { db: opts.db });
  await app.register(businessRoutes, { db: opts.db });
  await app.register(shopRoutes, { db: opts.db });
  await app.register(publicInvoiceRoutes, { db: opts.db });
  await app.register(notifyRoutes, { db: opts.db, sms, pusher, cronSecret: opts.cronSecret ?? '' });
  await app.register(adminRoutes, { db: opts.db, adminKey: opts.adminKey ?? '' });
  return app;
}
