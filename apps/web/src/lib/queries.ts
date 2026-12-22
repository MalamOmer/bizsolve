import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item, type MoneyAccount } from './db';
import { buildJournal, liveSales, type Entry } from './ledger';

const live = <T>(rows: T[]) => rows.filter((r: any) => !r.deleted);

/** Current stock for every item, worked out from its stock moves. */
export function useStock(): Map<string, number> | undefined {
  return useLiveQuery(async () => {
    const map = new Map<string, number>();
    // Goods from a cancelled sale are back on the shelf.
    const cancelled = new Set((await db.sales.toArray()).filter((s) => s.cancelled_at).map((s) => s.id));
    for (const m of live(await db.stock_moves.toArray())) {
      if (m.sale_id && cancelled.has(m.sale_id)) continue;
      map.set(m.item_id, (map.get(m.item_id) ?? 0) + m.qty_change);
    }
    return map;
  });
}

export function useItems(): Item[] | undefined {
  return useLiveQuery(async () => live(await db.items.orderBy('name').toArray()).filter((i) => !i.archived));
}

/** What each customer owes: credit sales not yet paid, minus repayments. */
export function useBalances(): Map<string, number> | undefined {
  return useLiveQuery(async () => {
    const map = new Map<string, number>();
    const sales = liveSales(await db.sales.toArray());
    const byId = new Map(sales.map((s) => [s.id, s]));
    for (const s of sales) {
      if (s.customer_id) map.set(s.customer_id, (map.get(s.customer_id) ?? 0) + (s.total - s.paid));
    }
    for (const p of live(await db.payments.toArray())) map.set(p.customer_id, (map.get(p.customer_id) ?? 0) - p.amount);
    // Goods returned against a debt come off what the customer owes.
    for (const r of live(await db.sale_returns.toArray())) {
      const s = byId.get(r.sale_id);
      if (r.method === 'credit' && s?.customer_id) map.set(s.customer_id, (map.get(s.customer_id) ?? 0) - r.refund);
    }
    // Credit notes come off what the customer owes. A balance below zero is credit the customer can spend.
    for (const c of live(await db.credit_notes.toArray())) map.set(c.customer_id, (map.get(c.customer_id) ?? 0) - c.amount);
    return map;
  });
}

export interface Summary {
  sales: number;
  cost: number;
  expenses: number;
  grossProfit: number;
  netProfit: number;
  count: number;
  /** Money paid back or taken off debts for goods returned. Already taken off sales. */
  returns: number;
  byMethod: Record<string, number>;
  byChannel: Record<string, number>;
  debtPaid: number;
  topItems: { name: string; qty: number; amount: number }[];
}

export function useSummary(from: number, to = Number.MAX_SAFE_INTEGER): Summary | undefined {
  return useLiveQuery(async () => {
    const sales = liveSales(await db.sales.where('created_at').between(from, to, true, false).toArray());
    const saleIds = new Set(sales.map((s) => s.id));
    const returns = live(await db.sale_returns.where('returned_on').between(from, to, true, false).toArray());
    const returnMoves = live(await db.stock_moves.where('created_at').between(from, to, true, false).toArray()).filter((m) => m.reason === 'return' && m.sale_id);
    const returnLines = returnMoves.length ? live(await db.sale_items.where('sale_id').anyOf([...new Set(returnMoves.map((m) => m.sale_id!))]).toArray()) : [];
    const lines = live(await db.sale_items.where('created_at').between(from, to, true, false).toArray()).filter((l) => saleIds.has(l.sale_id));
    const expenses = live(await db.expenses.where('spent_on').between(from, to, true, false).toArray());
    const payments = live(await db.payments.where('created_at').between(from, to, true, false).toArray());

    const byMethod: Record<string, number> = { cash: 0, transfer: 0, pos: 0, ussd: 0, credit: 0 };
    const byChannel: Record<string, number> = {};
    for (const s of sales) {
      byChannel[s.channel ?? 'shop'] = (byChannel[s.channel ?? 'shop'] ?? 0) + s.total;
      if (s.payment_method === 'split' && s.parts?.length) {
        for (const p of s.parts) byMethod[p.method] += p.amount;
      } else if (s.payment_method === 'credit' || s.payment_method === 'split') {
        byMethod.cash += s.paid; // part paid at the counter
        byMethod.credit += s.total - s.paid;
      } else byMethod[s.payment_method] += s.paid;
    }
    for (const p of payments) byMethod[p.method] += p.amount;
    for (const r of returns) byMethod[r.method] -= r.refund;
    const refunded = returns.reduce((a, r) => a + r.refund, 0);
    // Goods back on the shelf at what they cost when sold.
    const costBack = returnMoves.reduce((a, m) => {
      const line = returnLines.find((l) => l.sale_id === m.sale_id && l.item_id === m.item_id);
      return a + Math.round(m.qty_change * (line?.unit_cost ?? 0));
    }, 0);

    const top = new Map<string, { name: string; qty: number; amount: number }>();
    for (const l of lines) {
      const key = l.item_id ?? l.name;
      const t = top.get(key) ?? { name: l.name, qty: 0, amount: 0 };
      t.qty += l.qty;
      t.amount += Math.round(l.qty * l.unit_price);
      top.set(key, t);
    }

    const total = sales.reduce((a, s) => a + s.total, 0) - refunded;
    const cost = lines.reduce((a, l) => a + Math.round(l.qty * l.unit_cost), 0) - costBack;
    const spent = expenses.reduce((a, e) => a + e.amount, 0);
    return {
      sales: total,
      cost,
      expenses: spent,
      grossProfit: total - cost,
      netProfit: total - cost - spent,
      count: sales.length,
      returns: refunded,
      byMethod,
      byChannel,
      debtPaid: payments.reduce((a, p) => a + p.amount, 0),
      topItems: [...top.values()].sort((a, b) => b.amount - a.amount).slice(0, 5),
    };
  }, [from, to]);
}

export function usePendingCount(): number | undefined {
  return useLiveQuery(() => db.outbox.count());
}

/** Money accounts that are still in use, oldest first. */
export function useMoneyAccounts(): MoneyAccount[] | undefined {
  return useLiveQuery(async () => live(await db.money_accounts.toArray()).filter((a) => !a.archived).sort((a, b) => a.created_at - b.created_at));
}

/** The full ledger, worked out from every record on the phone. */
export function useJournal(): Entry[] | undefined {
  return useLiveQuery(async () =>
    buildJournal({
      moneyAccounts: await db.money_accounts.toArray(),
      sales: await db.sales.toArray(),
      saleItems: await db.sale_items.toArray(),
      payments: await db.payments.toArray(),
      expenses: await db.expenses.toArray(),
      stockMoves: await db.stock_moves.toArray(),
      items: await db.items.toArray(),
      moneyMoves: await db.money_moves.toArray(),
      saleReturns: await db.sale_returns.toArray(),
      suppliers: await db.suppliers.toArray(),
      purchases: await db.purchases.toArray(),
      supplierPayments: await db.supplier_payments.toArray(),
      customers: await db.customers.toArray(),
      drawerMoves: await db.drawer_moves.toArray(),
      creditNotes: await db.credit_notes.toArray(),
      purchaseReturns: await db.purchase_returns.toArray(),
      payslips: await db.payslips.toArray(),
      salaryAdvances: await db.salary_advances.toArray(),
      loans: await db.loans.toArray(),
      loanRepayments: await db.loan_repayments.toArray(),
    }),
  );
}

/** What the business owes each supplier: what it already owed, plus goods bought and not paid for, minus payments. */
export function useSupplierBalances(): Map<string, number> | undefined {
  return useLiveQuery(async () => {
    const map = new Map<string, number>();
    for (const s of live(await db.suppliers.toArray())) map.set(s.id, s.opening_balance);
    for (const p of live(await db.purchases.toArray())) {
      if (p.supplier_id) map.set(p.supplier_id, (map.get(p.supplier_id) ?? 0) + p.total - p.paid);
    }
    for (const p of live(await db.supplier_payments.toArray())) map.set(p.supplier_id, (map.get(p.supplier_id) ?? 0) - p.amount);
    for (const r of live(await db.purchase_returns.toArray())) map.set(r.supplier_id, (map.get(r.supplier_id) ?? 0) - r.amount);
    return map;
  });
}

export function useSuppliers() {
  return useLiveQuery(async () => live(await db.suppliers.orderBy('name').toArray()));
}
