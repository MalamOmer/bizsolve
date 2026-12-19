import Fastify from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import jwt from '@fastify/jwt';
import { ZodError } from 'zod';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.js';
import { authRoutes } from './routes/auth.js';
import { syncRoutes } from './routes/sync.js';
import { staffRoutes } from './routes/staff.js';
import { asRole, type Role } from './roles.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { uid: string; bid: string; role: string };
    user: { uid: string; bid: string; role: Role };
  }
}
declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    ownerOnly: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export async function buildApp(opts: { db: Db; jwtSecret: string; corsOrigin?: string; logger?: boolean }) {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 2 * 1024 * 1024 });
  await app.register(cors, { origin: opts.corsOrigin ?? '*' });
  await app.register(compress, { global: true, threshold: 1024 });
  await app.register(jwt, { secret: opts.jwtSecret });

  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'Please log in again.' });
    }
    // Role and access are read fresh on every request, so a role change or a switched-off staff member takes effect at once.
    const { rows } = await opts.db.query<{ role: string; active: boolean; business_id: string }>(
      'SELECT role, active, business_id FROM users WHERE id = $1',
      [req.user.uid],
    );
    const user = rows[0];
    if (!user || !user.active || user.business_id !== req.user.bid) {
      return reply.code(401).send({ error: 'Your access to this business has been switched off. Ask the owner.' });
    }
    req.user = { uid: req.user.uid, bid: req.user.bid, role: asRole(user.role) };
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

  app.get('/health', async () => ({ ok: true, service: 'bizsolve-api' }));
  await app.register(authRoutes, { db: opts.db });
  await app.register(syncRoutes, { db: opts.db });
  await app.register(staffRoutes, { db: opts.db });
  return app;
}
