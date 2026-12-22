import Dexie, { type Table } from 'dexie';
import { readOnly } from './session';

interface Synced {
  id: string;
  created_at: number;
  updated_at: number;
  deleted: boolean;
}
export interface Item extends Synced {
  name: string; unit: string; cost_price: number; sell_price: number; low_stock_at: number; archived: boolean;
  code?: string; category?: string;
  /** A small product photo as a data URL, shown at the counter and on the WhatsApp catalogue. */
  photo?: string | null;
  /** A bigger pack, such as a carton of 24. Stock is always counted in the item's own unit. */
  pack_unit?: string; pack_size?: number;
  /** A lower price when a customer buys at least wholesale_min. 0 means no wholesale price. */
  wholesale_price?: number; wholesale_min?: number;
  /** A variant (size, colour) of a parent product. */
  parent_id?: string | null; variant?: string;
  /** The usual supplier, for reordering on WhatsApp. */
  supplier_id?: string | null;
  track_expiry?: boolean;
  /** A sale price while promo_until has not passed (no end date means until changed). */
  promo_price?: number; promo_until?: number | null;
}
export type MoveReason = 'restock' | 'sale' | 'adjust' | 'damage' | 'return' | 'purchase' | 'expired' | 'theft' | 'gift' | 'other' | 'count' | 'transfer' | 'supplier_return';
export interface StockMove extends Synced {
  item_id: string; qty_change: number; reason: MoveReason; sale_id: string | null; return_id?: string | null; note: string;
  /** Goods bought from a supplier, with what one unit cost. */
  purchase_id?: string | null; unit_cost?: number | null;
  branch_id?: string | null; count_id?: string | null; transfer_id?: string | null;
  created_by?: string | null;
  approval?: string | null;
}
export interface Supplier extends Synced { name: string; phone: string; note: string; opening_balance: number }
/** Goods bought. What is not paid now is owed to the supplier. */
export interface Purchase extends Synced { supplier_id: string | null; total: number; paid: number; method: PayMethod; account_id: string | null; ref: string; note: string; bought_on: number; created_by?: string | null; vat?: number; order_id?: string | null }
export interface SupplierPayment extends Synced { supplier_id: string; amount: number; method: PayMethod; account_id: string | null; note: string; paid_on: number; created_by?: string | null }
export interface Customer extends Synced { name: string; phone: string; note: string; address?: string; email?: string; credit_limit?: number; group_id?: string | null }
export type SaleMethod = 'cash' | 'transfer' | 'pos' | 'ussd' | 'credit' | 'split';
export type Channel = 'shop' | 'whatsapp' | 'instagram' | 'phone' | 'market' | 'other';
export interface SalePart { method: 'cash' | 'transfer' | 'pos' | 'ussd'; account_id: string | null; amount: number }
export interface Sale extends Synced {
  receipt_no: string; customer_id: string | null; total: number; paid: number; payment_method: SaleMethod; account_id?: string | null; note: string; created_by?: string | null;
  /** Taken off the whole sale; total is after it. */
  discount?: number;
  channel?: Channel;
  /** The parts of a split payment. */
  parts?: SalePart[] | null;
  cancelled_at?: number | null;
  /** Set when the sale stands for a sent invoice. */
  invoice_id?: string | null;
  branch_id?: string | null; shift_id?: string | null;
  /** VAT inside the total. */
  vat?: number;
  code_id?: string | null;
  /** Who allowed a cashier's discount or cancel. Set by the server. */
  approved_by?: string | null;
  /** A manager's signed yes, sent once with the change. The server checks it and keeps only approved_by. */
  approval?: string | null;
}
export type ReturnMethod = 'cash' | 'transfer' | 'pos' | 'credit';
/** Goods brought back from a sale. refund is money paid back, or with method credit, taken off what the customer owes. */
export interface SaleReturn extends Synced { sale_id: string; refund: number; method: ReturnMethod; account_id: string | null; note: string; returned_on: number; created_by?: string | null; approval?: string | null; approved_by?: string | null }
export interface SaleItem extends Synced { sale_id: string; item_id: string | null; name: string; qty: number; unit_price: number; unit_cost: number }
export type PayMethod = 'cash' | 'transfer' | 'pos';
export type InvoiceKind = 'invoice' | 'quote' | 'order';
export type InvoiceStatus = 'draft' | 'sent' | 'accepted' | 'cancelled';
/**
 * An invoice or a quote. A sent invoice is also kept as a sale on credit (sale_id), so stock, debts and
 * reports count it; payments on it are payments with that sale_id.
 */
export interface Invoice extends Synced {
  kind: InvoiceKind; number: string; customer_id: string; issued_on: number; due_on: number | null;
  discount: number; total: number; note: string; terms: string; status: InvoiceStatus; sent_at: number | null;
  sale_id: string | null; quote_id: string | null; remind_on: number | null; reminded_at: number | null; created_by?: string | null;
  /** When the customer first opened the online copy. Set by the server. */
  viewed_at?: number | null;
  repeat?: 'none' | 'weekly' | 'monthly'; next_on?: number | null; repeat_of?: string | null;
}
export interface InvoiceItem extends Synced { invoice_id: string; item_id: string | null; name: string; qty: number; unit_price: number }
export interface Payment extends Synced { customer_id: string; sale_id: string | null; amount: number; method: PayMethod; account_id?: string | null; note: string }
export interface Expense extends Synced { category: string; amount: number; method: PayMethod; account_id?: string | null; note: string; spent_on: number; photo?: string | null; branch_id?: string | null }
export type AccountKind = 'cash' | 'bank' | 'pos' | 'mobile';
export interface MoneyAccount extends Synced { name: string; kind: AccountKind; opening_balance: number; archived: boolean }
export type MoneyMoveKind = 'transfer' | 'owner_in' | 'owner_out' | 'other_income';
export interface MoneyMove extends Synced { kind: MoneyMoveKind; account_id: string; to_account_id: string | null; amount: number; category: string; note: string; happened_on: number }

type By = { created_by?: string | null };
export interface Shift extends Synced, By { account_id: string | null; branch_id: string | null; opened_at: number; closed_at: number | null; opening_cash: number; counted_cash: number | null; expected_cash: number | null; note: string }
export interface DrawerMove extends Synced, By { shift_id: string | null; account_id: string | null; kind: 'in' | 'out'; amount: number; reason: string; happened_on: number }
export interface CountLine { item_id: string; expected: number; counted: number }
export interface StockCount extends Synced, By { branch_id: string | null; counted_on: number; lines: CountLine[]; note: string }
export interface Batch extends Synced, By { item_id: string; batch_no: string; qty: number; expires_on: number | null; cleared: boolean; note: string }
export interface CreditNote extends Synced, By { number: string; customer_id: string; invoice_id: string | null; sale_id: string | null; amount: number; reason: string; issued_on: number }
export interface PaymentProof extends Synced { invoice_id: string; amount: number; payer: string; note: string; photo: string | null; status: 'new' | 'confirmed' | 'rejected'; payment_id: string | null }
export interface OrderLine { item_id: string | null; name: string; qty: number; unit_cost: number; received: number }
export interface PurchaseOrder extends Synced, By { number: string; supplier_id: string | null; ordered_on: number; expected_on: number | null; lines: OrderLine[]; status: 'open' | 'part' | 'received' | 'cancelled'; note: string }
export interface PurchaseReturn extends Synced, By { supplier_id: string; purchase_id: string | null; amount: number; note: string; returned_on: number }
export interface CustomerGroup extends Synced { name: string; discount_pct: number }
export type PayPeriod = 'month' | 'week' | 'day';
export interface StaffMember extends Synced { name: string; phone: string; job: string; user_id: string | null; pay: number; pay_period: PayPeriod; commission_pct: number; started_on: number | null; active: boolean; note: string }
export type AttendanceStatus = 'present' | 'late' | 'absent' | 'leave';
export interface Attendance extends Synced { staff_id: string; day: number; status: AttendanceStatus; note: string }
export interface Payslip extends Synced { staff_id: string; period: string; gross: number; commission: number; advance: number; net: number; method: PayMethod; account_id: string | null; paid_on: number; note: string }
export interface SalaryAdvance extends Synced { staff_id: string; amount: number; method: PayMethod; account_id: string | null; given_on: number; note: string }
export type DocKind = 'cac' | 'tin' | 'permit' | 'lease' | 'insurance' | 'contract' | 'other';
export interface BizDocument extends Synced { name: string; kind: DocKind; expires_on: number | null; photo: string | null; note: string }
export interface Loan extends Synced { lender: string; amount: number; account_id: string | null; received_on: number; due_on: number | null; terms: string }
export interface LoanRepayment extends Synced { loan_id: string; principal: number; interest: number; account_id: string | null; paid_on: number; note: string }
export interface Branch extends Synced { name: string; address: string; phone: string; archived: boolean }
export interface TransferLine { item_id: string; name: string; qty: number }
export interface StockTransfer extends Synced, By { from_branch: string | null; to_branch: string | null; lines: TransferLine[]; sent_on: number; note: string }
export interface OnlineLine { item_id: string | null; name: string; qty: number; unit_price: number }
export interface OnlineOrder extends Synced { number: string; name: string; phone: string; address: string; note: string; lines: OnlineLine[]; subtotal: number; discount: number; total: number; code: string; status: 'new' | 'accepted' | 'done' | 'cancelled'; sale_id: string | null }
export interface DiscountCode extends Synced { code: string; kind: 'percent' | 'amount'; value: number; min_total: number; ends_on: number | null; active: boolean; online: boolean }

export interface OutboxEntry { key: string; table: SyncTable; id: string; v: number }
export interface Meta { key: string; value: unknown }

export type SyncTable = 'items' | 'stock_moves' | 'customers' | 'sales' | 'sale_items' | 'payments' | 'expenses' | 'money_accounts' | 'money_moves' | 'sale_returns' | 'suppliers' | 'purchases' | 'supplier_payments' | 'invoices' | 'invoice_items'
  | 'shifts' | 'drawer_moves' | 'stock_counts' | 'batches' | 'credit_notes' | 'payment_proofs' | 'purchase_orders' | 'purchase_returns' | 'customer_groups' | 'staff_members' | 'attendance' | 'payslips' | 'salary_advances' | 'documents' | 'loans' | 'loan_repayments' | 'branches' | 'stock_transfers' | 'online_orders' | 'discount_codes';
export const SYNC_TABLES: SyncTable[] = ['items', 'stock_moves', 'customers', 'sales', 'sale_items', 'payments', 'expenses', 'money_accounts', 'money_moves', 'sale_returns', 'suppliers', 'purchases', 'supplier_payments', 'invoices', 'invoice_items',
  'shifts', 'drawer_moves', 'stock_counts', 'batches', 'credit_notes', 'payment_proofs', 'purchase_orders', 'purchase_returns', 'customer_groups', 'staff_members', 'attendance', 'payslips', 'salary_advances', 'documents', 'loans', 'loan_repayments', 'branches', 'stock_transfers', 'online_orders', 'discount_codes'];

type RowOf = { items: Item; stock_moves: StockMove; customers: Customer; sales: Sale; sale_items: SaleItem; payments: Payment; expenses: Expense; money_accounts: MoneyAccount; money_moves: MoneyMove; sale_returns: SaleReturn; suppliers: Supplier; purchases: Purchase; supplier_payments: SupplierPayment; invoices: Invoice; invoice_items: InvoiceItem;
  shifts: Shift; drawer_moves: DrawerMove; stock_counts: StockCount; batches: Batch; credit_notes: CreditNote; payment_proofs: PaymentProof; purchase_orders: PurchaseOrder; purchase_returns: PurchaseReturn; customer_groups: CustomerGroup; staff_members: StaffMember; attendance: Attendance; payslips: Payslip; salary_advances: SalaryAdvance; documents: BizDocument; loans: Loan; loan_repayments: LoanRepayment; branches: Branch; stock_transfers: StockTransfer; online_orders: OnlineOrder; discount_codes: DiscountCode; };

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
  suppliers!: Table<Supplier, string>;
  purchases!: Table<Purchase, string>;
  supplier_payments!: Table<SupplierPayment, string>;
  invoices!: Table<Invoice, string>;
  invoice_items!: Table<InvoiceItem, string>;
  shifts!: Table<Shift, string>;
  drawer_moves!: Table<DrawerMove, string>;
  stock_counts!: Table<StockCount, string>;
  batches!: Table<Batch, string>;
  credit_notes!: Table<CreditNote, string>;
  payment_proofs!: Table<PaymentProof, string>;
  purchase_orders!: Table<PurchaseOrder, string>;
  purchase_returns!: Table<PurchaseReturn, string>;
  customer_groups!: Table<CustomerGroup, string>;
  staff_members!: Table<StaffMember, string>;
  attendance!: Table<Attendance, string>;
  payslips!: Table<Payslip, string>;
  salary_advances!: Table<SalaryAdvance, string>;
  documents!: Table<BizDocument, string>;
  loans!: Table<Loan, string>;
  loan_repayments!: Table<LoanRepayment, string>;
  branches!: Table<Branch, string>;
  stock_transfers!: Table<StockTransfer, string>;
  online_orders!: Table<OnlineOrder, string>;
  discount_codes!: Table<DiscountCode, string>;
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
    this.version(4).stores({
      items: 'id, name, code',
      stock_moves: 'id, item_id, sale_id, purchase_id, created_at',
      suppliers: 'id, name',
      purchases: 'id, supplier_id, bought_on',
      supplier_payments: 'id, supplier_id, paid_on',
    });
    this.version(5).stores({
      invoices: 'id, customer_id, issued_on, sale_id',
      invoice_items: 'id, invoice_id',
    });
    this.version(6).stores({
      items: 'id, name, code, parent_id',
      shifts: 'id, opened_at',
      drawer_moves: 'id, shift_id, happened_on',
      stock_counts: 'id, counted_on',
      batches: 'id, item_id, expires_on',
      credit_notes: 'id, customer_id, issued_on',
      payment_proofs: 'id, invoice_id, status',
      purchase_orders: 'id, supplier_id, ordered_on',
      purchase_returns: 'id, supplier_id, returned_on',
      customer_groups: 'id, name',
      staff_members: 'id, name',
      attendance: 'id, staff_id, day',
      payslips: 'id, staff_id, period',
      salary_advances: 'id, staff_id, given_on',
      documents: 'id, expires_on',
      loans: 'id, received_on',
      loan_repayments: 'id, loan_id, paid_on',
      branches: 'id, name',
      stock_transfers: 'id, sent_on',
      online_orders: 'id, created_at, status',
      discount_codes: 'id, code',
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
  if (readOnly()) throw new Error('Your accountant login can look at the records but not change them.');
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
  if (readOnly()) throw new Error('Your accountant login can look at the records but not change them.');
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
