/** Downloading the business's own records as spreadsheet files (CSV), on every plan. */
import { db } from './db';
import { toCsv } from './csv';
import { liveSales } from './ledger';

export type ExportKind = 'sales' | 'sale_lines' | 'expenses' | 'customers' | 'payments' | 'stock';

export const EXPORTS: [ExportKind, string][] = [
  ['sales', 'Sales'],
  ['sale_lines', 'Items sold'],
  ['expenses', 'Expenses'],
  ['customers', 'Customers and what they owe'],
  ['payments', 'Debt payments'],
  ['stock', 'Stock moves'],
];

const naira = (kobo: number) => (kobo / 100).toFixed(2);
const when = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const live = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);

/** The rows of one file, header first. canSeeCost leaves cost columns out for cashiers. */
export async function exportRows(kind: ExportKind, canSeeCost: boolean): Promise<(string | number)[][]> {
  const customers = new Map(live(await db.customers.toArray()).map((c) => [c.id, c.name]));
  if (kind === 'sales') {
    const sales = (await db.sales.orderBy('created_at').toArray()).filter((s) => !s.deleted);
    return [
      ['date', 'receipt', 'customer', 'total', 'paid', 'owing', 'discount', 'payment', 'channel', 'cancelled', 'note'],
      ...sales.map((s) => [
        when(s.created_at), s.receipt_no, s.customer_id ? customers.get(s.customer_id) ?? '' : '', naira(s.total), naira(s.paid),
        naira(Math.max(s.total - s.paid, 0)), naira(s.discount ?? 0), s.payment_method, s.channel ?? 'shop', s.cancelled_at ? 'yes' : '', s.note,
      ]),
    ];
  }
  if (kind === 'sale_lines') {
    const sales = new Map(liveSales(await db.sales.toArray()).map((s) => [s.id, s]));
    const lines = live(await db.sale_items.toArray()).filter((l) => sales.has(l.sale_id)).sort((a, b) => a.created_at - b.created_at);
    const head = ['date', 'receipt', 'item', 'qty', 'price', 'amount'];
    return [
      canSeeCost ? [...head, 'cost', 'profit'] : head,
      ...lines.map((l) => {
        const row: (string | number)[] = [when(l.created_at), sales.get(l.sale_id)!.receipt_no, l.name, l.qty, naira(l.unit_price), naira(Math.round(l.qty * l.unit_price))];
        return canSeeCost ? [...row, naira(l.unit_cost), naira(Math.round(l.qty * (l.unit_price - l.unit_cost)))] : row;
      }),
    ];
  }
  if (kind === 'expenses') {
    const rows = live(await db.expenses.toArray()).sort((a, b) => a.spent_on - b.spent_on);
    return [['date', 'type', 'amount', 'paid by', 'note'], ...rows.map((e) => [when(e.spent_on), e.category, naira(e.amount), e.method, e.note])];
  }
  if (kind === 'customers') {
    const owed = new Map<string, number>();
    const sales = liveSales(await db.sales.toArray());
    const byId = new Map(sales.map((s) => [s.id, s]));
    for (const s of sales) if (s.customer_id) owed.set(s.customer_id, (owed.get(s.customer_id) ?? 0) + s.total - s.paid);
    for (const p of live(await db.payments.toArray())) owed.set(p.customer_id, (owed.get(p.customer_id) ?? 0) - p.amount);
    for (const r of live(await db.sale_returns.toArray())) {
      const c = byId.get(r.sale_id)?.customer_id;
      if (r.method === 'credit' && c) owed.set(c, (owed.get(c) ?? 0) - r.refund);
    }
    const rows = live(await db.customers.toArray()).sort((a, b) => a.name.localeCompare(b.name));
    return [['name', 'phone', 'email', 'address', 'owes', 'note'], ...rows.map((c) => [c.name, c.phone, c.email ?? '', c.address ?? '', naira(owed.get(c.id) ?? 0), c.note])];
  }
  if (kind === 'payments') {
    const rows = live(await db.payments.toArray()).sort((a, b) => a.created_at - b.created_at);
    return [['date', 'customer', 'amount', 'paid by', 'note'], ...rows.map((p) => [when(p.created_at), customers.get(p.customer_id) ?? '', naira(p.amount), p.method, p.note])];
  }
  const items = new Map((await db.items.toArray()).map((i) => [i.id, i.name]));
  const moves = live(await db.stock_moves.toArray()).sort((a, b) => a.created_at - b.created_at);
  return [['date', 'item', 'change', 'reason', 'note'], ...moves.map((m) => [when(m.created_at), items.get(m.item_id) ?? '', m.qty_change, m.reason, m.note ?? ''])];
}

/** Saves the rows as a CSV file that opens in Excel and Google Sheets. */
export function downloadCsv(name: string, rows: (string | number)[][]): void {
  const blob = new Blob(['\uFEFF' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kirgasolve-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
