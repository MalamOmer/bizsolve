export type Role = 'owner' | 'manager' | 'cashier' | 'storekeeper';

export interface Session {
  token: string;
  user: { id: string; name: string; phone: string; email: string | null; role: Role | 'staff' };
  business: { id: string; name: string; business_type: string; phone: string };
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
export type Permission = 'sell' | 'stock.edit' | 'cost' | 'profit' | 'debts' | 'expenses' | 'money' | 'reports' | 'staff';
const PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ['sell', 'stock.edit', 'cost', 'profit', 'debts', 'expenses', 'money', 'reports', 'staff'],
  manager: ['sell', 'stock.edit', 'cost', 'profit', 'debts', 'expenses', 'money', 'reports'],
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
