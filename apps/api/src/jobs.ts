import type { Db } from './db.js';
import { effectivePlan, featuresOf, planOf } from './plans.js';
import { pushToManagers, type Pusher } from './push.js';
import { normalisePhone } from './routes/auth.js';
import { dayKey, dayStart, sendLogged, textsThisMonth, type SmsSender } from './sms.js';
import { withTenant } from './tenant.js';

/**
 * The two daily jobs. Vercel calls them on a schedule (vercel.json, "crons").
 *   morning, 9 AM Lagos: invoice reminders texted to customers (when the owner switched that on), and a
 *            notification to the owner and managers about low stock, reminders due and money owed.
 *   evening, 8 PM Lagos: the day's summary as a notification, and as a text when the owner switched that on.
 * Each business is done at most once a day per job (job_runs), so a repeated call sends nothing twice.
 */
export interface JobDeps {
  db: Db;
  sms: SmsSender;
  pusher: Pusher;
  /** The web address of the app, for links in texts. */
  appUrl: string;
  now?: number;
}

export interface JobReport {
  businesses: number;
  pushed: number;
  texted: number;
}

const naira = (kobo: number) => 'N' + Math.round(kobo / 100).toLocaleString('en-NG');
const shortDate = (ms: number) => new Date(ms + 3_600_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

interface Biz {
  id: string;
  name: string;
  plan: string;
  plan_until: string | null;
  auto_reminders: boolean;
  summary_sms: boolean;
  weekly_summary?: boolean;
}

async function businesses(db: Db): Promise<Biz[]> {
  const { rows } = await db.query<Biz>('SELECT id, name, plan, plan_until, auto_reminders, summary_sms, weekly_summary FROM businesses WHERE suspended_at IS NULL ORDER BY created_at');
  return rows;
}

/** True the first time a business and job are claimed for the day. */
async function claim(db: Db, businessId: string, job: string, now: number): Promise<boolean> {
  const { rows } = await db.query(
    'INSERT INTO job_runs (business_id, job, day, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING 1',
    [businessId, job, dayKey(now), now],
  );
  return rows.length > 0;
}

/** Money customers still owe, how many owe, and items at or under their warning level. */
async function standing(tx: Db) {
  const owed = await tx.query<{ owed: string; customers: string }>(
    `WITH s AS (
       SELECT customer_id, total - paid AS due FROM sales
        WHERE NOT deleted AND cancelled_at IS NULL AND customer_id IS NOT NULL AND total > paid
     ), per AS (
       SELECT c.id,
              COALESCE((SELECT SUM(due) FROM s WHERE s.customer_id = c.id), 0)
            - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.customer_id = c.id AND NOT p.deleted), 0)
            - COALESCE((SELECT SUM(r.refund) FROM sale_returns r JOIN sales x ON x.id = r.sale_id
                         WHERE x.customer_id = c.id AND NOT r.deleted AND r.method = 'credit'), 0) AS balance
         FROM customers c WHERE NOT c.deleted
     )
     SELECT COALESCE(SUM(balance) FILTER (WHERE balance > 0), 0) AS owed, COUNT(*) FILTER (WHERE balance > 0) AS customers FROM per`,
  );
  const low = await tx.query<{ n: string }>(
    `SELECT COUNT(*) AS n FROM items i
      WHERE NOT i.deleted AND NOT i.archived
        AND COALESCE((SELECT SUM(qty_change) FROM stock_moves m WHERE m.item_id = i.id AND NOT m.deleted), 0) <= i.low_stock_at`,
  );
  return { owed: Number(owed.rows[0]?.owed ?? 0), owing: Number(owed.rows[0]?.customers ?? 0), low: Number(low.rows[0]?.n ?? 0) };
}

interface DueInvoice {
  id: string;
  number: string;
  due_on: number | null;
  balance: number;
  customer: string;
  phone: string;
}

/** Sent invoices whose reminder date has come and that still have money to pay. */
async function dueInvoices(tx: Db, endOfToday: number): Promise<DueInvoice[]> {
  const { rows } = await tx.query<{ id: string; number: string; due_on: string | null; total: string; paid: string; customer: string | null; phone: string | null }>(
    `SELECT i.id, i.number, i.due_on, i.total, c.name AS customer, c.phone,
            COALESCE((SELECT paid FROM sales WHERE id = i.sale_id AND NOT deleted AND cancelled_at IS NULL), 0)
          + COALESCE((SELECT SUM(amount) FROM payments WHERE sale_id = i.sale_id AND NOT deleted), 0)
          + COALESCE((SELECT SUM(refund) FROM sale_returns WHERE sale_id = i.sale_id AND NOT deleted AND method = 'credit'), 0) AS paid
       FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
      WHERE i.kind = 'invoice' AND i.status = 'sent' AND NOT i.deleted AND i.sale_id IS NOT NULL
        AND i.remind_on IS NOT NULL AND i.remind_on < $1`,
    [endOfToday],
  );
  return rows
    .map((r) => ({ id: r.id, number: r.number, due_on: r.due_on == null ? null : Number(r.due_on), balance: Number(r.total) - Number(r.paid), customer: r.customer ?? '', phone: r.phone ?? '' }))
    .filter((r) => r.balance > 0);
}

/** Hour of the day in Lagos. A job called too early does nothing, so an early call cannot use up the day's run. */
const lagosHour = (ms: number) => new Date(ms + 3_600_000).getUTCHours();

export async function morningJob(deps: JobDeps): Promise<JobReport> {
  const { db, sms, pusher } = deps;
  const now = deps.now ?? Date.now();
  if (lagosHour(now) < 7) return { businesses: 0, pushed: 0, texted: 0 };
  const end = dayStart(now) + 86_400_000;
  const report: JobReport = { businesses: 0, pushed: 0, texted: 0 };
  for (const b of await businesses(db)) {
    if (!(await claim(db, b.id, 'morning', now))) continue;
    report.businesses++;
    const plan = effectivePlan(b);
    const has = new Set<string>(featuresOf(plan));
    const { st, due } = await withTenant(db, b.id, async (tx) => ({
      st: await standing(tx),
      due: has.has('invoices') ? await dueInvoices(tx, end) : [],
    }));

    // Texts to customers, only when the owner switched them on and the plan has texts left this month.
    let texted = 0;
    if (b.auto_reminders && has.has('invoices') && sms.ready && due.length) {
      let left = planOf(plan).texts - (await textsThisMonth(db, b.id, now));
      for (const inv of due) {
        if (left <= 0) break;
        const to = normalisePhone(inv.phone);
        if (!to) continue;
        const recent = await db.query("SELECT 1 FROM sms_log WHERE kind = 'reminder' AND ref_id = $1 AND ok AND created_at > $2", [inv.id, now - 3 * 86_400_000]);
        if (recent.rows.length) continue;
        const text =
          `Hello ${inv.customer || 'there'}, a reminder from ${b.name}: invoice ${inv.number} has ${naira(inv.balance)} left to pay` +
          (inv.due_on ? `, due ${shortDate(inv.due_on)}` : '') +
          `. See it here: ${deps.appUrl}/i/${b.id}/${inv.id} Thank you.`;
        if (await sendLogged(db, sms, { businessId: b.id, kind: 'reminder', refId: inv.id, to, text })) {
          texted++;
          left--;
          await withTenant(db, b.id, (tx) => tx.query("UPDATE invoices SET reminded_at = $2, server_seq = nextval('sync_seq') WHERE id = $1", [inv.id, now]));
        }
      }
    }
    report.texted += texted;

    const lines: string[] = [];
    if (has.has('low_stock_alerts') && st.low) lines.push(st.low === 1 ? '1 item is running low.' : `${st.low} items are running low.`);
    if (due.length) {
      const waiting = due.length - texted;
      if (texted) lines.push(texted === 1 ? 'I texted 1 payment reminder.' : `I texted ${texted} payment reminders.`);
      if (waiting > 0) lines.push(waiting === 1 ? '1 invoice is due a reminder.' : `${waiting} invoices are due a reminder.`);
    }
    if (st.owed > 0) lines.push(`${st.owing === 1 ? '1 customer owes' : `${st.owing} customers owe`} you ${naira(st.owed)}.`);
    if (lines.length) {
      report.pushed += await pushToManagers(db, pusher, b.id, { title: `Good morning, ${b.name}`, body: lines.join(' '), url: due.length ? '/invoices' : st.low ? '/stock' : '/debts', tag: 'morning' });
    }
  }
  return report;
}

export async function eveningJob(deps: JobDeps): Promise<JobReport> {
  const { db, sms, pusher } = deps;
  const now = deps.now ?? Date.now();
  if (lagosHour(now) < 18) return { businesses: 0, pushed: 0, texted: 0 };
  const start = dayStart(now);
  const report: JobReport = { businesses: 0, pushed: 0, texted: 0 };
  for (const b of await businesses(db)) {
    const plan = effectivePlan(b);
    if (!featuresOf(plan).includes('daily_summary')) continue;
    if (!(await claim(db, b.id, 'evening', now))) continue;
    report.businesses++;
    const day = await withTenant(db, b.id, async (tx) => {
      const sales = await tx.query<{ n: string; total: string; paid: string }>(
        `SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(paid), 0) AS paid FROM sales
          WHERE NOT deleted AND cancelled_at IS NULL AND created_at >= $1 AND created_at < $2`,
        [start, start + 86_400_000],
      );
      const pays = await tx.query<{ amount: string }>(
        'SELECT COALESCE(SUM(amount), 0) AS amount FROM payments WHERE NOT deleted AND created_at >= $1 AND created_at < $2',
        [start, start + 86_400_000],
      );
      const spent = await tx.query<{ amount: string }>(
        'SELECT COALESCE(SUM(amount), 0) AS amount FROM expenses WHERE NOT deleted AND spent_on >= $1 AND spent_on < $2',
        [start, start + 86_400_000],
      );
      const s = sales.rows[0]!;
      return {
        count: Number(s.n),
        sales: Number(s.total),
        collected: Number(s.paid) + Number(pays.rows[0]?.amount ?? 0),
        credit: Number(s.total) - Number(s.paid),
        spent: Number(spent.rows[0]?.amount ?? 0),
        ...(await standing(tx)),
      };
    });
    const parts = [
      day.count ? `Sales ${naira(day.sales)} (${day.count}).` : 'No sales today.',
      `Money in ${naira(day.collected)}.`,
      day.credit > 0 ? `On credit ${naira(day.credit)}.` : '',
      day.spent > 0 ? `Spent ${naira(day.spent)}.` : '',
      day.owed > 0 ? `Owed to you ${naira(day.owed)}.` : '',
      day.low ? `${day.low} low on stock.` : '',
    ].filter(Boolean);
    const body = parts.join(' ');
    report.pushed += await pushToManagers(db, pusher, b.id, { title: `Today at ${b.name}`, body, url: '/reports', tag: 'summary' });

    // On Sunday evening, the week in one line for owners who asked for it.
    if (b.weekly_summary && new Date(now + 3_600_000).getUTCDay() === 0 && (await claim(db, b.id, 'weekly', now))) {
      const week = await withTenant(db, b.id, async (tx) => {
        const from = start - 6 * 86_400_000;
        const r = await tx.query<{ n: string; total: string; cost: string }>(
          `SELECT COUNT(*) AS n, COALESCE(SUM(s.total), 0) AS total,
                  COALESCE((SELECT SUM(i.qty * i.unit_cost) FROM sale_items i JOIN sales x ON x.id = i.sale_id
                             WHERE NOT x.deleted AND x.cancelled_at IS NULL AND NOT i.deleted AND x.created_at >= $1 AND x.created_at < $2), 0) AS cost
             FROM sales s WHERE NOT s.deleted AND s.cancelled_at IS NULL AND s.created_at >= $1 AND s.created_at < $2`,
          [from, start + 86_400_000],
        );
        const spent = await tx.query<{ amount: string }>('SELECT COALESCE(SUM(amount), 0) AS amount FROM expenses WHERE NOT deleted AND spent_on >= $1 AND spent_on < $2', [from, start + 86_400_000]);
        const x = r.rows[0]!;
        const sold = Number(x.total);
        return { count: Number(x.n), sold, profit: sold - Math.round(Number(x.cost)) - Number(spent.rows[0]?.amount ?? 0) };
      });
      const line = week.count ? `This week: ${week.count} sales, ${naira(week.sold)}. Profit after expenses ${naira(week.profit)}.` : 'No sales this week.';
      report.pushed += await pushToManagers(db, pusher, b.id, { title: `Your week at ${b.name}`, body: line, url: '/reports', tag: 'weekly' });
    }

    if (b.summary_sms && sms.ready && planOf(plan).texts - (await textsThisMonth(db, b.id, now)) > 0) {
      const owner = (await db.query<{ phone: string }>("SELECT phone FROM users WHERE business_id = $1 AND role = 'owner' AND active LIMIT 1", [b.id])).rows[0];
      if (owner && (await sendLogged(db, sms, { businessId: b.id, kind: 'summary', to: owner.phone, text: `${b.name}, ${shortDate(now)}: ${body}` }))) report.texted++;
    }
  }
  return report;
}
