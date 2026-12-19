import { Link } from 'react-router-dom';
import { Page, Stat } from '../components';
import { startOf } from '../lib/dates';
import { naira } from '../lib/money';
import { useBalances, useItems, useJournal, useMoneyAccounts, useStock, useSummary } from '../lib/queries';
import { balances as ledgerBalances } from '../lib/ledger';
import { can, has, loadSession } from '../lib/session';
import { useInvoices } from './Invoices';
import { GettingStarted } from './GettingStarted';
import { AlertBell } from './Alerts';

export function Home() {
  const session = loadSession();
  const today = useSummary(startOf('today'));
  const balances = useBalances();
  const items = useItems();
  const stock = useStock();
  const owed = balances ? [...balances.values()].filter((v) => v > 0).reduce((a, b) => a + b, 0) : 0;
  const accounts = useMoneyAccounts();
  const journal = useJournal();
  const money = journal && accounts ? (() => { const b = ledgerBalances(journal); return accounts.reduce((a, x) => a + (b.get(`money:${x.id}`) ?? 0), 0); })() : 0;
  const invoices = useInvoices();
  const remind = (invoices ?? []).filter((x) => x.remind).length;
  const overdue = (invoices ?? []).filter((x) => x.state === 'overdue');
  const low = (items ?? []).filter((i) => (stock?.get(i.id) ?? 0) <= i.low_stock_at);

  return (
    <Page title={session?.business.name ?? 'Bizsolve'} action={<AlertBell />}>
      {can('sell') && (
        <Link to="/sell" className="btn primary big block">
          + New sale
        </Link>
      )}

      <GettingStarted />

      {can('sell') && (
        <section className="card">
          <h2>Today</h2>
          <div className="stats">
            <Stat label="Sales" value={naira(today?.sales ?? 0)} />
            {can('profit') ? (
              <Stat label="Profit" value={naira(today?.netProfit ?? 0)} tone={(today?.netProfit ?? 0) >= 0 ? 'good' : 'bad'} />
            ) : (
              <Stat label="Sales count" value={String(today?.count ?? 0)} />
            )}
            <Stat label="Cash" value={naira(today?.byMethod.cash ?? 0)} />
            <Stat label="Transfer + POS" value={naira((today?.byMethod.transfer ?? 0) + (today?.byMethod.pos ?? 0))} />
          </div>
          {can('reports') && <Link to="/reports" className="link">See full report</Link>}
        </section>
      )}

      {can('money') && has('money') && (
        <Link to="/money" className="card row-link">
          <span>Money you have <small className="muted">cash, bank and POS</small></span>
          <strong className={money < 0 ? 'bad' : ''}>{naira(money)}</strong>
        </Link>
      )}

      {can('debts') && (
        <Link to="/debts" className="card row-link">
          <span>People owe you</span>
          <strong className={owed > 0 ? 'warn' : ''}>{naira(owed)}</strong>
        </Link>
      )}

      {can('invoices') && has('invoices') && (remind > 0 || overdue.length > 0) && (
        <Link to="/invoices" className="card row-link">
          <span>Invoices <small className="muted">{[overdue.length && `${overdue.length} overdue`, remind && `${remind} to remind today`].filter(Boolean).join(', ')}</small></span>
          <strong className="bad">{naira(overdue.reduce((a, x) => a + x.balance, 0))}</strong>
        </Link>
      )}

      <section className="card">
        <h2>Running low {low.length > 0 && <span className="badge warn">{low.length}</span>}</h2>
        {low.length === 0 ? (
          <p className="muted">All items have enough stock.</p>
        ) : (
          <ul className="list">
            {low.slice(0, 5).map((i) => (
              <li key={i.id}>
                <Link to={`/stock/${i.id}`}>
                  <span>{i.name}</span>
                  <strong className="warn">
                    {stock?.get(i.id) ?? 0} {i.unit}
                  </strong>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid2">
        {can('expenses') && <Link to="/expenses/new" className="btn">Add expense</Link>}
        {can('stock.edit') && <Link to="/stock/new" className="btn">Add item</Link>}
      </div>
    </Page>
  );
}
