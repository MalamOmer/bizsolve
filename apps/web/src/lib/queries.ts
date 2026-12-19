import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item, type MoneyAccount } from './db';
import { buildJournal, type Entry } from './ledger';

const live = <T>(rows: T[]) => rows.filter((r: any) => !r.deleted);

/** Current stock for every item, worked out from its stock moves. */
export function useStock(): Map<string, number> | undefined {
  return useLiveQuery(async () => {
    const map = new Map<string, number>();
    for (const m of live(await db.stock_moves.toArray())) map.set(m.item_id, (map.get(m.item_id) ?? 0) + m.qty_change);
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
    for (const s of live(await db.sales.toArray())) {
      if (s.customer_id) map.set(s.customer_id, (map.get(s.customer_id) ?? 0) + (s.total - s.paid));
    }
    for (const p of live(await db.payments.toArray())) map.set(p.customer_id, (map.get(p.customer_id) ?? 0) - p.amount);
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
  byMethod: Record<string, number>;
  debtPaid: number;
  topItems: { name: string; qty: number; amount: number }[];
}

export function useSummary(from: number, to = Number.MAX_SAFE_INTEGER): Summary | undefined {
  return useLiveQuery(async () => {
    const sales = live(await db.sales.where('created_at').between(from, to, true, false).toArray());
    const saleIds = new Set(sales.map((s) => s.id));
    const lines = live(await db.sale_items.where('created_at').between(from, to, true, false).toArray()).filter((l) => saleIds.has(l.sale_id));
    const expenses = live(await db.expenses.where('spent_on').between(from, to, true, false).toArray());
    const payments = live(await db.payments.where('created_at').between(from, to, true, false).toArray());

    const byMethod: Record<string, number> = { cash: 0, transfer: 0, pos: 0, credit: 0 };
    for (const s of sales) {
      if (s.payment_method === 'credit') {
        byMethod.cash += s.paid; // part paid at the counter
        byMethod.credit += s.total - s.paid;
      } else byMethod[s.payment_method] += s.paid;
    }
    for (const p of payments) byMethod[p.method] += p.amount;

    const top = new Map<string, { name: string; qty: number; amount: number }>();
    for (const l of lines) {
      const key = l.item_id ?? l.name;
      const t = top.get(key) ?? { name: l.name, qty: 0, amount: 0 };
      t.qty += l.qty;
      t.amount += Math.round(l.qty * l.unit_price);
      top.set(key, t);
    }

    const total = sales.reduce((a, s) => a + s.total, 0);
    const cost = lines.reduce((a, l) => a + Math.round(l.qty * l.unit_cost), 0);
    const spent = expenses.reduce((a, e) => a + e.amount, 0);
    return {
      sales: total,
      cost,
      expenses: spent,
      grossProfit: total - cost,
      netProfit: total - cost - spent,
      count: sales.length,
      byMethod,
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
      customers: await db.customers.toArray(),
    }),
  );
}
