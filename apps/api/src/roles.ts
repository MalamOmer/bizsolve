import type { SyncTable } from './sync-tables.js';

export const ROLES = ['owner', 'manager', 'cashier', 'storekeeper'] as const;
export type Role = (typeof ROLES)[number];

/** What each role may write through sync. Anything not listed is refused. */
const WRITE: Record<Role, Partial<Record<SyncTable, true | readonly string[]>>> = {
  owner: { items: true, stock_moves: true, customers: true, sales: true, sale_items: true, payments: true, expenses: true, money_accounts: true, money_moves: true, sale_returns: true, suppliers: true, purchases: true, supplier_payments: true, invoices: true, invoice_items: true },
  manager: { items: true, stock_moves: true, customers: true, sales: true, sale_items: true, payments: true, expenses: true, money_accounts: true, money_moves: true, sale_returns: true, suppliers: true, purchases: true, supplier_payments: true, invoices: true, invoice_items: true },
  // A cashier sells, takes payments and adds customers. Stock moves only as part of a sale. Returns are for the owner or a manager.
  cashier: { sales: true, sale_items: true, customers: true, payments: true, stock_moves: ['sale'] },
  // A storekeeper looks after items and stock, and never touches money, so buying from suppliers is for the owner or a manager.
  storekeeper: { items: true, stock_moves: ['restock', 'adjust', 'damage', 'expired', 'theft', 'gift', 'other'] },
};

/** What each role receives on pull. */
const READ: Record<Role, readonly SyncTable[]> = {
  owner: ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'expenses', 'money_accounts', 'money_moves', 'sale_returns', 'suppliers', 'purchases', 'supplier_payments', 'invoices', 'invoice_items'],
  manager: ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'expenses', 'money_accounts', 'money_moves', 'sale_returns', 'suppliers', 'purchases', 'supplier_payments', 'invoices', 'invoice_items'],
  // A cashier sees the account names, to say which account a transfer went to, but not their balances.
  cashier: ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'money_accounts', 'sale_returns'],
  // A storekeeper sees supplier names and phone numbers, to know who to call for more stock.
  storekeeper: ['items', 'stock_moves', 'suppliers'],
};

export function canWrite(role: Role, table: SyncTable, row: Record<string, unknown>): boolean {
  const rule = WRITE[role][table];
  if (!rule) return false;
  if (role === 'cashier' && table === 'sales') {
    // Discounts and cancelling a sale are for the owner or a manager.
    if (row.cancelled_at != null || Number(row.discount ?? 0) > 0) return false;
  }
  if (rule === true) return true;
  return rule.includes(String(row.reason));
}

export function readableTables(role: Role): readonly SyncTable[] {
  return READ[role];
}

/** Cashiers never see buying prices or opening balances, so they cannot work out profit or what the business holds. */
export function hidesCost(role: Role): boolean {
  return role === 'cashier';
}

export function asRole(value: string): Role {
  return value === 'staff' ? 'cashier' : (ROLES as readonly string[]).includes(value) ? (value as Role) : 'cashier';
}
