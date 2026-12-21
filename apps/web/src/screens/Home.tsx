import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Icon, Page, type IconName } from '../components';
import { addDays, startOf } from '../lib/dates';
import { naira } from '../lib/money';
import { db } from '../lib/db';
import { liveSales } from '../lib/ledger';
import { useBalances, useItems, useJournal, useMoneyAccounts, useStock, useSummary } from '../lib/queries';
import { balances as ledgerBalances } from '../lib/ledger';
import { can, has, loadSession } from '../lib/session';
import { useInvoices } from './Invoices';
import { GettingStarted } from './GettingStarted';
import { AlertBell } from './Alerts';
import { locale, t } from '../lib/i18n';

const METHOD: Record<string, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS', ussd: 'USSD', credit: 'On credit', split: 'Split' };

function greeting(now = new Date()): string {
  const h = now.getHours();
  return t(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
}

/** The last few sales with what was bought and who bought it, newest first. */
function useRecentSales(limit = 5) {
  return useLiveQuery(async () => {
    const sales = liveSales(await db.sales.orderBy('created_at').reverse().limit(limit * 2).toArray()).slice(0, limit);
    const lines = sales.length ? await db.sale_items.where('sale_id').anyOf(sales.map((s) => s.id)).toArray() : [];
    const people = await db.customers.bulkGet(sales.map((s) => s.customer_id ?? '').filter(Boolean));
    const names = new Map(people.filter(Boolean).map((c) => [c!.id, c!.name]));
    return sales.map((s) => {
      const mine = lines.filter((l) => l.sale_id === s.id && !l.deleted);
      const what = mine.length === 0 ? t('Sale') : mine.length === 1 ? `${mine[0]!.name}${mine[0]!.qty > 1 ? ` x ${mine[0]!.qty}` : ''}` : t('{name} and {n} more', { name: mine[0]!.name, n: mine.length - 1 });
      return { id: s.id, what, who: s.customer_id ? names.get(s.customer_id) ?? t('Customer') : t('Walk-in'), method: t(METHOD[s.payment_method] ?? s.payment_method), at: s.created_at, total: s.total };
    });
  }, [limit]);
}

/** Sales for each of the last seven days, today last. */
function useWeek() {
  const today = startOf('today');
  const from = addDays(today, -6);
  return useLiveQuery(async () => {
    const sales = liveSales(await db.sales.where('created_at').aboveOrEqual(from).toArray());
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
    const values = days.map((d, i) => sales.filter((s) => s.created_at >= d && (i === 6 || s.created_at < days[i + 1]!)).reduce((a, s) => a + s.total, 0));
    const labels = days.map((d) => new Date(d).toLocaleDateString(locale(), { weekday: 'short' }));
    return { values, labels };
  }, [from]);
}

function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

export function Home() {
  const session = loadSession();
  const today = useSummary(startOf('today'));
  const yesterday = useSummary(addDays(startOf('today'), -1), startOf('today'));
  const balances = useBalances();
  const items = useItems();
  const stock = useStock();
  const owed = balances ? [...balances.values()].filter((v) => v > 0).reduce((a, b) => a + b, 0) : 0;
  const owing = balances ? [...balances.values()].filter((v) => v > 0).length : 0;
  const accounts = useMoneyAccounts();
  const journal = useJournal();
  const ledger = journal ? ledgerBalances(journal) : undefined;
  const money = ledger && accounts ? accounts.reduce((a, x) => a + (ledger.get(`money:${x.id}`) ?? 0), 0) : 0;
  const invoices = useInvoices();
  const remind = (invoices ?? []).filter((x) => x.remind).length;
  const overdue = (invoices ?? []).filter((x) => x.state === 'overdue');
  const low = (items ?? []).filter((i) => (stock?.get(i.id) ?? 0) <= i.low_stock_at);
  const recent = useRecentSales();
  const week = useWeek();

  const first = session?.user.name?.split(' ')[0];
  const date = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const up = today && yesterday ? change(today.sales, yesterday.sales) : null;
  const profitLabel = t(can('profit') ? 'Profit' : 'Paid in cash');
  const profitValue = can('profit') ? naira(today?.netProfit ?? 0) : naira(today?.byMethod.cash ?? 0);

  const actions: [string, IconName, string, boolean][] = [
    ['/sell', 'sell', 'New sale', can('sell')],
    ['/stock/new', 'box', 'Add stock', can('stock.edit')],
    ['/expenses/new', 'wallet', 'Expense', can('expenses')],
    ['/debts', 'cash', 'Get paid', can('debts')],
  ];

  const attention: { to: string; icon: IconName; tone: 'warn' | 'bad' | 'ok'; title: string; body: string }[] = [];
  if (low.length > 0) attention.push({ to: '/stock', icon: 'box', tone: 'warn', title: low.length === 1 ? t('1 product running low') : t('{n} products running low', { n: low.length }), body: low.slice(0, 3).map((i) => i.name).join(', ') });
  if (can('debts') && owed > 0) attention.push({ to: '/debts', icon: 'book', tone: 'bad', title: t('{amount} owed to you', { amount: naira(owed) }), body: owing === 1 ? t('1 customer still owes you') : t('{n} customers still owe you', { n: owing }) });
  if (can('invoices') && has('invoices') && (overdue.length > 0 || remind > 0)) attention.push({ to: '/invoices', icon: 'file', tone: 'bad', title: overdue.length ? (overdue.length === 1 ? t('1 invoice overdue') : t('{n} invoices overdue', { n: overdue.length })) : remind === 1 ? t('1 invoice to remind today') : t('{n} invoices to remind today', { n: remind }), body: overdue.length ? t('{amount} not yet paid', { amount: naira(overdue.reduce((a, x) => a + x.balance, 0)) }) : t('A short WhatsApp reminder helps') });

  const max = Math.max(1, ...(week?.values ?? [0]));

  return (
    <Page
      title={first ? `${greeting()}, ${first}` : session?.business.name ?? 'Kirgasolve'}
      caption={date}
      wide
      action={
        <>
          <span className="head-actions">
            {can('expenses') && <Link to="/expenses/new" className="btn"><Icon name="plus" size={18} />{t('Add expense')}</Link>}
            {can('sell') && <Link to="/sell" className="btn primary"><Icon name="sell" size={18} />{t('New sale')}</Link>}
          </span>
          <AlertBell />
        </>
      }
    >
      <div className="today">
        {can('sell') && (
          <section className="hero" aria-label="Today's sales">
            <div className="hero-top">
              <div>
                <span className="hero-label">{t('Sales today')}</span>
                <strong className="hero-money">{naira(today?.sales ?? 0)}</strong>
              </div>
              {up !== null && (
                <span className="hero-chip" title={t('Compared with yesterday')}>
                  <Icon name={up >= 0 ? 'up' : 'dn'} size={14} />
                  {Math.abs(up)}%
                </span>
              )}
            </div>
            <div className="hero-grid">
              <div><span>{profitLabel}</span><strong>{profitValue}</strong></div>
              <div><span>{t('Sales')}</span><strong>{today?.count ?? 0}</strong></div>
              <div><span>{t('Spent')}</span><strong>{naira(today?.expenses ?? 0)}</strong></div>
            </div>
          </section>
        )}

        <section className="quick" aria-label="Quick actions">
          {actions.filter(([, , , ok]) => ok).map(([to, icon, label]) => (
            <Link key={to} to={to}><span><Icon name={icon} size={24} /></span>{t(label)}</Link>
          ))}
        </section>

        <div className="today-grid">
          <div className="today-main">
            <GettingStarted />

            {can('sell') && week && (
              <section className="card week">
                <div className="section-head"><h2>{t('This week')}</h2><span className="muted">{naira(week.values.reduce((a, b) => a + b, 0))}</span></div>
                <div className="week-bars" role="img" aria-label={`Sales for the last seven days. Today: ${naira(week.values[6] ?? 0)}.`}>
                  {week.values.map((v, i) => (
                    <div key={i} className="week-col">
                      <span className={`week-bar ${i === 6 ? 'now' : ''}`} style={{ height: `${Math.max(v > 0 ? 4 : 2, (v / max) * 100)}%` }} />
                      <small>{week.labels[i]}</small>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {can('sell') && (
              <section>
                <div className="section-head"><h2>{t('Recent sales')}</h2>{can('reports') && has('reports') && <Link to="/reports">{t('See all')}</Link>}</div>
                {recent && recent.length > 0 ? (
                  <ul className="list card tight">
                    {recent.map((s) => (
                      <li key={s.id}>
                        <Link to={`/receipt/${s.id}`}>
                          <span className="stack"><span>{s.what}</span><small className="muted">{s.who}, {s.method}, {clock(s.at)}</small></span>
                          <strong>{naira(s.total)}</strong>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty">{t('Your sales today will show here. Tap New sale to record the first one.')}</p>
                )}
              </section>
            )}
          </div>

          <div className="today-side">
            {attention.length > 0 && (
              <section>
                <div className="section-head"><h2>{t('Needs your attention')}</h2></div>
                <ul className="list card tight attention">
                  {attention.map((a) => (
                    <li key={a.to}>
                      <Link to={a.to}>
                        <span className={`tint ${a.tone}`}><Icon name={a.icon} size={20} /></span>
                        <span className="stack grow"><strong>{a.title}</strong><small className="muted">{a.body}</small></span>
                        <Icon name="chev" size={18} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {can('money') && has('money') && (
              <Link to="/money" className="card money-now">
                <span className="tint ok"><Icon name="bank" size={20} /></span>
                <span className="stack grow"><small className="muted">{t('Money you have now')}</small><strong className={money < 0 ? 'bad' : ''}>{naira(money)}</strong></span>
                <Icon name="chev" size={18} />
              </Link>
            )}

            {can('sell') && today && (today.byMethod.cash || today.byMethod.transfer || today.byMethod.pos || today.byMethod.ussd) ? (
              <section className="card">
                <h2>{t('How you were paid today')}</h2>
                <ul className="list">
                  <li><div className="line"><span>{t('Cash')}</span><strong>{naira(today.byMethod.cash ?? 0)}</strong></div></li>
                  <li><div className="line"><span>{t('Transfer')}</span><strong>{naira(today.byMethod.transfer ?? 0)}</strong></div></li>
                  <li><div className="line"><span>POS</span><strong>{naira(today.byMethod.pos ?? 0)}</strong></div></li>
                  {today.byMethod.ussd ? <li><div className="line"><span>USSD</span><strong>{naira(today.byMethod.ussd)}</strong></div></li> : null}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </Page>
  );
}
