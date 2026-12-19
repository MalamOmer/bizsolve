import { useParams, Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Icon, Page } from '../components';
import { db } from '../lib/db';
import { dateTime } from '../lib/dates';
import { naira } from '../lib/money';
import { loadSession } from '../lib/session';

const METHOD: Record<string, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS', credit: 'Credit' };

export function Receipt() {
  const { id = '' } = useParams();
  const session = loadSession();
  const data = useLiveQuery(async () => {
    const sale = await db.sales.get(id);
    if (!sale) return null;
    const lines = await db.sale_items.where('sale_id').equals(id).filter((l) => !l.deleted).toArray();
    const customer = sale.customer_id ? await db.customers.get(sale.customer_id) : undefined;
    return { sale, lines, customer };
  }, [id]);

  if (data === undefined) return null;
  if (data === null) return <Page title="Receipt" back><p>Receipt not found.</p></Page>;
  const { sale, lines, customer } = data;
  const balance = sale.total - sale.paid;

  const text = [
    `*${session?.business.name ?? 'Receipt'}*`,
    `Receipt ${sale.receipt_no}`,
    dateTime(sale.created_at),
    '',
    ...lines.map((l) => `${l.qty} × ${l.name}  ${naira(Math.round(l.qty * l.unit_price))}`),
    '',
    `Total: ${naira(sale.total)}`,
    `Paid: ${naira(sale.paid)} (${METHOD[sale.payment_method]})`,
    ...(balance > 0 ? [`Balance owing: ${naira(balance)}`] : []),
    '',
    'Thank you for your patronage.',
  ].join('\n');

  function share() {
    if (navigator.share) {
      navigator.share({ text }).catch(() => {});
      return;
    }
    const phone = customer?.phone.replace(/\D/g, '').replace(/^0/, '234');
    window.open(`https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}`, '_blank');
  }

  return (
    <Page title="Receipt" back>
      <article className="receipt card">
        <h2>{session?.business.name}</h2>
        <p className="muted">
          No. {sale.receipt_no} · {dateTime(sale.created_at)}
        </p>
        {customer && <p>Customer: {customer.name}</p>}
        <ul className="list">
          {lines.map((l) => (
            <li key={l.id} className="line">
              <span>
                {l.qty} × {l.name}
              </span>
              <span>{naira(Math.round(l.qty * l.unit_price))}</span>
            </li>
          ))}
        </ul>
        <div className="total">
          <span>Total</span>
          <strong>{naira(sale.total)}</strong>
        </div>
        <p>
          Paid {naira(sale.paid)} by {METHOD[sale.payment_method]}
        </p>
        {balance > 0 && <p className="warn">Balance owing: {naira(balance)}</p>}
        <p className="muted center">Thank you for your patronage.</p>
      </article>
      <div className="grid2 no-print">
        <button className="btn primary" onClick={share}><Icon name="share" size={18} /> Share</button>
        <button className="btn" onClick={() => window.print()}><Icon name="print" size={18} /> Print</button>
      </div>
      <Link to="/sell" className="btn big block no-print">New sale</Link>
    </Page>
  );
}
