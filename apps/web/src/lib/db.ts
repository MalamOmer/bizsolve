import Dexie, { type Table } from 'dexie';

interface Synced {
  id: string;
  created_at: number;
  updated_at: number;
  deleted: boolean;
}
export interface Item extends Synced { name: string; unit: string; cost_price: number; sell_price: number; low_stock_at: number; archived: boolean }
export type MoveReason = 'restock' | 'sale' | 'adjust' | 'damage' | 'return';
export interface StockMove extends Synced { item_id: string; qty_change: number; reason: MoveReason; sale_id: string | null; return_id?: string | null; note: string }
export interface Customer extends Synced { name: string; phone: string; note: string }
export type SaleMethod = 'cash' | 'transfer' | 'pos' | 'credit' | 'split';
export type Channel = 'shop' | 'whatsapp' | 'instagram' | 'phone' | 'market' | 'other';
export interface SalePart { method: 'cash' | 'transfer' | 'pos'; account_id: string | null; amount: number }
export interface Sale extends Synced {
  receipt_no: string; customer_id: string | null; total: number; paid: number; payment_method: SaleMethod; account_id?: string | null; note: string; created_by?: string | null;
  /** Taken off the whole sale; total is after it. */
  discount?: number;
  channel?: Channel;
  /** The parts of a split payment. */
  parts?: SalePart[] | null;
  cancelled_at?: number | null;
}
export type ReturnMethod = 'cash' | 'transfer' | 'pos' | 'credit';
/** Goods brought back from a sale. refund is money paid back, or with method credit, taken off what the customer owes. */
export interface SaleReturn extends Synced { sale_id: string; refund: number; method: ReturnMethod; account_id: string | null; note: string; returned_on: number; created_by?: string | null }
export interface SaleItem extends Synced { sale_id: string; item_id: string | null; name: string; qty: number; unit_price: number; unit_cost: number }
export type PayMethod = 'cash' | 'transfer' | 'pos';
export interface Payment extends Synced { customer_id: string; sale_id: string | null; amount: number; method: PayMethod; account_id?: string | null; note: string }
export interface Expense extends Synced { category: string; amount: number; method: PayMethod; account_id?: string | null; note: string; spent_on: number }
export type AccountKind = 'cash' | 'bank' | 'pos' | 'mobile';
export interface MoneyAccount extends Synced { name: string; kind: AccountKind; opening_balance: number; archived: boolean }
export type MoneyMoveKind = 'transfer' | 'owner_in' | 'owner_out' | 'other_income';
export interface MoneyMove extends Synced { kind: MoneyMoveKind; account_id: string; to_account_id: string | null; amount: number; category: string; note: string; happened_on: number }

export interface OutboxEntry { key: string; table: SyncTable; id: string; v: number }
export interface Meta { key: string; value: unknown }

export type SyncTable = 'items' | 'stock_moves' | 'customers' | 'sales' | 'sale_items' | 'payments' | 'expenses' | 'money_accounts' | 'money_moves' | 'sale_returns';
export const SYNC_TABLES: SyncTable[] = ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'expenses', 'money_accounts', 'money_moves', 'sale_returns'];

type RowOf = { items: Item; stock_moves: StockMove; customers: Customer; sales: Sale; sale_items: SaleItem; payments: Payment; expenses: Expense; money_accounts: MoneyAccount; money_moves: MoneyMove; sale_returns: SaleReturn };

class BizDb extends Dexie {
  items!: Table<Item, string>;
  stock_moves!: Table<StockMove, string>;
  customers!: Table<Customer, string>;
  sales!: Table<Sale, string>;
  sale_items!: Table<SaleItem, string>;
  payments!: Table<Payment, string>;
  expenses!: Table<Expense, string>;
  money_accounts!: Table<MoneyAccount, string>;
  money_moves!: Table<MoneyMove, string>;
  sale_returns!: Table<SaleReturn, string>;
  outbox!: Table<OutboxEntry, string>;
  meta!: Table<Meta, string>;

  constructor() {
    super('bizsolve');
    this.version(1).stores({
      items: 'id, name',
      stock_moves: 'id, item_id, sale_id, created_at',
      customers: 'id, name',
      sales: 'id, created_at, customer_id',
      sale_items: 'id, sale_id, item_id, created_at',
      payments: 'id, customer_id, created_at',
      expenses: 'id, spent_on',
      outbox: 'key',
      meta: 'key',
    });
    this.version(2).stores({
      money_accounts: 'id, name',
      money_moves: 'id, happened_on',
    });
    this.version(3).stores({
      sale_returns: 'id, sale_id, returned_on',
    });
  }
}

export const db = new BizDb();

export function newId(): string {
  return crypto.randomUUID();
}

type NewRow<T extends SyncTable> = Omit<RowOf[T], 'created_at' | 'updated_at' | 'deleted' | 'id'> & Partial<Pick<RowOf[T], 'id' | 'created_at'>>;

/**
 * Saves records locally and queues them for sync, all in one transaction,
 * so a sale is never half saved if the phone dies.
 */
export async function save(rows: { [T in SyncTable]?: NewRow<T>[] }): Promise<void> {
  const now = Date.now();
  const tables = Object.keys(rows) as SyncTable[];
  await db.transaction('rw', [...tables.map((t) => db[t]), db.outbox], async () => {
    for (const t of tables) {
      for (const input of rows[t] ?? []) {
        const id = input.id ?? newId();
        const existing = await (db[t] as Table<any, string>).get(id);
        const row = { ...existing, ...input, id, created_at: existing?.created_at ?? input.created_at ?? now, updated_at: now, deleted: false };
        await (db[t] as Table<any, string>).put(row);
        await db.outbox.put({ key: `${t}:${id}`, table: t, id, v: now });
      }
    }
  });
}

/** Soft delete, so other phones learn about it on sync. */
export async function remove(table: SyncTable, id: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', [db[table], db.outbox], async () => {
    await (db[table] as Table<any, string>).update(id, { deleted: true, updated_at: now });
    await db.outbox.put({ key: `${table}:${id}`, table, id, v: now });
  });
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  return ((await db.meta.get(key))?.value as T) ?? fallback;
}
export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}
