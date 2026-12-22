import { api } from './api';
import { db, getMeta, setMeta, type Shift } from './db';
import { hashPin, loadSession, saveSession, type Session } from './session';
import { syncNow } from './sync';

/** The branch this phone sells from. Set once per phone in Branches; empty means the main shop. */
export async function deviceBranch(): Promise<string | null> {
  return getMeta<string | null>('branch_id', null);
}
export async function setDeviceBranch(id: string | null): Promise<void> {
  await setMeta('branch_id', id);
}

/** The shift open on this phone, if any. */
export async function openShift(): Promise<Shift | undefined> {
  const id = await getMeta<string | null>('shift_id', null);
  if (!id) return undefined;
  const s = await db.shifts.get(id);
  return s && !s.closed_at && !s.deleted ? s : undefined;
}

/** Saved carts live only on this phone: a parked order is finished at the same counter. */
export interface HeldCart {
  id: string; label: string; saved_at: number; customer_id: string;
  lines: { key: string; item_id: string | null; name: string; qty: number; unit_price: number; unit_cost: number; manual?: boolean; wholesale?: boolean }[];
}
export async function heldCarts(): Promise<HeldCart[]> {
  return getMeta<HeldCart[]>('held_carts', []);
}
export async function setHeldCarts(carts: HeldCart[]): Promise<void> {
  await setMeta('held_carts', carts);
}

/**
 * Starts a session for a business on this phone. Records of another business are cleared first,
 * so one phone only ever holds one shop's records at a time.
 */
export async function enterBusiness(res: Omit<Session, 'pinCheck'>, pin: string): Promise<Session> {
  const previous = await getMeta<string | null>('business_id', null);
  if (previous && previous !== res.business.id) await Promise.all(db.tables.map((t) => t.clear()));
  await setMeta('business_id', res.business.id);
  const session = { ...res, pinCheck: await hashPin(pin, res.user.id) };
  saveSession(session);
  return session;
}

/** Sends everything waiting before another person or shop takes over this phone. */
export async function sendBeforeSwitch(): Promise<string | null> {
  if (!(await db.outbox.count())) return null;
  await syncNow();
  const left = await db.outbox.count();
  return left ? `${left} changes are still waiting to be sent. Connect to the internet and try again, so nothing is lost.` : null;
}

export interface ShopChoice { business_id: string; name: string; role: string; current?: boolean }

/** Logs in to one shop of this phone number. A wrong PIN or a stopped login comes back as an error. */
export async function loginTo(phone: string, pin: string, businessId?: string): Promise<{ session?: Session; choose?: ShopChoice[] }> {
  const res = await api<Omit<Session, 'pinCheck'> & { choose?: ShopChoice[] }>('/auth/login', { body: { phone, pin, ...(businessId ? { business_id: businessId } : {}) } });
  if (res.choose) return { choose: res.choose };
  return { session: await enterBusiness(res, pin) };
}

/** Tells the app the person or shop changed, so it reloads its screens without asking for the PIN again. */
export function announceSwitch(): void {
  window.dispatchEvent(new Event('bizsolve:switched'));
}

export function currentPhone(): string {
  return loadSession()?.user.phone ?? '';
}
