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
