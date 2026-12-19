import type { SyncTable } from './sync-tables.js';

export const ROLES = ['owner', 'manager', 'cashier', 'storekeeper'] as const;
export type Role = (typeof ROLES)[number];

/** What each role may write through sync. Anything not listed is refused. */
const WRITE: Record<Role, Partial<Record<SyncTable, true | readonly string[]>>> = {
  owner: { items: true, stock_moves: true, customers: true, sales: true, sale_items: true, payments: true, expenses: true },
  manager: { items: true, stock_moves: true, customers: true, sales: true, sale_items: true, payments: true, expenses: true },
  // A cashier sells, takes payments and adds customers. Stock moves only as part of a sale or a return.
  cashier: { sales: true, sale_items: true, customers: true, payments: true, stock_moves: ['sale', 'return'] },
  // A storekeeper looks after items and stock, and never touches money.
  storekeeper: { items: true, stock_moves: ['restock', 'adjust', 'damage'] },
};

/** What each role receives on pull. */
const READ: Record<Role, readonly SyncTable[]> = {
  owner: ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'expenses'],
  manager: ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'expenses'],
  cashier: ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments'],
  storekeeper: ['items', 'stock_moves'],
};

export function canWrite(role: Role, table: SyncTable, row: Record<string, unknown>): boolean {
  const rule = WRITE[role][table];
  if (!rule) return false;
  if (rule === true) return true;
  return rule.includes(String(row.reason));
}

export function readableTables(role: Role): readonly SyncTable[] {
  return READ[role];
}

/** Cashiers never see buying prices, so they cannot work out profit. */
export function hidesCost(role: Role): boolean {
  return role === 'cashier';
}

export function asRole(value: string): Role {
  return value === 'staff' ? 'cashier' : (ROLES as readonly string[]).includes(value) ? (value as Role) : 'cashier';
}
