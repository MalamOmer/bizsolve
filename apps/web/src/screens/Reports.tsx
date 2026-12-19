import { useState } from 'react';
import { Choice, Page, Stat } from '../components';
import { startOf, type Period } from '../lib/dates';
import { naira } from '../lib/money';
import { useSummary } from '../lib/queries';

export function Reports() {
  const [period, setPeriod] = useState<Period>('today');
  const s = useSummary(startOf(period));
  if (!s) return null;
  return (
    <Page title="Report" back>
      <Choice value={period} onChange={setPeriod} options={[['today', 'Today'], ['week', 'This week'], ['month', 'This month']]} />
      <section className="card">
        <h2>Profit</h2>
        <ul className="list">
          <li className="line"><span>Sales ({s.count})</span><strong>{naira(s.sales)}</strong></li>
          <li className="line"><span>Cost of goods sold</span><strong>- {naira(s.cost)}</strong></li>
          <li className="line"><span>Gross profit</span><strong>{naira(s.grossProfit)}</strong></li>
          <li className="line"><span>Expenses</span><strong>- {naira(s.expenses)}</strong></li>
        </ul>
        <div className="total">
          <span>Profit</span>
          <strong className={s.netProfit >= 0 ? 'good' : 'bad'}>{naira(s.netProfit)}</strong>
        </div>
      </section>
      <section className="card">
        <h2>Money received</h2>
        <div className="stats">
          <Stat label="Cash" value={naira(s.byMethod.cash)} />
          <Stat label="Transfer" value={naira(s.byMethod.transfer)} />
          <Stat label="POS" value={naira(s.byMethod.pos)} />
          <Stat label="Given on credit" value={naira(s.byMethod.credit)} tone="warn" />
        </div>
        <p className="muted">Includes {naira(s.debtPaid)} of old debts paid back.</p>
      </section>
      <section className="card">
        <h2>Best sellers</h2>
        <ol className="list">
          {s.topItems.map((t) => (
            <li key={t.name} className="line"><span>{t.name} <small className="muted">× {t.qty}</small></span><strong>{naira(t.amount)}</strong></li>
          ))}
        </ol>
      </section>
    </Page>
  );
}
