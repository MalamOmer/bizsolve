import { naira } from './money';

/** One thing the owner or staff should know about now. The id stays the same while the matter is the same, so it is shown once. */
export interface Alert { id: string; tone: 'bad' | 'warn' | 'info'; title: string; body: string; link: string }

export interface AlertInput {
  now: number;
  lowStock?: { id: string; name: string; qty: number }[];
  invoices?: { id: string; number: string; customer: string; state: string; balance: number; remind: boolean }[];
  debts?: { customerId: string; name: string; days: number; balance: number }[];
  /** Changes on this phone not yet sent to the cloud, and when the oldest was made. */
  pending?: { count: number; oldest: number | null };
  /** Evening hour (0 to 23) to suggest sending the day's summary; null when not wanted or not on the plan. */
  summaryHour?: number | null;
  todaySales?: number;
  /** Stock batches with an expiry date, and how many are left in each. */
  batches?: { id: string; item: string; batch: string; qty: number; expires: number }[];
  /** Business documents with a date they run out. */
  documents?: { id: string; name: string; expires: number }[];
  /** Orders from the shop page not yet accepted. */
  newOrders?: number;
}

const DAY = 86_400_000;
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const list = (names: string[], max = 3) => (names.length > max ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', '));

export function buildAlerts(input: AlertInput): Alert[] {
  const { now } = input;
  const today = dayKey(now);
  const out: Alert[] = [];

  const outOf = (input.lowStock ?? []).filter((i) => i.qty <= 0);
  const low = (input.lowStock ?? []).filter((i) => i.qty > 0);
  if (outOf.length) out.push({
    id: `out:${today}:${outOf.length}`, tone: 'bad', link: '/stock',
    title: `${outOf.length} item${outOf.length === 1 ? ' is' : 's are'} finished`, body: `${list(outOf.map((i) => i.name))}. Restock before customers ask.`,
  });
  if (low.length) out.push({
    id: `low:${today}:${low.length}`, tone: 'warn', link: '/stock',
    title: `${low.length} item${low.length === 1 ? ' is' : 's are'} running low`, body: list(low.map((i) => `${i.name} (${i.qty} left)`)),
  });

  for (const inv of input.invoices ?? []) {
    if (inv.state === 'overdue') out.push({
      id: `inv-overdue:${inv.id}`, tone: 'bad', link: `/invoices/${inv.id}`,
      title: `Invoice ${inv.number} is past its pay-by date`, body: `${inv.customer} still owes ${naira(inv.balance)}.`,
    });
    else if (inv.remind) out.push({
      id: `inv-remind:${inv.id}:${today}`, tone: 'warn', link: `/invoices/${inv.id}`,
      title: `Remind ${inv.customer} about invoice ${inv.number}`, body: `${naira(inv.balance)} is due. One tap sends the reminder on WhatsApp.`,
    });
  }

  // A customer is raised once as each month of owing passes: at 30, 60 and 90 days.
  for (const d of input.debts ?? []) {
    const mark = d.days > 90 ? 90 : d.days > 60 ? 60 : d.days > 30 ? 30 : 0;
    if (!mark || d.balance <= 0) continue;
    out.push({
      id: `debt:${d.customerId}:${mark}`, tone: mark >= 90 ? 'bad' : 'warn', link: `/debts/${d.customerId}`,
      title: `${d.name} has owed you for over ${mark} days`, body: `${naira(d.balance)} is still unpaid.`,
    });
  }

  // Goods that expire within two weeks, raised once a week until sold or cleared.
  const week = Math.floor(now / (7 * DAY));
  const expiring = (input.batches ?? []).filter((b) => b.qty > 0 && b.expires - now <= 14 * DAY);
  const gone = expiring.filter((b) => b.expires < now);
  const soon = expiring.filter((b) => b.expires >= now);
  if (gone.length) out.push({
    id: `expired:${week}:${gone.length}`, tone: 'bad', link: '/stock/expiry',
    title: `${gone.length} batch${gone.length === 1 ? ' has' : 'es have'} expired`, body: `${list(gone.map((b) => b.item))}. Take them off the shelf.`,
  });
  if (soon.length) out.push({
    id: `expiring:${week}:${soon.length}`, tone: 'warn', link: '/stock/expiry',
    title: `${soon.length} batch${soon.length === 1 ? ' expires' : 'es expire'} within two weeks`, body: `${list(soon.map((b) => b.item))}. Sell them first or give a discount.`,
  });

  // A document is raised at 30 days, 7 days and once it has run out.
  for (const d of input.documents ?? []) {
    const left = Math.ceil((d.expires - now) / DAY);
    const mark = left < 0 ? 'over' : left <= 7 ? '7' : left <= 30 ? '30' : '';
    if (!mark) continue;
    out.push({
      id: `doc:${d.id}:${mark}`, tone: mark === 'over' ? 'bad' : 'warn', link: '/documents',
      title: mark === 'over' ? `${d.name} has run out` : `${d.name} runs out in ${left} day${left === 1 ? '' : 's'}`, body: 'Renew it so the business stays in good standing.',
    });
  }

  if ((input.newOrders ?? 0) > 0) out.push({
    id: `orders:${today}:${input.newOrders}`, tone: 'warn', link: '/online-orders',
    title: `${input.newOrders} new online order${input.newOrders === 1 ? '' : 's'}`, body: 'Accept or decline each one so the customer knows.',
  });

  const p = input.pending;
  if (p && p.count > 0 && p.oldest != null && now - p.oldest > DAY) out.push({
    id: `sync:${today}`, tone: 'warn', link: '/more',
    title: `${p.count} change${p.count === 1 ? ' is' : 's are'} only on this phone`, body: 'Open Kirgasolve with network so your records are kept safe in the cloud.',
  });

  if (input.summaryHour != null && new Date(now).getHours() >= input.summaryHour && (input.todaySales ?? 0) > 0) out.push({
    id: `summary:${today}`, tone: 'info', link: '/reports',
    title: "Today's summary is ready", body: `You sold ${naira(input.todaySales ?? 0)} today. Send the summary on WhatsApp from Reports.`,
  });

  const order = { bad: 0, warn: 1, info: 2 } as const;
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** Alerts not yet shown as a phone notification. */
export function toNotify(alerts: Alert[], notified: readonly string[]): Alert[] {
  const done = new Set(notified);
  return alerts.filter((a) => !done.has(a.id));
}
