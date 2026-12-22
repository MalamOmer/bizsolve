import { syncTableNames, type SyncTable } from './sync-tables.js';

export const ROLES = ['owner', 'manager', 'cashier', 'storekeeper', 'accountant'] as const;
export type Role = (typeof ROLES)[number];

/** Pay, loans and salary advances are for the owner alone. */
const OWNER_ONLY: readonly SyncTable[] = ['staff_members', 'payslips', 'salary_advances', 'loans', 'loan_repayments'];
const all = (except: readonly SyncTable[] = []) =>
  Object.fromEntries(syncTableNames.filter((t) => !except.includes(t)).map((t) => [t, true as const])) as Partial<Record<SyncTable, true>>;

/** What each role may write through sync. Anything not listed is refused. */
const WRITE: Record<Role, Partial<Record<SyncTable, true | readonly string[]>>> = {
  owner: all(),
  manager: all(OWNER_ONLY),
  // A cashier sells, takes payments and adds customers, and opens and closes their own till. Stock moves only as part of a sale.
  // Returns, discounts and cancels need a manager's yes (an approval), checked by the server.
  cashier: { sales: true, sale_items: true, customers: true, payments: true, stock_moves: ['sale', 'return'], shifts: true, drawer_moves: true, sale_returns: true },
  // A storekeeper looks after items and stock, and never touches money, so buying from suppliers is for the owner or a manager.
  storekeeper: { items: true, stock_moves: ['restock', 'adjust', 'damage', 'expired', 'theft', 'gift', 'other', 'count', 'transfer'], stock_counts: true, batches: true, stock_transfers: true },
  // An accountant reads the books and changes nothing.
  accountant: {},
};

/** What each role receives on pull. */
const READ: Record<Role, readonly SyncTable[]> = {
  owner: syncTableNames,
  manager: syncTableNames.filter((t) => !['payslips', 'salary_advances', 'loans', 'loan_repayments'].includes(t)),
  // A cashier sees the account names, to say which account a transfer went to, but not their balances.
  cashier: ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'money_accounts', 'sale_returns', 'shifts', 'drawer_moves', 'customer_groups', 'discount_codes', 'branches', 'credit_notes'],
  // A storekeeper sees supplier names and phone numbers, to know who to call for more stock.
  storekeeper: ['items', 'stock_moves', 'suppliers', 'stock_counts', 'batches', 'branches', 'stock_transfers', 'purchase_orders'],
  accountant: syncTableNames.filter((t) => !['staff_members', 'attendance'].includes(t)),
};

/** What a cashier needs a manager's yes for: a discount, a cancel or a return. */
export function needsApproval(role: Role, table: SyncTable, row: Record<string, unknown>): boolean {
  if (role !== 'cashier') return false;
  if (table === 'sales') return row.cancelled_at != null || Number(row.discount ?? 0) > 0;
  if (table === 'stock_moves') return row.reason === 'return';
  return table === 'sale_returns';
}

export function canWrite(role: Role, table: SyncTable, row: Record<string, unknown>, approved = false): boolean {
  const rule = WRITE[role][table];
  if (!rule) return false;
  if (needsApproval(role, table, row) && !approved) return false;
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
