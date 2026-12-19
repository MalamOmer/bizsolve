import Fastify from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import jwt from '@fastify/jwt';
import { ZodError } from 'zod';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.js';
import { authRoutes } from './routes/auth.js';
import { syncRoutes } from './routes/sync.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { uid: string; bid: string; role: 'owner' | 'staff' };
    user: { uid: string; bid: string; role: 'owner' | 'staff' };
  }
}
declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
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
      reply.code(401).send({ error: 'Please log in again.' });
    }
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
  return app;
}
