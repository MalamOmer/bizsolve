export const config = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  // Set DATABASE_URL to a PostgreSQL URL in production.
  // Without it, the API uses embedded PGlite stored in PGLITE_DIR (or memory when PGLITE_DIR=memory).
  databaseUrl: process.env.DATABASE_URL ?? '',
  pgliteDir: process.env.PGLITE_DIR ?? './.pgdata',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-secret-change-me',
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
};

if (process.env.NODE_ENV === 'production' && config.jwtSecret === 'dev-only-secret-change-me') {
  throw new Error('Set JWT_SECRET in production');
}
