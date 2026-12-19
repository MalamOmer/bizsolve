import { effectivePlan, hasFeature, type Feature, type PlanId } from './plans';

export type Role = 'owner' | 'manager' | 'cashier' | 'storekeeper';

export interface Session {
  token: string;
  user: { id: string; name: string; phone: string; email: string | null; role: Role | 'staff' };
  business: { id: string; name: string; business_type: string; phone: string; plan?: string; plan_until?: number | null };
  pinCheck: string; // salted hash of the PIN, so the app can unlock offline
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
  storekeeper: 'Storekeeper',
};

export const ROLE_HELP: Record<Exclude<Role, 'owner'>, string> = {
  manager: 'Can do everything except manage staff.',
  cashier: 'Sells, takes payments and adds customers. Cannot see buying prices or profit.',
  storekeeper: 'Adds items and records stock. Cannot sell or see money.',
};

/**
 * What each role can see and do on the phone. The server enforces the same rules,
 * so hiding a button here is for a clean screen, not for safety.
 */
export type Permission = 'sell' | 'discount' | 'stock.edit' | 'cost' | 'profit' | 'debts' | 'expenses' | 'money' | 'reports' | 'staff' | 'suppliers';
const PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ['sell', 'discount', 'stock.edit', 'cost', 'profit', 'debts', 'expenses', 'money', 'reports', 'staff', 'suppliers'],
  manager: ['sell', 'discount', 'stock.edit', 'cost', 'profit', 'debts', 'expenses', 'money', 'reports', 'suppliers'],
  cashier: ['sell', 'debts'],
  storekeeper: ['stock.edit', 'cost'],
};

export function roleOf(session: Session | null): Role {
  const r = session?.user.role;
  return r === 'owner' || r === 'manager' || r === 'storekeeper' ? r : 'cashier';
}

export function can(permission: Permission, session: Session | null = loadSession()): boolean {
  return PERMISSIONS[roleOf(session)].includes(permission);
}

/** The business's plan in force. The server sends it at login and on every sync; an ended paid plan reads as Free. */
export function planId(session: Session | null = loadSession()): PlanId {
  return effectivePlan(session?.business ?? {});
}

/** Whether the business's plan has a feature. The server checks the same, so this keeps screens tidy. */
export function has(feature: Feature, session: Session | null = loadSession()): boolean {
  return hasFeature(planId(session), feature);
}

const KEY = 'bizsolve.session';

export function loadSession(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function saveSession(s: Session): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
export function clearSession(): void {
  localStorage.removeItem(KEY);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
