import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart, Choice, Page, Stat } from '../components';
import { api } from '../lib/api';
import { db } from '../lib/db';
import { fromDateInput, shortDate, toDateInput } from '../lib/dates';
import { naira } from '../lib/money';
import { liveSales, profitAndLoss } from '../lib/ledger';
import { planFor } from '../lib/plans';
import { useBalances, useItems, useJournal, useStock, useSummary } from '../lib/queries';
import { ageTotals, change, dailySummaryText, debtAges, rangeFor, salesByStaff, salesOverTime, sellers, type RangeKind } from '../lib/reports';
import { can, has, loadSession } from '../lib/session';
import { t } from '../lib/i18n';

const CHANNEL: Record<string, string> = { shop: 'Shop', whatsapp: 'WhatsApp', instagram: 'Instagram', phone: 'Phone call', market: 'Market', other: 'Other' };
const live = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);
type Tab = 'today' | 'week' | 'month' | 'year' | 'pick';

/** "Up 12% on last week", or nothing when there is nothing to compare with. */
function Compare({ now, before, label }: { now: number; before: number; label: string }) {
  const c = change(now, before);
  if (c === null) return null;
  if (c === 0) return <small className="muted">Same as {label}</small>;
  return <small className={c > 0 ? 'good' : 'bad'}>{c > 0 ? 'Up' : 'Down'} {Math.abs(c)}% on {label}</small>;
}

/** For a single day, leaves out the quiet hours at either end so the bars are wide enough to read. */
function trim(values: number[], labels: string[], byHour: boolean) {
  if (!byHour) return { values, labels };
  const first = values.findIndex((v) => v !== 0);
  if (first < 0) return { values: values.slice(7, 21), labels: labels.slice(7, 21) };
  let last = values.length - 1;
  while (values[last] === 0) last--;
  const a = Math.min(first, 7);
  const b = Math.max(last, 20);
  return { values: values.slice(a, b + 1), labels: labels.slice(a, b + 1) };
}

export function Reports() {
  const session = loadSession();
  const full = has('full_reports');
  const [kind, setKind] = useState<RangeKind>('today');
  const [day, setDay] = useState(toDateInput(Date.now()));
  const [from, setFrom] = useState(toDateInput(Date.now() - 6 * 86_400_000));
  const [to, setTo] = useState(toDateInput(Date.now()));
  const range = useMemo(
    () => rangeFor(kind, new Date(), { day: fromDateInput(day) ?? undefined, from: fromDateInput(from) ?? undefined, to: fromDateInput(to) ?? undefined }),
    [kind, day, from, to],
  );

  const s = useSummary(range.from, range.to);
  const journal = useJournal();
  const pl = useMemo(() => (journal ? profitAndLoss(journal, range.from, range.to) : undefined), [journal, range]);
  const prevPl = useMemo(() => (journal ? profitAndLoss(journal, range.prevFrom, range.prevTo) : undefined), [journal, range]);
  const items = useItems();
  const stock = useStock();
  const balances = useBalances();

  const period = useLiveQuery(async () => {
    const sales = liveSales(await db.sales.where('created_at').between(range.from, range.to, true, false).toArray());
    const ids = new Set(sales.map((x) => x.id));
    const lines = live(await db.sale_items.where('created_at').between(range.from, range.to, true, false).toArray()).filter((l) => ids.has(l.sale_id));
    const returns = live(await db.sale_returns.where('returned_on').between(range.from, range.to, true, false).toArray());
    return { sales, lines, returns };
  }, [range.from, range.to]);

  const ages = useLiveQuery(async () => {
    const sales = liveSales(await db.sales.toArray());
    const ids = new Set(sales.map((x) => x.id));
    const returns = live(await db.sale_returns.toArray()).filter((r) => r.method === 'credit' && ids.has(r.sale_id));
    return debtAges(sales, live(await db.payments.toArray()), returns);
  });
  const customers = useLiveQuery(async () => new Map(live(await db.customers.toArray()).map((c) => [c.id, c.name])));

  // Names of staff, for sales by staff. Only the owner and managers can read them, and the phone may be offline.
  const byStaffOn = has('sales_by_staff');
  const [team, setTeam] = useState<Map<string, string>>(() => new Map(session ? [[session.user.id, session.user.name]] : []));
  useEffect(() => {
    if (!byStaffOn || !session) return;
    api<{ team: { id: string; name: string }[] }>('/team', { token: session.token })
      .then((r) => setTeam(new Map(r.team.map((m) => [m.id, m.name]))))
      .catch(() => undefined);
  }, [byStaffOn]);

  if (!s || !pl || !prevPl || !period) return null;

  const over = salesOverTime(range.buckets, period.sales, period.returns);
  const chart = trim(over, range.buckets.map((b) => b.label), range.buckets.length === 24);
  const { best, worst } = sellers(period.lines, items ?? [], stock ?? new Map());
  const staff = byStaffOn ? salesByStaff(period.sales, period.lines, team) : [];
  const bands = ageTotals(ages ?? []);
  const oneDay = range.to - range.from <= 86_400_000;
  const showProfit = can('profit');
  const locked = (kind === 'year' || kind === 'custom') && !full;
  const tab: Tab = kind === 'day' || kind === 'custom' ? 'pick' : kind;

  function shareSummary() {
    if (!s || !pl) return;
    const owed = [...(balances?.values() ?? [])].filter((v) => v > 0).reduce((a, b) => a + b, 0);
    const low = (items ?? []).filter((i) => (stock?.get(i.id) ?? 0) <= i.low_stock_at).map((i) => i.name);
    const text = dailySummaryText({
      business: session?.business.name ?? 'Kirgasolve',
      day: range.from,
      sales: pl.sales,
      count: s.count,
      profit: showProfit ? pl.netProfit : undefined,
      cash: s.byMethod.cash ?? 0,
      transfer: (s.byMethod.transfer ?? 0) + (s.byMethod.ussd ?? 0),
      pos: s.byMethod.pos ?? 0,
      credit: s.byMethod.credit ?? 0,
      expenses: pl.totalExpenses,
      debtPaid: s.debtPaid,
      owedToYou: owed,
      lowStock: low,
      best: best[0]?.name,
    });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  }

  return (
    <Page title="Reports" back layout="columns" action={<button className="btn small no-print" onClick={() => window.print()}>{t('Print')}</button>}>
      <div className="no-print">
        <Choice<Tab>
          value={tab}
          onChange={(v) => setKind(v === 'pick' ? 'day' : v)}
          options={[['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['pick', 'Pick']]}
        />
        {tab === 'pick' && (
          <div className="card form" style={{ marginTop: '0.6rem' }}>
            <div className="chips">
              <button type="button" className={kind === 'day' ? 'chip on' : 'chip'} onClick={() => setKind('day')}>{t('One day')}</button>
              <button type="button" className={kind === 'custom' ? 'chip on' : 'chip'} onClick={() => setKind('custom')}>
                From and to {!full && <small className="plan-pill">{planFor('full_reports').name}</small>}
              </button>
            </div>
            {kind === 'day' ? (
              <input type="date" value={day} max={toDateInput(Date.now())} onChange={(e) => setDay(e.target.value)} aria-label="Day" />
            ) : (
              <div className="grid2">
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
              </div>
            )}
          </div>
        )}
      </div>

      {locked ? (
        <section className="card center">
          <h2>{kind === 'year' ? 'The whole year' : 'Any dates you choose'} comes with {planFor('full_reports').name}</h2>
          <p>{t('Today, this week, this month and any single day are in your plan.')}</p>
          <Link to="/plan" className="btn primary block">{t('See the plans')}</Link>
        </section>
      ) : (
        <>
          <section className="card">
            <h2>{range.label}</h2>
            <div className="stats">
              <div className="stat">
                <span className="stat-label">Sales ({s.count})</span>
                <strong className="stat-value">{naira(pl.sales)}</strong>
                <Compare now={pl.sales} before={prevPl.sales} label={range.prevLabel} />
              </div>
              {showProfit ? (
                <div className={`stat ${pl.netProfit >= 0 ? 'good' : 'bad'}`}>
                  <span className="stat-label">{t('Profit')}</span>
                  <strong className="stat-value">{naira(pl.netProfit)}</strong>
                  <Compare now={pl.netProfit} before={prevPl.netProfit} label={range.prevLabel} />
                </div>
              ) : (
                <Stat label="Expenses" value={naira(pl.totalExpenses)} />
              )}
            </div>
            <BarChart values={chart.values} labels={chart.labels} format={naira} />
            {oneDay && has('daily_summary') && (
              <button className="btn block no-print" onClick={shareSummary}>{t('Send this day\'s summary on WhatsApp')}</button>
            )}
            {oneDay && !has('daily_summary') && (
              <p className="muted no-print">The daily summary on WhatsApp comes with {planFor('daily_summary').name}.</p>
            )}
          </section>

          <section className="card">
            <h2>{t('Profit and loss')}</h2>
            <ul className="list">
              <li className="line"><span>{t('Sales')}</span><strong>{naira(pl.sales)}</strong></li>
              {showProfit && <li className="line"><span>{t('Cost of goods sold')}</span><strong>- {naira(pl.cogs)}</strong></li>}
              {showProfit && <li className="line"><span>{t('Gross profit')}</span><strong>{naira(pl.grossProfit)}</strong></li>}
              {pl.otherIncome > 0 && <li className="line"><span>{t('Other income')}</span><strong>+ {naira(pl.otherIncome)}</strong></li>}
              {showProfit && pl.stockLoss > 0 && <li className="line"><span>{t('Damaged or lost stock')}</span><strong>- {naira(pl.stockLoss)}</strong></li>}
              <li className="line"><span>{t('Expenses')}</span><strong>- {naira(pl.totalExpenses)}</strong></li>
            </ul>
            {showProfit && (
              <div className="total">
                <span>{t('Profit')}</span>
                <strong className={pl.netProfit >= 0 ? 'good' : 'bad'}>{naira(pl.netProfit)}</strong>
              </div>
            )}
          </section>

          {pl.expenses.length > 0 && (
            <section className="card">
              <h2>{t('Expenses by type')}</h2>
              <ul className="list">
                {pl.expenses.map((x) => (
                  <li key={x.category} className="line"><span>{x.category}</span><strong>{naira(x.amount)}</strong></li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h2>{t('Money received')}</h2>
            <div className="stats">
              <Stat label="Cash" value={naira(s.byMethod.cash ?? 0)} />
              <Stat label="Transfer" value={naira(s.byMethod.transfer ?? 0)} />
              <Stat label="POS" value={naira(s.byMethod.pos ?? 0)} />
              {s.byMethod.ussd ? <Stat label="USSD" value={naira(s.byMethod.ussd)} /> : null}
              <Stat label="Given on credit" value={naira(s.byMethod.credit ?? 0)} tone="warn" />
            </div>
            <p className="muted">Includes {naira(s.debtPaid)} of old debts paid back.{s.returns ? ` Less ${naira(s.returns)} for goods returned.` : ''}</p>
          </section>

          {Object.keys(s.byChannel).length > 1 && (
            <section className="card">
              <h2>{t('Where sales came from')}</h2>
              <ul className="list">
                {Object.entries(s.byChannel).sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                  <li key={c} className="line"><span>{CHANNEL[c] ?? c}</span><strong>{naira(v)}</strong></li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h2>{t('Best sellers')}</h2>
            {best.length === 0 ? <p className="muted">{t('No sales in this period yet.')}</p> : (
              <ol className="list">
                {best.map((it) => (
                  <li key={it.id} className="line">
                    <span>{it.name} <small className="muted">× {it.qty}</small></span>
                    <span className="right"><strong>{naira(it.amount)}</strong>{showProfit && <small className="muted">profit {naira(it.profit)}</small>}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {worst.length > 0 && (
            <section className="card">
              <h2>{t('Slow sellers')}</h2>
              <p className="muted">{t('Items on your shelf that sold least in this period.')}</p>
              <ul className="list">
                {worst.map((it) => (
                  <li key={it.id}>
                    <Link to={`/stock/${it.id}`}>
                      <span>{it.name} <small className="muted">{it.inStock} in stock</small></span>
                      <strong className={it.qty === 0 ? 'warn' : ''}>{it.qty === 0 ? 'None sold' : `${it.qty} sold`}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h2>{t('Sales by staff')}</h2>
            {!byStaffOn ? (
              <p className="muted">See who sold what, and the profit on it, with {planFor('sales_by_staff').name}.</p>
            ) : staff.length === 0 ? (
              <p className="muted">{t('No sales in this period yet.')}</p>
            ) : (
              <ul className="list">
                {staff.map((r) => (
                  <li key={r.userId ?? 'none'} className="line">
                    <span>{r.name} <small className="muted">{r.count} {r.count === 1 ? 'sale' : 'sales'}</small></span>
                    <span className="right"><strong>{naira(r.amount)}</strong>{showProfit && <small className="muted">profit {naira(r.profit)}</small>}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {can('debts') && (ages?.length ?? 0) > 0 && (
        <section className="card">
          <h2>{t('How long people have owed you')}</h2>
          <ul className="list">
            {bands.filter((b) => b.people > 0).map((b) => (
              <li key={b.band} className="line">
                <span>{b.band} <small className="muted">{b.people} {b.people === 1 ? 'person' : 'people'}</small></span>
                <strong className={b.band === 'Over 90 days' ? 'bad' : b.band === 'Up to 30 days' ? '' : 'warn'}>{naira(b.amount)}</strong>
              </li>
            ))}
          </ul>
          <h2 className="sub">{t('Oldest debts')}</h2>
          <ul className="list">
            {(ages ?? []).slice(0, 5).map((a) => (
              <li key={a.customerId}>
                <Link to={`/debts/${a.customerId}`}>
                  <span>{customers?.get(a.customerId) ?? 'Customer'} <small className="muted">since {shortDate(a.since)}, {a.days} days</small></span>
                  <strong className="warn">{naira(a.balance)}</strong>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}
