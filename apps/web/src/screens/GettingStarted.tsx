import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, setMeta } from '../lib/db';
import { can, has, loadSession } from '../lib/session';
import { t } from '../lib/i18n';
import { Icon } from '../components';

interface Step { done: boolean; label: string; to: string; hint: string }

/**
 * The first-run guide on the owner's Home screen: a few steps that set the business up, ticked off as they
 * are done. It goes away once every step is done or the owner hides it.
 */
export function GettingStarted() {
  const session = loadSession();
  const data = useLiveQuery(async () => ({
    hidden: (await db.meta.get('setup_hidden'))?.value === true,
    items: await db.items.filter((i) => !i.deleted).count(),
    stocked: await db.stock_moves.filter((m) => !m.deleted && m.qty_change > 0).count(),
    sales: await db.sales.filter((s) => !s.deleted).count(),
    customers: await db.customers.filter((c) => !c.deleted).count(),
    expenses: await db.expenses.filter((e) => !e.deleted).count(),
  }));
  if (!data || data.hidden || !can('settings')) return null;

  const b = session?.business;
  const steps: Step[] = [
    { done: Boolean(b?.address || b?.logo), label: 'Add your shop address and logo', to: '/business', hint: 'They show on receipts and invoices.' },
    { done: data.items > 0, label: 'Add the things you sell', to: '/stock/new', hint: 'Or bring in a list from Excel on the Stock screen.' },
    { done: data.stocked > 0, label: 'Count what is on your shelf', to: '/stock', hint: 'Enter how many of each item you have now.' },
    { done: data.sales > 0, label: 'Record your first sale', to: '/sell', hint: 'Takes a few taps. Share the receipt on WhatsApp.' },
    { done: data.customers > 0, label: 'Add a customer who owes you', to: '/debts', hint: 'Kirgasolve remembers what each person owes.' },
    { done: data.expenses > 0, label: 'Record an expense', to: '/expenses/new', hint: 'Fuel, rent, transport. Your profit is only true with them.' },
  ];
  if (has('money')) steps.splice(4, 0, { done: false, label: 'Check your money accounts', to: '/money', hint: 'Cash box, bank and POS, with what is in each today.' });
  const left = steps.filter((s) => !s.done);
  if (left.length === 0) return null;
  const done = steps.length - left.length;

  const next = left[0]!;

  return (
    <section className="card setup">
      <div className="setup-head">
        <h2>{t('Set up your shop')}</h2>
        <span className="muted">{t('{done} of {total} done', { done, total: steps.length })}</span>
      </div>
      <div className="setup-bar" aria-hidden><span style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <Link to={next.to} className="setup-next">
        <span className="stack grow"><strong>{t(next.label)}</strong><small className="muted">{t(next.hint)}</small></span>
        <Icon name="chev" size={18} />
      </Link>
      <div className="setup-foot">
      <details className="setup-all">
        <summary>{t('See all steps')}</summary>
        <ol className="setup-steps">
          {steps.map((s) => (
            <li key={s.label} className={s.done ? 'done' : ''}>
              {s.done ? <span>{t(s.label)}</span> : <Link to={s.to}>{t(s.label)}</Link>}
            </li>
          ))}
        </ol>
      </details>
      <button className="link small" onClick={() => setMeta('setup_hidden', true)}>{t('Hide this')}</button>
      </div>
    </section>
  );
}
