import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { config } from './config.js';
import { migrate, openDb } from './db.js';
import { seedDemo } from './demo.js';

/**
 * Entry point for Vercel. vercel.json sends every /api/... request here.
 * The app, the database pool and the migrations are set up once per warm function and reused.
 */
let ready: Promise<FastifyInstance> | undefined;

async function start(): Promise<FastifyInstance> {
  const db = await openDb(config);
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: config.jwtSecret, corsOrigin: config.corsOrigin, adminKey: config.adminKey, cronSecret: config.cronSecret, storage: config.storage, logger: true });
  await app.ready();
  if (config.seedDemo) {
    try {
      await seedDemo(app, db);
    } catch (err) {
      app.log.error(err, 'demo data was not added');
    }
  }
  return app;
}

/** Turns /api/auth/login (or the rewritten /api/index?__path=auth/login) into /auth/login. */
export function apiPath(rawUrl: string): string {
  const url = new URL(rawUrl, 'http://local');
  const rewritten = url.searchParams.get('__path');
  url.searchParams.delete('__path');
  // Vercel's rewrite also adds the same value as `path`; drop that copy too.
  if (rewritten !== null && url.searchParams.get('path') === rewritten) url.searchParams.delete('path');
  let pathname = rewritten !== null ? '/' + rewritten.replace(/^\/+/, '') : url.pathname.replace(/^\/api(?=\/|$)/, '');
  if (pathname === '' || pathname === '/index') pathname = '/';
  const query = url.searchParams.toString();
  return pathname + (query ? `?${query}` : '');
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!ready) {
    ready = start();
    ready.catch(() => {
      ready = undefined; // try again on the next request
    });
  }
  let app: FastifyInstance;
  try {
    app = await ready;
  } catch (err) {
    console.error(err);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: 'The server could not start. Check that the database is connected.' }));
    return;
  }
  req.url = apiPath(req.url ?? '/');
  app.server.emit('request', req, res);
}
