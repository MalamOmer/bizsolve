import { useMemo, useState } from 'react';
import { Choice, Page, Stat } from '../components';
import { startOf, type Period } from '../lib/dates';
import { naira } from '../lib/money';
import { profitAndLoss } from '../lib/ledger';
import { useJournal, useSummary } from '../lib/queries';

const CHANNEL: Record<string, string> = { shop: 'Shop', whatsapp: 'WhatsApp', instagram: 'Instagram', phone: 'Phone call', market: 'Market', other: 'Other' };

export function Reports() {
  const [period, setPeriod] = useState<Period>('today');
  const from = startOf(period);
  const s = useSummary(from);
  const journal = useJournal();
  const pl = useMemo(() => (journal ? profitAndLoss(journal, from, Number.MAX_SAFE_INTEGER) : undefined), [journal, from]);
  if (!s || !pl) return null;
  return (
    <Page title="Report" back>
      <Choice value={period} onChange={setPeriod} options={[['today', 'Today'], ['week', 'This week'], ['month', 'This month']]} />
      <section className="card">
        <h2>Profit</h2>
        <ul className="list">
          <li className="line"><span>Sales ({s.count})</span><strong>{naira(pl.sales)}</strong></li>
          <li className="line"><span>Cost of goods sold</span><strong>- {naira(pl.cogs)}</strong></li>
          <li className="line"><span>Gross profit</span><strong>{naira(pl.grossProfit)}</strong></li>
          {pl.otherIncome > 0 && <li className="line"><span>Other income</span><strong>+ {naira(pl.otherIncome)}</strong></li>}
          {pl.stockLoss > 0 && <li className="line"><span>Damaged or lost stock</span><strong>- {naira(pl.stockLoss)}</strong></li>}
          <li className="line"><span>Expenses</span><strong>- {naira(pl.totalExpenses)}</strong></li>
        </ul>
        <div className="total">
          <span>Profit</span>
          <strong className={pl.netProfit >= 0 ? 'good' : 'bad'}>{naira(pl.netProfit)}</strong>
        </div>
      </section>
      {pl.expenses.length > 0 && (
        <section className="card">
          <h2>Expenses by type</h2>
          <ul className="list">
            {pl.expenses.map((x) => (
              <li key={x.category} className="line"><span>{x.category}</span><strong>{naira(x.amount)}</strong></li>
            ))}
          </ul>
        </section>
      )}
      <section className="card">
        <h2>Money received</h2>
        <div className="stats">
          <Stat label="Cash" value={naira(s.byMethod.cash)} />
          <Stat label="Transfer" value={naira(s.byMethod.transfer)} />
          <Stat label="POS" value={naira(s.byMethod.pos)} />
          <Stat label="Given on credit" value={naira(s.byMethod.credit)} tone="warn" />
        </div>
        <p className="muted">Includes {naira(s.debtPaid)} of old debts paid back.{s.returns ? ` Less ${naira(s.returns)} for goods returned.` : ''}</p>
      </section>
      {Object.keys(s.byChannel).length > 1 && (
        <section className="card">
          <h2>Where sales came from</h2>
          <ul className="list">
            {Object.entries(s.byChannel).sort((a, b) => b[1] - a[1]).map(([c, v]) => (
              <li key={c} className="line"><span>{CHANNEL[c] ?? c}</span><strong>{naira(v)}</strong></li>
            ))}
          </ul>
        </section>
      )}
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
