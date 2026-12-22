/**
 * The ledger behind the scenes.
 *
 * Shop owners never see debits and credits. They record sales, debt payments, expenses, stock and money moves,
 * and this file turns each record into a balanced double entry, so the cash book, money account balances,
 * profit and every report come from one set of books and always add up.
 *
 * The ledger is worked out from the records each time, never stored, so it can never drift from them
 * and there is nothing extra to sync. Amounts are kobo. A positive line is a debit, a negative line a credit.
 */
import type {
  AccountKind, CreditNote, Customer, DrawerMove, Expense, Item, Loan, LoanRepayment, MoneyAccount, MoneyMove, Payment, Payslip, Purchase,
  PurchaseReturn, SalaryAdvance, Sale, SaleItem, SaleReturn, StockMove, Supplier, SupplierPayment,
} from './db';

export interface Line { account: string; amount: number }
export type Source = 'opening' | 'sale' | 'return' | 'payment' | 'expense' | 'stock' | 'money' | 'purchase' | 'supplier' | 'till' | 'credit' | 'payroll' | 'loan';
export interface Entry { id: string; at: number; source: Source; sourceId: string; memo: string; lines: Line[]; link?: string }

export interface LedgerInput {
  moneyAccounts: MoneyAccount[];
  sales: Sale[];
  saleItems: SaleItem[];
  payments: Payment[];
  expenses: Expense[];
  stockMoves: StockMove[];
  items: Item[];
  moneyMoves: MoneyMove[];
  customers?: Customer[];
  saleReturns?: SaleReturn[];
  suppliers?: Supplier[];
  purchases?: Purchase[];
  supplierPayments?: SupplierPayment[];
  drawerMoves?: DrawerMove[];
  creditNotes?: CreditNote[];
  purchaseReturns?: PurchaseReturn[];
  payslips?: Payslip[];
  salaryAdvances?: SalaryAdvance[];
  loans?: Loan[];
  loanRepayments?: LoanRepayment[];
}

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

/** The fixed accounts. Money accounts are `money:<id>` and expense types are `expense:<category>`. */
export const ACCOUNTS: Record<string, { name: string; type: AccountType }> = {
  receivable: { name: 'Customers owe you', type: 'asset' },
  stock: { name: 'Stock', type: 'asset' },
  payable: { name: 'You owe suppliers', type: 'liability' },
  opening: { name: 'Opening balances', type: 'equity' },
  capital: { name: 'Money the owner put in', type: 'equity' },
  drawings: { name: 'Money the owner took out', type: 'equity' },
  stock_in: { name: 'Stock brought in', type: 'equity' },
  sales: { name: 'Sales', type: 'income' },
  other_income: { name: 'Other income', type: 'income' },
  cogs: { name: 'Cost of goods sold', type: 'expense' },
  stock_loss: { name: 'Stock lost, damaged or miscounted', type: 'expense' },
  vat: { name: 'VAT to pay', type: 'liability' },
  advances: { name: 'Salary advances given', type: 'asset' },
  loans: { name: 'Loans to pay back', type: 'liability' },
};

export function accountType(key: string): AccountType {
  if (key.startsWith('money:')) return 'asset';
  if (key.startsWith('expense:')) return 'expense';
  return ACCOUNTS[key]?.type ?? 'asset';
}

const live = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);
/** Sales that count: not deleted and not cancelled. */
export const liveSales = <T extends { deleted: boolean; cancelled_at?: number | null }>(rows: T[]) => rows.filter((r) => !r.deleted && !r.cancelled_at);

/** Which kind of account a payment method lands in. */
export function kindsFor(method: string): AccountKind[] {
  if (method === 'transfer' || method === 'ussd') return ['bank', 'mobile'];
  if (method === 'pos') return ['pos'];
  return ['cash'];
}

/** The account a record used: the one it names, else the oldest open account of the right kind. */
export function accountFor(method: string, accountId: string | null | undefined, accounts: MoneyAccount[]): string {
  if (accountId) return `money:${accountId}`;
  for (const kind of kindsFor(method)) {
    const found = accounts
      .filter((a) => !a.deleted && !a.archived && a.kind === kind)
      .sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id))[0];
    if (found) return `money:${found.id}`;
  }
  return `money:none-${kindsFor(method)[0]}`;
}

/** Plain words for each kind of stock change. */
export const MOVE_LABEL: Record<StockMove['reason'], string> = {
  restock: 'Restock', sale: 'Sold', adjust: 'Stock count fix', damage: 'Damaged', return: 'Returned', purchase: 'Bought',
  expired: 'Expired', theft: 'Stolen', gift: 'Given away', other: 'Other', count: 'Stock count', transfer: 'Moved between branches',
  supplier_return: 'Sent back to supplier',
};

const nonZero = (lines: Line[]) => lines.filter((l) => l.amount !== 0);

export function buildJournal(input: LedgerInput): Entry[] {
  const accounts = live(input.moneyAccounts);
  const items = new Map(input.items.map((i) => [i.id, i]));
  const customers = new Map((input.customers ?? []).map((c) => [c.id, c]));
  const entries: Entry[] = [];
  const push = (e: Entry) => {
    const lines = nonZero(e.lines);
    if (lines.length) entries.push({ ...e, lines });
  };

  for (const a of accounts) {
    if (a.opening_balance) {
      push({
        id: `opening:${a.id}`, at: a.created_at, source: 'opening', sourceId: a.id, memo: `Opening balance, ${a.name}`,
        lines: [{ account: `money:${a.id}`, amount: a.opening_balance }, { account: 'opening', amount: -a.opening_balance }],
      });
    }
  }

  // A cancelled sale stays on record but posts nothing.
  const sales = liveSales(input.sales);
  const saleIds = new Set(sales.map((s) => s.id));
  const costBySale = new Map<string, number>();
  const unitCost = new Map<string, number>(); // sale id + item id -> cost of one unit at the time of the sale
  for (const l of live(input.saleItems)) {
    if (!saleIds.has(l.sale_id)) continue;
    costBySale.set(l.sale_id, (costBySale.get(l.sale_id) ?? 0) + Math.round(l.qty * l.unit_cost));
    if (l.item_id) unitCost.set(`${l.sale_id}:${l.item_id}`, l.unit_cost);
  }
  for (const s of sales) {
    const cost = costBySale.get(s.id) ?? 0;
    const who = s.customer_id ? customers.get(s.customer_id)?.name : undefined;
    const money: Line[] = s.payment_method === 'split' && s.parts?.length
      ? s.parts.map((p) => ({ account: accountFor(p.method, p.account_id, accounts), amount: p.amount }))
      : [{ account: accountFor(s.payment_method === 'credit' || s.payment_method === 'split' ? 'cash' : s.payment_method, s.account_id, accounts), amount: s.paid }];
    const paid = money.reduce((a, l) => a + l.amount, 0);
    push({
      id: `sale:${s.id}`, at: s.created_at, source: 'sale', sourceId: s.id, link: `/receipt/${s.id}`,
      memo: `Sale ${s.receipt_no}${who ? `, ${who}` : ''}`,
      lines: [
        ...money,
        { account: 'receivable', amount: s.total - paid },
        { account: 'sales', amount: -(s.total - (s.vat ?? 0)) },
        { account: 'vat', amount: -(s.vat ?? 0) },
        { account: 'cogs', amount: cost },
        { account: 'stock', amount: -cost },
      ],
    });
  }

  const saleById = new Map(sales.map((s) => [s.id, s]));
  for (const r of live(input.saleReturns ?? [])) {
    const sale = saleById.get(r.sale_id);
    if (!sale) continue;
    push({
      id: `return:${r.id}`, at: r.returned_on, source: 'return', sourceId: r.id, link: `/receipt/${r.sale_id}`,
      memo: `Goods returned from sale ${sale.receipt_no}`,
      lines: [
        { account: 'sales', amount: r.refund },
        { account: r.method === 'credit' ? 'receivable' : accountFor(r.method, r.account_id, accounts), amount: -r.refund },
      ],
    });
  }

  for (const p of live(input.payments)) {
    const who = customers.get(p.customer_id)?.name;
    push({
      id: `payment:${p.id}`, at: p.created_at, source: 'payment', sourceId: p.id, link: `/debts/${p.customer_id}`,
      memo: `Debt paid${who ? ` by ${who}` : ''}`,
      lines: [{ account: accountFor(p.method, p.account_id, accounts), amount: p.amount }, { account: 'receivable', amount: -p.amount }],
    });
  }

  for (const e of live(input.expenses)) {
    push({
      id: `expense:${e.id}`, at: e.spent_on, source: 'expense', sourceId: e.id,
      memo: e.note ? `${e.category}: ${e.note}` : e.category,
      lines: [{ account: `expense:${e.category}`, amount: e.amount }, { account: accountFor(e.method, e.account_id, accounts), amount: -e.amount }],
    });
  }

  const suppliers = live(input.suppliers ?? []);
  const supplierName = new Map(suppliers.map((s) => [s.id, s.name]));
  for (const s of suppliers) {
    if (s.opening_balance) {
      push({
        id: `opening:supplier:${s.id}`, at: s.created_at, source: 'opening', sourceId: s.id, link: `/suppliers/${s.id}`,
        memo: `Already owed to ${s.name}`,
        lines: [{ account: 'opening', amount: s.opening_balance }, { account: 'payable', amount: -s.opening_balance }],
      });
    }
  }
  // A purchase puts its whole cost into stock. What was paid left a money account; the rest is owed to the supplier.
  const purchaseIds = new Set<string>();
  for (const p of live(input.purchases ?? [])) {
    purchaseIds.add(p.id);
    const who = p.supplier_id ? supplierName.get(p.supplier_id) : undefined;
    push({
      id: `purchase:${p.id}`, at: p.bought_on, source: 'purchase', sourceId: p.id, link: `/purchases/${p.id}`,
      memo: `Goods bought${who ? ` from ${who}` : ''}${p.ref ? ` (${p.ref})` : ''}`,
      lines: [
        { account: 'stock', amount: p.total - (p.vat ?? 0) },
        { account: 'vat', amount: p.vat ?? 0 },
        { account: accountFor(p.method, p.account_id, accounts), amount: -p.paid },
        { account: 'payable', amount: -(p.total - p.paid) },
      ],
    });
  }
  for (const p of live(input.supplierPayments ?? [])) {
    const who = supplierName.get(p.supplier_id);
    push({
      id: `supplier:${p.id}`, at: p.paid_on, source: 'supplier', sourceId: p.id, link: `/suppliers/${p.supplier_id}`,
      memo: `Paid ${who ?? 'supplier'}${p.note ? `: ${p.note}` : ''}`,
      lines: [{ account: 'payable', amount: p.amount }, { account: accountFor(p.method, p.account_id, accounts), amount: -p.amount }],
    });
  }

  for (const m of live(input.stockMoves)) {
    if (m.reason === 'sale') continue; // the sale itself posts its cost
    if (m.reason === 'transfer' || m.reason === 'supplier_return') continue; // a move between branches changes nothing; a return to a supplier posts below
    if (m.reason === 'purchase' && m.purchase_id && purchaseIds.has(m.purchase_id)) continue; // the purchase posts its cost
    if (m.sale_id && !saleIds.has(m.sale_id)) continue; // goods back from a cancelled sale
    const item = items.get(m.item_id);
    // Goods returned from a sale go back at what they cost when they were sold.
    const each = m.reason === 'return' && m.sale_id
      ? unitCost.get(`${m.sale_id}:${m.item_id}`) ?? item?.cost_price ?? 0
      : m.unit_cost ?? item?.cost_price ?? 0;
    const value = Math.round(m.qty_change * each);
    const other = m.reason === 'restock' || m.reason === 'purchase' ? 'stock_in' : m.reason === 'return' ? 'cogs' : 'stock_loss';
    const what = MOVE_LABEL[m.reason];
    push({
      id: `stock:${m.id}`, at: m.created_at, source: 'stock', sourceId: m.id, link: `/stock/${m.item_id}`,
      memo: `${what}, ${item?.name ?? 'item'}`,
      lines: [{ account: 'stock', amount: value }, { account: other, amount: -value }],
    });
  }

  const names = new Map(accounts.map((a) => [a.id, a.name]));
  for (const m of live(input.moneyMoves)) {
    const from = `money:${m.account_id}`;
    const base = { id: `money:${m.id}`, at: m.happened_on, source: 'money' as const, sourceId: m.id };
    const note = m.note ? `: ${m.note}` : '';
    if (m.kind === 'transfer' && m.to_account_id) {
      push({ ...base, memo: `Moved from ${names.get(m.account_id) ?? 'account'} to ${names.get(m.to_account_id) ?? 'account'}${note}`,
        lines: [{ account: `money:${m.to_account_id}`, amount: m.amount }, { account: from, amount: -m.amount }] });
    } else if (m.kind === 'owner_in') {
      push({ ...base, memo: `Owner put money in${note}`, lines: [{ account: from, amount: m.amount }, { account: 'capital', amount: -m.amount }] });
    } else if (m.kind === 'owner_out') {
      push({ ...base, memo: `Owner took money out${note}`, lines: [{ account: 'drawings', amount: m.amount }, { account: from, amount: -m.amount }] });
    } else if (m.kind === 'other_income') {
      push({ ...base, memo: `${m.category || 'Other income'}${note}`, lines: [{ account: from, amount: m.amount }, { account: 'other_income', amount: -m.amount }] });
    }
  }

  // Cash put into or taken out of the till during a shift.
  for (const d of live(input.drawerMoves ?? [])) {
    const till = accountFor('cash', d.account_id, accounts);
    const note = d.reason ? `: ${d.reason}` : '';
    push({
      id: `till:${d.id}`, at: d.happened_on, source: 'till', sourceId: d.id, link: '/shift',
      memo: d.kind === 'in' ? `Cash put in the till${note}` : `Cash taken from the till${note}`,
      lines: d.kind === 'in'
        ? [{ account: till, amount: d.amount }, { account: 'capital', amount: -d.amount }]
        : [{ account: 'drawings', amount: d.amount }, { account: till, amount: -d.amount }],
    });
  }

  for (const c of live(input.creditNotes ?? [])) {
    const who = customers.get(c.customer_id)?.name;
    push({
      id: `credit:${c.id}`, at: c.issued_on, source: 'credit', sourceId: c.id, link: `/debts/${c.customer_id}`,
      memo: `Credit note ${c.number}${who ? `, ${who}` : ''}${c.reason ? `: ${c.reason}` : ''}`,
      lines: [{ account: 'sales', amount: c.amount }, { account: 'receivable', amount: -c.amount }],
    });
  }

  for (const r of live(input.purchaseReturns ?? [])) {
    push({
      id: `supplier-return:${r.id}`, at: r.returned_on, source: 'supplier', sourceId: r.id, link: `/suppliers/${r.supplier_id}`,
      memo: `Goods sent back to ${supplierName.get(r.supplier_id) ?? 'supplier'}${r.note ? `: ${r.note}` : ''}`,
      lines: [{ account: 'payable', amount: r.amount }, { account: 'stock', amount: -r.amount }],
    });
  }

  for (const a of live(input.salaryAdvances ?? [])) {
    push({
      id: `advance:${a.id}`, at: a.given_on, source: 'payroll', sourceId: a.id, link: `/staff-pay/${a.staff_id}`,
      memo: `Salary advance${a.note ? `: ${a.note}` : ''}`,
      lines: [{ account: 'advances', amount: a.amount }, { account: accountFor(a.method, a.account_id, accounts), amount: -a.amount }],
    });
  }
  for (const p of live(input.payslips ?? [])) {
    push({
      id: `payslip:${p.id}`, at: p.paid_on, source: 'payroll', sourceId: p.id, link: `/staff-pay/${p.staff_id}`,
      memo: `Pay for ${p.period}`,
      lines: [
        { account: 'expense:Salaries', amount: p.gross + p.commission },
        { account: 'advances', amount: -p.advance },
        { account: accountFor(p.method, p.account_id, accounts), amount: -p.net },
      ],
    });
  }

  const loanBy = new Map(live(input.loans ?? []).map((l) => [l.id, l]));
  for (const l of loanBy.values()) {
    push({
      id: `loan:${l.id}`, at: l.received_on, source: 'loan', sourceId: l.id, link: '/loans',
      memo: `Loan from ${l.lender}`,
      lines: [{ account: accountFor('transfer', l.account_id, accounts), amount: l.amount }, { account: 'loans', amount: -l.amount }],
    });
  }
  for (const r of live(input.loanRepayments ?? [])) {
    const loan = loanBy.get(r.loan_id);
    if (!loan) continue;
    push({
      id: `loan-pay:${r.id}`, at: r.paid_on, source: 'loan', sourceId: r.id, link: '/loans',
      memo: `Loan repayment to ${loan.lender}`,
      lines: [
        { account: 'loans', amount: r.principal },
        { account: 'expense:Loan interest', amount: r.interest },
        { account: accountFor('transfer', r.account_id, accounts), amount: -(r.principal + r.interest) },
      ],
    });
  }

  return entries.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

/** The balance of every account, as debit minus credit, for entries before `until`. */
export function balances(entries: Entry[], until = Number.MAX_SAFE_INTEGER): Map<string, number> {
  const map = new Map<string, number>();
  for (const e of entries) {
    if (e.at >= until) continue;
    for (const l of e.lines) map.set(l.account, (map.get(l.account) ?? 0) + l.amount);
  }
  return map;
}

/** Sum of every line. Always zero when the books balance. */
export function trialBalance(entries: Entry[]): number {
  return entries.reduce((a, e) => a + e.lines.reduce((b, l) => b + l.amount, 0), 0);
}

export interface CashBookRow { entryId: string; at: number; memo: string; moneyIn: number; moneyOut: number; balance: number; link?: string }
export interface CashBook { opening: number; rows: CashBookRow[]; moneyIn: number; moneyOut: number; closing: number }

/**
 * Money in and out of the chosen accounts between two times, with a running balance.
 * A move between two of the chosen accounts cancels out, so it is left out.
 */
export function cashBook(entries: Entry[], accountKeys: Set<string>, from: number, to: number): CashBook {
  let opening = 0;
  const rows: CashBookRow[] = [];
  let running = 0;
  let moneyIn = 0;
  let moneyOut = 0;
  for (const e of entries) {
    const net = e.lines.filter((l) => accountKeys.has(l.account)).reduce((a, l) => a + l.amount, 0);
    if (e.at < from) {
      opening += net;
      continue;
    }
    if (e.at >= to) continue;
    if (net === 0) continue;
    if (!rows.length) running = opening;
    running += net;
    if (net > 0) moneyIn += net;
    else moneyOut -= net;
    rows.push({ entryId: e.id, at: e.at, memo: e.memo, moneyIn: Math.max(net, 0), moneyOut: Math.max(-net, 0), balance: running, link: e.link });
  }
  return { opening, rows, moneyIn, moneyOut, closing: opening + moneyIn - moneyOut };
}

export interface ProfitAndLoss {
  sales: number;
  otherIncome: number;
  cogs: number;
  grossProfit: number;
  stockLoss: number;
  expenses: { category: string; amount: number }[];
  totalExpenses: number;
  netProfit: number;
}

/** Profit for a period, straight from the ledger. */
export function profitAndLoss(entries: Entry[], from: number, to: number): ProfitAndLoss {
  const sum = new Map<string, number>();
  for (const e of entries) {
    if (e.at < from || e.at >= to) continue;
    for (const l of e.lines) {
      const t = accountType(l.account);
      if (t === 'income' || t === 'expense') sum.set(l.account, (sum.get(l.account) ?? 0) + l.amount);
    }
  }
  const sales = -(sum.get('sales') ?? 0);
  const otherIncome = -(sum.get('other_income') ?? 0);
  const cogs = sum.get('cogs') ?? 0;
  const stockLoss = sum.get('stock_loss') ?? 0;
  const expenses = [...sum.entries()]
    .filter(([k, v]) => k.startsWith('expense:') && v !== 0)
    .map(([k, v]) => ({ category: k.slice('expense:'.length), amount: v }))
    .sort((a, b) => b.amount - a.amount);
  const totalExpenses = expenses.reduce((a, x) => a + x.amount, 0);
  const grossProfit = sales - cogs;
  return { sales, otherIncome, cogs, grossProfit, stockLoss, expenses, totalExpenses, netProfit: grossProfit + otherIncome - stockLoss - totalExpenses };
}
