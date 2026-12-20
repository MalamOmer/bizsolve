/** Working out the reports: periods, sales over time, best and worst sellers, sales by staff and how old each debt is. */
import { naira } from './money';

export type RangeKind = 'today' | 'week' | 'month' | 'year' | 'day' | 'custom';

export interface Bucket { from: number; to: number; label: string }
export interface Range {
  from: number;
  /** The first moment after the period. */
  to: number;
  /** The period before, of the same kind, to compare with. */
  prevFrom: number;
  prevTo: number;
  label: string;
  prevLabel: string;
  buckets: Bucket[];
}

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function hourLabel(h: number): string {
  if (h === 0) return '12am';
  if (h === 12) return '12pm';
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

function dayBuckets(start: Date, end: Date, label: (d: Date) => string): Bucket[] {
  const out: Bucket[] = [];
  for (let d = start; d < end; d = plusDays(d, 1)) out.push({ from: d.getTime(), to: plusDays(d, 1).getTime(), label: label(d) });
  return out;
}

function hourBuckets(day: Date): Bucket[] {
  const out: Bucket[] = [];
  for (let h = 0; h < 24; h++) {
    const from = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h);
    out.push({ from: from.getTime(), to: new Date(day.getFullYear(), day.getMonth(), day.getDate(), h + 1).getTime(), label: hourLabel(h) });
  }
  return out;
}

function monthBuckets(start: Date, end: Date): Bucket[] {
  const out: Bucket[] = [];
  for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d < end; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    out.push({ from: Math.max(d.getTime(), start.getTime()), to: Math.min(new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), end.getTime()), label: MONTHS[d.getMonth()]! });
  }
  return out;
}

const dayName = (d: Date) => d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * The period a report covers. day is any moment in the chosen day; from and to are the first and last
 * days of a chosen stretch (both counted).
 */
export function rangeFor(kind: RangeKind, now = new Date(), pick: { day?: number; from?: number; to?: number } = {}): Range {
  const today = midnight(now);
  if (kind === 'today' || kind === 'day') {
    const d = kind === 'day' && pick.day != null ? midnight(new Date(pick.day)) : today;
    const prev = plusDays(d, -1);
    const isToday = d.getTime() === today.getTime();
    return {
      from: d.getTime(), to: plusDays(d, 1).getTime(), prevFrom: prev.getTime(), prevTo: d.getTime(),
      label: isToday ? 'Today' : dayName(d), prevLabel: isToday ? 'yesterday' : 'the day before',
      buckets: hourBuckets(d),
    };
  }
  if (kind === 'week') {
    const start = plusDays(today, -((today.getDay() + 6) % 7));
    return {
      from: start.getTime(), to: plusDays(start, 7).getTime(), prevFrom: plusDays(start, -7).getTime(), prevTo: start.getTime(),
      label: 'This week', prevLabel: 'last week',
      buckets: dayBuckets(start, plusDays(start, 7), (d) => WEEKDAYS[(d.getDay() + 6) % 7]!),
    };
  }
  if (kind === 'month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    const end = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    return {
      from: start.getTime(), to: end.getTime(), prevFrom: new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime(), prevTo: start.getTime(),
      label: start.toLocaleDateString('en-NG', { month: 'long', year: 'numeric' }), prevLabel: 'last month',
      buckets: dayBuckets(start, end, (d) => String(d.getDate())),
    };
  }
  if (kind === 'year') {
    const start = new Date(today.getFullYear(), 0, 1);
    const end = new Date(today.getFullYear() + 1, 0, 1);
    return {
      from: start.getTime(), to: end.getTime(), prevFrom: new Date(today.getFullYear() - 1, 0, 1).getTime(), prevTo: start.getTime(),
      label: String(today.getFullYear()), prevLabel: 'last year', buckets: monthBuckets(start, end),
    };
  }
  // A chosen stretch of days.
  let a = midnight(new Date(pick.from ?? today.getTime()));
  let b = midnight(new Date(pick.to ?? pick.from ?? today.getTime()));
  if (b < a) [a, b] = [b, a];
  const end = plusDays(b, 1);
  const days = Math.round((end.getTime() - a.getTime()) / DAY);
  return {
    from: a.getTime(), to: end.getTime(), prevFrom: plusDays(a, -days).getTime(), prevTo: a.getTime(),
    label: days === 1 ? dayName(a) : `${dayName(a)} to ${dayName(b)}`, prevLabel: `the ${days} days before`,
    buckets: days <= 62 ? dayBuckets(a, end, (d) => (days <= 7 ? WEEKDAYS[(d.getDay() + 6) % 7]! : String(d.getDate()))) : monthBuckets(a, end),
  };
}

/** How much a figure went up or down from the period before, as a whole percentage. Null when there is nothing to compare with. */
export function change(now: number, before: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / Math.abs(before)) * 100);
}

/** Sales in each part of the period, less money paid back for returns. */
export function salesOverTime(
  buckets: Bucket[],
  sales: { created_at: number; total: number }[],
  returns: { returned_on: number; refund: number }[] = [],
): number[] {
  const out = buckets.map(() => 0);
  const find = (at: number) => buckets.findIndex((b) => at >= b.from && at < b.to);
  for (const s of sales) {
    const i = find(s.created_at);
    if (i >= 0) out[i]! += s.total;
  }
  for (const r of returns) {
    const i = find(r.returned_on);
    if (i >= 0) out[i]! -= r.refund;
  }
  return out;
}

export interface Seller { id: string; name: string; qty: number; amount: number; profit: number; inStock: number }

/**
 * Best sellers by money taken, and the slowest: items with stock on the shelf that sold least or not at all.
 */
export function sellers(
  lines: { item_id: string | null; name: string; qty: number; unit_price: number; unit_cost: number }[],
  items: { id: string; name: string }[],
  stock: Map<string, number>,
  count = 5,
): { best: Seller[]; worst: Seller[] } {
  const by = new Map<string, Seller>();
  for (const l of lines) {
    const key = l.item_id ?? `name:${l.name}`;
    const s = by.get(key) ?? { id: key, name: l.name, qty: 0, amount: 0, profit: 0, inStock: l.item_id ? stock.get(l.item_id) ?? 0 : 0 };
    s.qty += l.qty;
    s.amount += Math.round(l.qty * l.unit_price);
    s.profit += Math.round(l.qty * (l.unit_price - l.unit_cost));
    by.set(key, s);
  }
  const best = [...by.values()].sort((a, b) => b.amount - a.amount).slice(0, count);
  const bestIds = new Set(best.map((s) => s.id));
  const worst = items
    .filter((i) => (stock.get(i.id) ?? 0) > 0 && !bestIds.has(i.id))
    .map((i) => by.get(i.id) ?? { id: i.id, name: i.name, qty: 0, amount: 0, profit: 0, inStock: stock.get(i.id) ?? 0 })
    .sort((a, b) => a.amount - b.amount || b.inStock - a.inStock || a.name.localeCompare(b.name))
    .slice(0, count);
  return { best, worst };
}

export interface StaffSales { userId: string | null; name: string; count: number; amount: number; profit: number }

/** Sales made by each person in the period. Sales from before names were recorded show as "Not recorded". */
export function salesByStaff(
  sales: { id: string; total: number; created_by?: string | null }[],
  lines: { sale_id: string; qty: number; unit_cost: number }[],
  names: Map<string, string>,
): StaffSales[] {
  const cost = new Map<string, number>();
  for (const l of lines) cost.set(l.sale_id, (cost.get(l.sale_id) ?? 0) + Math.round(l.qty * l.unit_cost));
  const by = new Map<string, StaffSales>();
  for (const s of sales) {
    const key = s.created_by ?? '';
    const row = by.get(key) ?? {
      userId: s.created_by ?? null,
      name: s.created_by ? names.get(s.created_by) ?? 'Someone no longer on staff' : 'Not recorded',
      count: 0, amount: 0, profit: 0,
    };
    row.count += 1;
    row.amount += s.total;
    row.profit += s.total - (cost.get(s.id) ?? 0);
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => b.amount - a.amount);
}

export const AGE_BANDS = ['Up to 30 days', '31 to 60 days', '61 to 90 days', 'Over 90 days'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export interface DebtAge { customerId: string; balance: number; since: number; days: number; band: AgeBand }

function bandOf(days: number): AgeBand {
  if (days <= 30) return AGE_BANDS[0];
  if (days <= 60) return AGE_BANDS[1];
  if (days <= 90) return AGE_BANDS[2];
  return AGE_BANDS[3];
}

/**
 * How long each customer has owed. Payments and goods returned clear the oldest debts first, so
 * "since" is the date of the oldest sale not yet fully paid.
 */
export function debtAges(
  sales: { id: string; customer_id: string | null; created_at: number; total: number; paid: number }[],
  payments: { customer_id: string; amount: number }[],
  creditReturns: { sale_id: string; refund: number }[],
  now = Date.now(),
): DebtAge[] {
  const owed = new Map<string, { at: number; amount: number }[]>();
  const credit = new Map<string, number>();
  const customerOf = new Map<string, string>();
  for (const s of sales) {
    if (!s.customer_id) continue;
    customerOf.set(s.id, s.customer_id);
    if (s.total - s.paid > 0) owed.set(s.customer_id, [...(owed.get(s.customer_id) ?? []), { at: s.created_at, amount: s.total - s.paid }]);
  }
  for (const p of payments) credit.set(p.customer_id, (credit.get(p.customer_id) ?? 0) + p.amount);
  for (const r of creditReturns) {
    const c = customerOf.get(r.sale_id);
    if (c) credit.set(c, (credit.get(c) ?? 0) + r.refund);
  }
  const out: DebtAge[] = [];
  for (const [customerId, debts] of owed) {
    let left = credit.get(customerId) ?? 0;
    const open = debts.sort((a, b) => a.at - b.at).map((d) => {
      const take = Math.min(left, d.amount);
      left -= take;
      return { at: d.at, amount: d.amount - take };
    }).filter((d) => d.amount > 0);
    if (!open.length) continue;
    const since = open[0]!.at;
    const days = Math.max(0, Math.floor((now - since) / DAY));
    out.push({ customerId, balance: open.reduce((a, d) => a + d.amount, 0), since, days, band: bandOf(days) });
  }
  return out.sort((a, b) => b.days - a.days);
}

/** Totals for each age band, in order. */
export function ageTotals(ages: DebtAge[]): { band: AgeBand; amount: number; people: number }[] {
  return AGE_BANDS.map((band) => {
    const rows = ages.filter((a) => a.band === band);
    return { band, amount: rows.reduce((x, a) => x + a.balance, 0), people: rows.length };
  });
}

/** The day's summary as a WhatsApp message for the owner or a partner. */
export function dailySummaryText(input: {
  business: string;
  day: number;
  sales: number;
  count: number;
  profit?: number;
  cash: number;
  transfer: number;
  pos: number;
  credit: number;
  expenses: number;
  debtPaid: number;
  owedToYou: number;
  lowStock: string[];
  best?: string;
}): string {
  const day = new Date(input.day).toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' });
  const lines = [
    `${input.business}: summary for ${day}`,
    '',
    `Sales: ${naira(input.sales)} (${input.count} ${input.count === 1 ? 'sale' : 'sales'})`,
  ];
  if (input.profit !== undefined) lines.push(`Profit: ${naira(input.profit)}`);
  lines.push(
    `Cash ${naira(input.cash)}, transfer ${naira(input.transfer)}, POS ${naira(input.pos)}`,
    `Sold on credit: ${naira(input.credit)}`,
    `Old debts paid: ${naira(input.debtPaid)}`,
    `Expenses: ${naira(input.expenses)}`,
    `Customers owe in total: ${naira(input.owedToYou)}`,
  );
  if (input.best) lines.push(`Best seller: ${input.best}`);
  if (input.lowStock.length) {
    const more = input.lowStock.length > 5 ? ` and ${input.lowStock.length - 5} more` : '';
    lines.push(`Running low: ${input.lowStock.slice(0, 5).join(', ')}${more}`);
  }
  lines.push('', 'Sent from Kirgasolve');
  return lines.join('\n');
}
