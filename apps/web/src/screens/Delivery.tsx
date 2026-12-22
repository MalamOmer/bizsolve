import { useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Icon, Page } from '../components';
import { db } from '../lib/db';
import { longDate } from '../lib/dates';
import { loadSession } from '../lib/session';
import { DocHeader } from './Invoices';
import { t } from '../lib/i18n';

interface NoteLine { name: string; qty: number }

/**
 * A delivery note for goods sent out: what went, to whom, and space for the person who receives them
 * to sign. It shows no prices, so the driver or the customer's staff can carry it.
 */
export function DeliveryNote({ from }: { from: 'sale' | 'invoice' }) {
  const { id = '' } = useParams();
  const business = loadSession()?.business;
  const data = useLiveQuery(async () => {
    if (from === 'sale') {
      const sale = await db.sales.get(id);
      if (!sale) return null;
      const lines = await db.sale_items.where('sale_id').equals(id).filter((l) => !l.deleted).toArray();
      const customer = sale.customer_id ? await db.customers.get(sale.customer_id) : undefined;
      return { number: sale.receipt_no, at: sale.created_at, customer, lines: lines.map((l): NoteLine => ({ name: l.name, qty: l.qty })) };
    }
    const inv = await db.invoices.get(id);
    if (!inv) return null;
    const lines = await db.invoice_items.where('invoice_id').equals(id).filter((l) => !l.deleted).toArray();
    const customer = await db.customers.get(inv.customer_id);
    return { number: inv.number, at: inv.issued_on, customer, lines: lines.map((l): NoteLine => ({ name: l.name, qty: l.qty })) };
  }, [id, from]);

  if (!business || data === undefined) return null;
  if (data === null) return <Page title="Delivery note" back><p>{t('This record is not on this phone.')}</p></Page>;
  const count = data.lines.reduce((s, l) => s + l.qty, 0);

  return (
    <Page title="Delivery note" back>
      <article className="doc card">
        <DocHeader business={business} />
        <div className="doc-title">
          <h1>{t('DELIVERY NOTE')}</h1>
          <p>{t('For')} {data.number}<br />{t('Date')}: {longDate(Date.now())}<br />{t('Sold on')}: {longDate(data.at)}</p>
        </div>
        <div className="doc-to">
          <small className="muted">{t('Deliver to')}</small>
          <strong>{data.customer?.name ?? t('Walk-in customer')}</strong>
          {data.customer?.address && <span>{data.customer.address}</span>}
          {data.customer?.phone && <span>{data.customer.phone}</span>}
        </div>
        <table className="doc-lines">
          <thead><tr><th>{t('Item')}</th><th>{t('Qty')}</th><th>{t('Received')}</th></tr></thead>
          <tbody>{data.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td>{l.qty}</td><td className="tick-box" /></tr>)}</tbody>
        </table>
        <p className="muted">{t('{n} items in all', { n: count })}</p>
        <div className="sign-row">
          <p>{t('Delivered by')}<span /></p>
          <p>{t('Received by')}<span /></p>
          <p>{t('Date and time')}<span /></p>
        </div>
      </article>
      <div className="actions no-print">
        <button className="btn primary" onClick={() => window.print()}><Icon name="print" size={18} />{t('Print delivery note')}</button>
      </div>
    </Page>
  );
}
