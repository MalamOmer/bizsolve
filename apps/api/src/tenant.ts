import type { Db } from './db.js';

/**
 * Runs fn inside a transaction that can only see one business's rows.
 * The business id comes from the login token, never from the request body.
 * Row level security (migrations/002) then blocks every other business's data in the database itself.
 */
export function withTenant<T>(db: Db, businessId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`SELECT set_config('app.business_id', $1, true)`, [businessId]);
    await tx.query('SET LOCAL ROLE bizsolve_app');
    return fn(tx);
  });
}
