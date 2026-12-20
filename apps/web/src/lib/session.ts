import { effectivePlan, hasFeature, type Feature, type PlanId } from './plans';

export type Role = 'owner' | 'manager' | 'cashier' | 'storekeeper';

/** The business and the details printed on its receipts, invoices and statements. */
export interface Business {
  id: string; name: string; business_type: string; phone: string; plan?: string; plan_until?: number | null;
  address?: string; email?: string; logo?: string; receipt_note?: string;
  bank_name?: string; bank_account_name?: string; bank_account_no?: string; tin?: string; cac?: string;
  invoice_prefix?: string; quote_prefix?: string; invoice_terms?: string; invoice_due_days?: number;
  invoice_style?: 'simple' | 'bold' | 'classic'; invoice_color?: string;
  /** The WhatsApp catalogue link: its short name and whether it is open. */
  shop_slug?: string | null; shop_on?: boolean;
  /** Texts the server sends: invoice reminders to customers, and the day's summary to the owner. */
  auto_reminders?: boolean; summary_sms?: boolean;
}

export interface Session {
  token: string;
  user: { id: string; name: string; phone: string; email: string | null; role: Role | 'staff' };
  business: Business;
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
export type Permission = 'sell' | 'discount' | 'stock.edit' | 'cost' | 'profit' | 'debts' | 'expenses' | 'money' | 'reports' | 'staff' | 'suppliers' | 'invoices' | 'settings';
const PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ['sell', 'discount', 'stock.edit', 'cost', 'profit', 'debts', 'expenses', 'money', 'reports', 'staff', 'suppliers', 'invoices', 'settings'],
  manager: ['sell', 'discount', 'stock.edit', 'cost', 'profit', 'debts', 'expenses', 'money', 'reports', 'suppliers', 'invoices'],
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
