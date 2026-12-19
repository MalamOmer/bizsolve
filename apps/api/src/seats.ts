import type { Db } from './db.js';
import { planOf, type PlanId } from './plans.js';

export const NO_SEAT = "Your business's plan has fewer staff logins than staff. Ask the owner.";

/**
 * Whether a person may use their login under the business's plan. The owner always may.
 * Staff are counted in the order they were added, so when a plan has fewer logins the newest staff wait.
 */
export async function hasSeat(db: Db, user: { role: string; business_id: string; created_at: string | number; plan: PlanId }): Promise<boolean> {
  if (user.role === 'owner') return true;
  const staffSeats = planOf(user.plan).logins - 1;
  if (staffSeats <= 0) return false;
  const { rows } = await db.query<{ n: string | number }>(
    "SELECT count(*) AS n FROM users WHERE business_id = $1 AND active AND role <> 'owner' AND created_at < $2",
    [user.business_id, user.created_at],
  );
  return Number(rows[0]?.n ?? 0) < staffSeats;
}

/** Logins in use: the owner and every staff member who is switched on. */
export async function loginsInUse(db: Db, businessId: string): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>('SELECT count(*) AS n FROM users WHERE business_id = $1 AND active', [businessId]);
  return Number(rows[0]?.n ?? 0);
}
