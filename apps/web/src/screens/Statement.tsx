import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Page } from '../components';
import { db } from '../lib/db';
import { endOfDay, fromDateInput, longDate, toDateInput } from '../lib/dates';
import { statement } from '../lib/invoices';
import { naira } from '../lib/money';
import { loadSession } from '../lib/session';
import { DocHeader } from './Invoices';
import { t } from '../lib/i18n';

/** A customer's statement of account for a period, to print, save as PDF or send on WhatsApp. */
export function Statement() {
  const { id = '' } = useParams();
  const business = loadSession()!.business;
  const now = new Date();
  const [from, setFrom] = useState(toDateInput(new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime()));
  const [to, setTo] = useState(toDateInput(now.getTime()));
  const data = useLiveQuery(async () => {
    const customer = await db.customers.get(id);
    if (!customer) return null;
    const sales = (await db.sales.where('customer_id').equals(id).toArray()).filter((s) => !s.deleted);
    const payments = (await db.payments.where('customer_id').equals(id).toArray()).filter((p) => !p.deleted);
    const returns = sales.length ? (await db.sale_returns.where('sale_id').anyOf(sales.map((s) => s.id)).toArray()).filter((r) => !r.deleted) : [];
    const invoices = (await db.invoices.where('customer_id').equals(id).toArray()).filter((i) => !i.deleted);
    return { customer, sales, payments, returns, invoiceNo: new Map(invoices.map((i) => [i.id, i.number])) };
  }, [id]);
  if (data === undefined) return null;
  if (data === null) return <Page title="Statement" back><p>{t('Customer not found.')}</p></Page>;

  const start = fromDateInput(from) ?? 0;
  const end = endOfDay(fromDateInput(to) ?? Date.now());
  const s = statement(data, start, end);
  const c = data.customer;
  const bank = business.bank_account_no ? `\nPay to: ${business.bank_name ?? ''} ${business.bank_account_no}, ${business.bank_account_name || business.name}` : '';
  const text = `Statement from ${business.name} for ${c.name}, ${longDate(start)} to ${longDate(end)}.\n`
    + `Owed at the start: ${naira(s.opening)}\nBought: ${naira(s.charged)}\nPaid: ${naira(s.paid)}\n`
    + `${s.closing >= 0 ? 'Balance owing' : 'Paid ahead'}: ${naira(Math.abs(s.closing))}${bank}\nThank you.`;
  const phone = c.phone.replace(/\D/g, '').replace(/^0/, '234');

  return (
    <Page title="Statement" back>
      <div className="grid2 no-print">
        <label className="field"><span>{t('From')}</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field"><span>{t('To')}</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <article className={`doc card style-${business.invoice_style ?? 'simple'}`} style={{ ['--accent' as string]: business.invoice_color ?? '#1f7a4d' }}>
        <DocHeader business={business} />
        <div className="doc-title">
          <h1>{t('STATEMENT')}</h1>
          <p>{longDate(start)} to {longDate(end)}</p>
        </div>
        <div className="doc-to">
          <small className="muted">{t('Customer')}</small>
          <strong>{c.name}</strong>
          {c.address && <span>{c.address}</span>}
          {c.phone && <span>{c.phone}</span>}
        </div>
        <table className="doc-lines">
          <thead><tr><th>{t('Date')}</th><th>{t('Details')}</th><th>{t('Bought')}</th><th>{t('Paid')}</th><th>{t('Balance')}</th></tr></thead>
          <tbody>
            <tr><td>{longDate(start)}</td><td>{t('Owed at the start')}</td><td></td><td></td><td>{naira(s.opening)}</td></tr>
            {s.rows.map((r, i) => (
              <tr key={i}>
                <td>{longDate(r.at)}</td>
                <td>{r.link ? <Link to={r.link}>{r.label}</Link> : r.label}</td>
                <td>{r.charge ? naira(r.charge) : ''}</td>
                <td>{r.credit ? naira(r.credit) : ''}</td>
                <td>{naira(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="doc-sums">
          <p className="line total"><span>{s.closing >= 0 ? 'Balance owing' : 'Paid ahead'}</span><strong>{naira(Math.abs(s.closing))}</strong></p>
        </div>
        {business.bank_account_no && s.closing > 0 && (
          <div className="doc-bank">
            <small className="muted">{t('Pay to')}</small>
            <span>{business.bank_name} · <strong>{business.bank_account_no}</strong></span>
            <span>{business.bank_account_name || business.name}</span>
          </div>
        )}
      </article>
      <div className="row no-print">
        {c.phone && <a className="btn" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">{t('WhatsApp')}</a>}
        <button className="btn primary" onClick={() => window.print()}>{t('Print or PDF')}</button>
      </div>
    </Page>
  );
}
