import { createHash } from 'node:crypto';

// Vercel's Postgres (Neon) sets DATABASE_URL and POSTGRES_URL. Either works.
const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const onVercel = Boolean(process.env.VERCEL);

/**
 * JWT_SECRET should always be set in production. On a Vercel preview without one, a secret is
 * derived from the database URL (which holds the database password), so the preview works
 * without an extra setting. Setting JWT_SECRET later logs everyone out once.
 */
function jwtSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (onVercel && databaseUrl) return createHash('sha256').update(`bizsolve-jwt:${databaseUrl}`).digest('hex');
  return 'dev-only-secret-change-me';
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  // Set DATABASE_URL to a PostgreSQL URL in production.
  // Without it, the API uses embedded PGlite stored in PGLITE_DIR (or memory when PGLITE_DIR=memory).
  databaseUrl,
  pgliteDir: process.env.PGLITE_DIR ?? (onVercel ? 'memory' : './.pgdata'),
  // Serverless functions each hold their own pool, so keep it small there.
  poolMax: Number(process.env.PG_POOL_MAX ?? (onVercel ? 3 : 10)),
  jwtSecret: jwtSecret(),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  // The Kirgasolve team's key for setting a business's plan. Leave unset to switch the plan endpoint off.
  adminKey: process.env.BIZSOLVE_ADMIN_KEY ?? '',
  // Adds a demo shop with sample sales, stock, debts and expenses. On by default on Vercel; set SEED_DEMO=false to turn it off.
  seedDemo: process.env.SEED_DEMO ? process.env.SEED_DEMO === 'true' : onVercel,
  // Vercel sends CRON_SECRET as a Bearer token to the daily jobs when it is set. The jobs never send anything twice in a day either way.
  cronSecret: process.env.CRON_SECRET ?? '',
  storage: databaseUrl ? 'postgres' : (process.env.PGLITE_DIR ?? (onVercel ? 'memory' : './.pgdata')) === 'memory' ? 'memory' : 'local',
};

if (process.env.NODE_ENV === 'production' && config.jwtSecret === 'dev-only-secret-change-me') {
  throw new Error('Set JWT_SECRET in production');
}
