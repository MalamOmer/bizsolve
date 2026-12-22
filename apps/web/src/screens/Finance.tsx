import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Page, Stat } from '../components';
import { db, newId, save, type Loan, type PayMethod } from '../lib/db';
import { fromDateInput, longDate, shortDate, toDateInput } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { balances, cashBook, liveSales, profitAndLoss } from '../lib/ledger';
import { useJournal } from '../lib/queries';
import { api } from '../lib/api';
import { downloadCsv, exportRows } from '../lib/export';
import { can, has, loadSession, saveSession, type Business } from '../lib/session';
import { monthKey, monthName, monthRange } from './Team';
import { t } from '../lib/i18n';

const METHODS: [PayMethod, string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']];
const DAY = 86_400_000;

/** The last n months, newest first, as month keys. */
export function lastMonths(n: number, now = Date.now()): string[] {
  const out: string[] = [];
  let at = now;
  while (out.length < n) {
    const k = monthKey(at);
    out.push(k);
    at = monthRange(k)[0] - 1;
  }
  return out;
}

/* ---------- Loans ---------- */

export function Loans() {
  const data = useLiveQuery(async () => {
    const loans = (await db.loans.toArray()).filter((l) => !l.deleted).sort((a, b) => b.received_on - a.received_on);
    const reps = (await db.loan_repayments.toArray()).filter((r) => !r.deleted);
    return { loans, reps };
  });
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);
  if (!data) return null;
  const repaid = (id: string) => data.reps.filter((r) => r.loan_id === id).reduce((s, r) => s + r.principal, 0);
  const interest = (id: string) => data.reps.filter((r) => r.loan_id === id).reduce((s, r) => s + r.interest, 0);
  const owed = data.loans.reduce((s, l) => s + Math.max(0, l.amount - repaid(l.id)), 0);
  const editable = can('loans');

  return (
    <Page title="Loans" back action={editable ? <button className="btn small primary" onClick={() => setAdding(!adding)}>{t('+ Loan')}</button> : undefined}>
      <div className="stats">
        <Stat label="Still owed" value={naira(owed)} tone={owed ? 'warn' : undefined} />
        <Stat label="Interest paid" value={naira(data.loans.reduce((s, l) => s + interest(l.id), 0))} />
      </div>
      {adding && <LoanForm onDone={() => setAdding(false)} />}
      {data.loans.length === 0 && !adding && <Empty icon="debts">{t('Record money you borrowed for the business, from a bank, a cooperative or family, and each repayment. Your books then show what you still owe.')}</Empty>}
      {data.loans.map((l) => {
        const left = l.amount - repaid(l.id);
        const late = left > 0 && l.due_on !== null && l.due_on < Date.now();
        return (
          <section key={l.id} className="card">
            <div className="section-head"><h2>{l.lender}</h2><strong>{naira(Math.max(left, 0))}</strong></div>
            <p className="muted">{t('{amount} received {date}', { amount: naira(l.amount), date: shortDate(l.received_on) })}{l.due_on ? ` · ${t('due {date}', { date: shortDate(l.due_on) })}` : ''}{l.terms ? ` · ${l.terms}` : ''}</p>
            {late && <p className="notice">{t('The last repayment date has passed.')}</p>}
            <ul className="list">
              {data.reps.filter((r) => r.loan_id === l.id).sort((a, b) => b.paid_on - a.paid_on).map((r) => (
                <li key={r.id} className="line"><span>{shortDate(r.paid_on)}{r.interest ? ` · ${t('{amount} interest', { amount: naira(r.interest) })}` : ''}</span><strong>{naira(r.principal)}</strong></li>
              ))}
            </ul>
            {editable && left > 0 && (paying === l.id ? <RepayForm loan={l} left={left} onDone={() => setPaying(null)} /> : <button className="btn" onClick={() => setPaying(l.id)}>{t('Record a repayment')}</button>)}
          </section>
        );
      })}
    </Page>
  );
}

function LoanForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ lender: '', amount: '', got: toDateInput(Date.now()), due: '', terms: '' });
  const [method, setMethod] = useState<PayMethod>('transfer');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    const amount = toKobo(f.amount);
    if (!f.lender.trim()) return setError(t('Enter who lent the money.'));
    if (!amount || amount <= 0) return setError(t('Enter the amount.'));
    await save({ loans: [{ id: newId(), lender: f.lender.trim(), amount, account_id: accountId, received_on: fromDateInput(f.got) ?? Date.now(), due_on: f.due ? fromDateInput(f.due) : null, terms: f.terms.trim() }] });
    onDone();
  }
  return (
    <form className="card form" onSubmit={submit}>
      <div className="grid2">
        <Field label="Lender"><input value={f.lender} onChange={(e) => setF({ ...f, lender: e.target.value })} placeholder={t('Bank, cooperative, person')} /></Field>
        <Field label="Amount (₦)"><input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
      </div>
      <div className="grid2">
        <Field label="Received on"><input type="date" value={f.got} onChange={(e) => setF({ ...f, got: e.target.value })} /></Field>
        <Field label="Pay back by"><input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></Field>
      </div>
      <Field label="Terms"><input value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} placeholder={t('5% a month, 6 months')} /></Field>
      <p className="muted">{t('Where did the money go in?')}</p>
      <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} />
      <AccountPicker method={method} value={accountId} onChange={setAccountId} />
      {error && <p className="error">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>{t('Back')}</button><button className="btn primary">{t('Save loan')}</button></div>
    </form>
  );
}

function RepayForm({ loan, left, onDone }: { loan: Loan; left: number; onDone: () => void }) {
  const [f, setF] = useState({ principal: fromKobo(left), interest: '', on: toDateInput(Date.now()), note: '' });
  const [method, setMethod] = useState<PayMethod>('transfer');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    const principal = toKobo(f.principal || '0');
    const interest = toKobo(f.interest || '0');
    if (principal === null || interest === null || principal + interest <= 0) return setError(t('Check the amounts.'));
    if (principal > left) return setError(t('That is more than is left on this loan.'));
    await save({ loan_repayments: [{ id: newId(), loan_id: loan.id, principal, interest, account_id: accountId, paid_on: fromDateInput(f.on) ?? Date.now(), note: f.note.trim() }] });
    onDone();
  }
  return (
    <form className="form" onSubmit={submit}>
      <div className="grid2">
        <Field label="Off the loan (₦)"><input inputMode="decimal" value={f.principal} onChange={(e) => setF({ ...f, principal: e.target.value })} /></Field>
        <Field label="Interest (₦)"><input inputMode="decimal" value={f.interest} onChange={(e) => setF({ ...f, interest: e.target.value })} /></Field>
      </div>
      <Field label="Paid on"><input type="date" value={f.on} onChange={(e) => setF({ ...f, on: e.target.value })} /></Field>
      <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} />
      <AccountPicker method={method} value={accountId} onChange={setAccountId} />
      {error && <p className="error">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>{t('Back')}</button><button className="btn primary">{t('Save repayment')}</button></div>
    </form>
  );
}

/* ---------- Cash flow ---------- */

function moneyKeys(entries: { lines: { account: string }[] }[]): Set<string> {
  const keys = new Set<string>();
  for (const e of entries) for (const l of e.lines) if (l.account.startsWith('money:')) keys.add(l.account);
  return keys;
}

export function CashFlow() {
  const entries = useJournal();
  if (!entries) return null;
  const keys = moneyKeys(entries);
  const rows = lastMonths(6).map((k) => {
    const [from, to] = monthRange(k);
    return { k, ...cashBook(entries, keys, from, to + 1) };
  });
  const avgOut = rows.reduce((s, r) => s + r.moneyOut, 0) / rows.length;
  const now = rows[0]!.closing;
  return (
    <Page title="Cash flow" back>
      <div className="stats">
        <Stat label="Money you have now" value={naira(now)} />
        <Stat label="Spent a month, on average" value={naira(Math.round(avgOut))} />
        {avgOut > 0 && <Stat label="Months it would last" value={(now / avgOut).toFixed(1)} tone={now / avgOut < 1 ? 'bad' : undefined} />}
      </div>
      <section className="card">
        <div className="table">
          <div className="line head"><span>{t('Month')}</span><span>{t('In')}</span><span>{t('Out')}</span><span>{t('Left at the end')}</span></div>
          {rows.map((r) => (
            <div key={r.k} className="line"><span>{monthName(r.k)}</span><span className="good">{naira(r.moneyIn)}</span><span>{naira(r.moneyOut)}</span><strong>{naira(r.closing)}</strong></div>
          ))}
        </div>
      </section>
      <p className="muted">{t('This counts cash, bank and POS money only. Sales on credit count when the customer pays.')} <Link to="/money">{t('See each account')}</Link></p>
    </Page>
  );
}

/* ---------- Loan-ready record ---------- */

export function LoanReady() {
  const business = loadSession()!.business;
  const entries = useJournal();
  const counts = useLiveQuery(async () => ({ customers: (await db.customers.toArray()).filter((c) => !c.deleted).length, sales: liveSales(await db.sales.toArray()).length }));
  if (!entries || !counts) return null;
  const months = lastMonths(6);
  const rows = months.map((k) => {
    const [from, to] = monthRange(k);
    return { k, ...profitAndLoss(entries, from, to + 1) };
  });
  const bal = balances(entries);
  const keys = moneyKeys(entries);
  const cash = [...keys].reduce((s, k) => s + (bal.get(k) ?? 0), 0);
  const stock = bal.get('stock') ?? 0;
  const receivable = bal.get('receivable') ?? 0;
  const payable = -(bal.get('payable') ?? 0);
  const loans = -(bal.get('loans') ?? 0);
  const totalSales = rows.reduce((s, r) => s + r.sales, 0);
  const totalProfit = rows.reduce((s, r) => s + r.netProfit, 0);
  const firstSale = entries.length ? entries[0]!.at : Date.now();

  return (
    <Page title="Record for a loan" back>
      <p className="muted no-print">{t('A one-page summary of your business from your own records, for a bank, microfinance bank or cooperative. Print it or save it as a PDF.')}</p>
      <button className="btn primary no-print" onClick={() => window.print()}>{t('Print or save as PDF')}</button>
      <section className="card print-sheet">
        <h2>{business.name}</h2>
        <p className="muted">{[business.address, business.phone, business.cac ? `CAC ${business.cac}` : '', business.tin ? `TIN ${business.tin}` : ''].filter(Boolean).join(' · ')}</p>
        <p className="muted">{t('Records kept in Kirgasolve since {date}. Prepared {today}.', { date: longDate(firstSale), today: longDate(Date.now()) })}</p>
        <h3>{t('Last six months')}</h3>
        <div className="table">
          <div className="line head"><span>{t('Month')}</span><span>{t('Sales')}</span><span>{t('Costs')}</span><span>{t('Profit')}</span></div>
          {rows.map((r) => <div key={r.k} className="line"><span>{monthName(r.k)}</span><span>{naira(r.sales)}</span><span>{naira(r.sales + r.otherIncome - r.netProfit)}</span><strong>{naira(r.netProfit)}</strong></div>)}
          <div className="line head"><span>{t('Total')}</span><span>{naira(totalSales)}</span><span /><strong>{naira(totalProfit)}</strong></div>
        </div>
        <h3>{t('What the business has and owes today')}</h3>
        <ul className="list">
          <li className="line"><span>{t('Cash, bank and POS')}</span><strong>{naira(cash)}</strong></li>
          <li className="line"><span>{t('Goods in stock, at cost')}</span><strong>{naira(stock)}</strong></li>
          <li className="line"><span>{t('Customers owe the business')}</span><strong>{naira(receivable)}</strong></li>
          <li className="line"><span>{t('The business owes suppliers')}</span><strong>{naira(payable)}</strong></li>
          <li className="line"><span>{t('Loans still to repay')}</span><strong>{naira(loans)}</strong></li>
        </ul>
        <p className="muted">{t('{sales} sales to {customers} customers on record. These figures come from the owner’s own records and have not been audited.', { sales: counts.sales, customers: counts.customers })}</p>
      </section>
    </Page>
  );
}

/* ---------- Insights ---------- */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 16 }, (_, i) => i + 6);

export function Insights() {
  const session = loadSession()!;
  const [days, setDays] = useState<'30' | '90'>('30');
  const data = useLiveQuery(async () => {
    const since = Date.now() - Number(days) * DAY;
    const sales = liveSales(await db.sales.toArray()).filter((s) => s.created_at >= since);
    const ids = new Set(sales.map((s) => s.id));
    const lines = (await db.sale_items.toArray()).filter((l) => !l.deleted && ids.has(l.sale_id));
    const customers = new Map((await db.customers.toArray()).map((c) => [c.id, c.name]));
    const branches = new Map((await db.branches.toArray()).map((b) => [b.id, b.name]));
    return { sales, lines, customers, branches };
  }, [days]);
  const [weekly, setWeekly] = useState(!!session.business.weekly_summary);
  const [msg, setMsg] = useState('');
  if (!data) return null;
  const seeProfit = can('profit');

  const grid = new Map<string, number>();
  for (const s of data.sales) {
    const d = new Date(s.created_at);
    const key = `${d.getDay()}-${d.getHours()}`;
    grid.set(key, (grid.get(key) ?? 0) + 1);
  }
  const top = Math.max(1, ...grid.values());
  let busiest = ['', 0] as [string, number];
  for (const [k, v] of grid) if (v > busiest[1]) busiest = [k, v];

  const byItem = new Map<string, { name: string; qty: number; sales: number; profit: number }>();
  for (const l of data.lines) {
    const k = l.item_id ?? l.name;
    const row = byItem.get(k) ?? { name: l.name, qty: 0, sales: 0, profit: 0 };
    row.qty += l.qty;
    row.sales += l.qty * l.unit_price;
    row.profit += l.qty * (l.unit_price - l.unit_cost);
    byItem.set(k, row);
  }
  const items = [...byItem.values()].sort((a, b) => (seeProfit ? b.profit - a.profit : b.sales - a.sales)).slice(0, 10);

  const byCustomer = new Map<string, { total: number; visits: number }>();
  for (const s of data.sales) {
    if (!s.customer_id) continue;
    const row = byCustomer.get(s.customer_id) ?? { total: 0, visits: 0 };
    row.total += s.total;
    row.visits += 1;
    byCustomer.set(s.customer_id, row);
  }
  const customers = [...byCustomer.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 10);

  const byBranch = new Map<string, number>();
  for (const s of data.sales) byBranch.set(s.branch_id ?? '', (byBranch.get(s.branch_id ?? '') ?? 0) + s.total);
  const branchRows = [...byBranch.entries()].sort((a, b) => b[1] - a[1]);

  async function toggleWeekly() {
    const next = !weekly;
    setWeekly(next);
    try {
      const { business } = await api<{ business: Business }>('/business', { method: 'PATCH', body: { weekly_summary: next }, token: session.token });
      const current = loadSession();
      if (current) saveSession({ ...current, business: { ...current.business, ...business } });
    } catch (err) {
      setWeekly(!next);
      setMsg((err as Error).message);
    }
  }
  async function pack() {
    const stamp = monthKey(Date.now());
    for (const kind of ['sales', 'sale_lines', 'expenses', 'payments'] as const) downloadCsv(`${kind.replace('_', '-')}-${stamp}`, await exportRows(kind, can('cost')));
  }

  return (
    <Page title="Insights" back>
      <Choice value={days} onChange={setDays} options={[['30', 'Last 30 days'], ['90', 'Last 90 days']]} />
      {data.sales.length === 0 ? <Empty icon="stock">{t('Insights show up once you have a few sales in this period.')}</Empty> : (
        <>
          <section className="card">
            <h2>{t('Your busy hours')}</h2>
            {busiest[1] > 0 && <p className="muted">{t('Most sales come on {day} around {hour}:00.', { day: t(WEEKDAYS[Number(busiest[0].split('-')[0])]!), hour: busiest[0].split('-')[1]! })}</p>}
            <div className="heat">
              <span />
              {HOURS.map((h) => <small key={h}>{h % 3 === 0 ? h : ''}</small>)}
              {WEEKDAYS.map((d, wd) => (
                <div key={d} className="heat-row">
                  <small>{t(d)}</small>
                  {HOURS.map((h) => {
                    const n = grid.get(`${wd}-${h}`) ?? 0;
                    return <i key={h} title={`${n}`} style={{ opacity: n ? 0.15 + (0.85 * n) / top : 0.06 }} />;
                  })}
                </div>
              ))}
            </div>
          </section>
          <section className="card">
            <h2>{seeProfit ? t('Products that make you the most profit') : t('Products that sell the most')}</h2>
            <ul className="list">{items.map((i) => <li key={i.name} className="line"><span>{i.name}<small> · {t('{n} sold', { n: i.qty })}</small></span><strong>{naira(seeProfit ? i.profit : i.sales)}</strong></li>)}</ul>
          </section>
          {customers.length > 0 && (
            <section className="card">
              <h2>{t('Your best customers')}</h2>
              <ul className="list">{customers.map(([id, c]) => <li key={id}><Link to={`/debts/${id}`} className="line"><span>{data.customers.get(id) ?? '?'}<small> · {t('{n} visits', { n: c.visits })}</small></span><strong>{naira(c.total)}</strong></Link></li>)}</ul>
            </section>
          )}
          {has('branches') && branchRows.length > 1 && (
            <section className="card">
              <h2>{t('Sales by branch')}</h2>
              <ul className="list">{branchRows.map(([id, total]) => <li key={id || 'main'} className="line"><span>{id ? data.branches.get(id) ?? '?' : t('Main shop')}</span><strong>{naira(total)}</strong></li>)}</ul>
            </section>
          )}
        </>
      )}
      <section className="card form">
        <h2>{t('Reports sent to you')}</h2>
        {can('settings') && <label className="check"><input type="checkbox" checked={weekly} onChange={() => void toggleWeekly()} /> {t('Send me a summary of the week every Sunday evening')}</label>}
        {msg && <p className="error">{msg}</p>}
        <button type="button" className="btn" onClick={() => void pack()}>{t('Download this month’s records for my accountant')}</button>
      </section>
    </Page>
  );
}
