import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** The small slice of a database client the API needs. Works with node-postgres and PGlite. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openDb(opts: { databaseUrl: string; pgliteDir: string }): Promise<Db> {
  if (opts.databaseUrl) {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: opts.databaseUrl });
    const wrap = (client: { query: Function }): Db => ({
      query: async (sql, params) => (client.query as any)(sql, params),
      transaction: async () => {
        throw new Error('nested transactions are not supported');
      },
      close: async () => {},
    });
    return {
      query: async (sql, params) => pool.query(sql, params as any[]) as any,
      transaction: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn(wrap(client));
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  }

  const { PGlite } = await import('@electric-sql/pglite');
  const lite = opts.pgliteDir === 'memory' ? new PGlite() : new PGlite(opts.pgliteDir);
  await lite.waitReady;
  return {
    query: async (sql, params) => (await lite.query(sql, params)) as any,
    transaction: (fn) =>
      lite.transaction(async (tx) =>
        fn({
          query: async (sql, params) => (await tx.query(sql, params)) as any,
          transaction: async () => {
            throw new Error('nested transactions are not supported');
          },
          close: async () => {},
        }),
      ),
    close: () => lite.close(),
  };
}

/** Runs every .sql file in migrations/ once, in name order. */
export async function migrate(db: Db): Promise<void> {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL)');
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(path.join(dir, file), 'utf8');
    await db.transaction(async (tx) => {
      for (const statement of splitSql(sql)) await tx.query(statement);
      await tx.query('INSERT INTO schema_migrations (name, applied_at) VALUES ($1, $2)', [file, Date.now()]);
    });
  }
}

function splitSql(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}
