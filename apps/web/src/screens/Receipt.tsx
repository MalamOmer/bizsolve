import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Field, Icon, Page } from '../components';
import { db, getMeta, newId, save, type ReturnMethod } from '../lib/db';
import { dateTime } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { can, has, loadSession, roleOf } from '../lib/session';
import { useApproval } from '../parts';
import { syncNow } from '../lib/sync';
import { DocHeader } from './Invoices';
import { canBluetooth, printBluetooth } from '../lib/printer';
import { t } from '../lib/i18n';

const METHOD: Record<string, string> = { cash: 'Cash', transfer: 'Transfer', pos: 'POS', ussd: 'USSD', credit: 'Credit', split: 'Split' };
const CHANNEL: Record<string, string> = { shop: 'Shop', whatsapp: 'WhatsApp', instagram: 'Instagram', phone: 'Phone call', market: 'Market', other: 'Other' };

function useSale(id: string) {
  return useLiveQuery(async () => {
    const sale = await db.sales.get(id);
    if (!sale) return null;
    const lines = await db.sale_items.where('sale_id').equals(id).filter((l) => !l.deleted).toArray();
    const customer = sale.customer_id ? await db.customers.get(sale.customer_id) : undefined;
    const returns = await db.sale_returns.where('sale_id').equals(id).filter((r) => !r.deleted).toArray();
    const backMoves = await db.stock_moves.where('sale_id').equals(id).filter((m) => !m.deleted && m.reason === 'return').toArray();
    const returned = new Map<string, number>();
    for (const m of backMoves) returned.set(m.item_id, (returned.get(m.item_id) ?? 0) + m.qty_change);
    return { sale, lines, customer, returns, returned };
  }, [id]);
}

export function Receipt() {
  const { id = '' } = useParams();
  const session = loadSession();
  const data = useSale(id);
  const [confirming, setConfirming] = useState(false);
  const [printMsg, setPrintMsg] = useState('');
  const approval = useApproval();
  const cashier = roleOf(session) === 'cashier';

  if (data === undefined) return null;
  if (data === null) return <Page title="Receipt" back><p>{t('Receipt not found.')}</p></Page>;
  const { sale, lines, customer, returns } = data;
  const balance = sale.total - sale.paid;
  const discount = sale.discount ?? 0;
  const refunded = returns.reduce((a, r) => a + r.refund, 0);
  const paidHow = sale.payment_method === 'split' && sale.parts?.length
    ? sale.parts.map((p) => `${METHOD[p.method]} ${naira(p.amount)}`).join(' + ')
    : METHOD[sale.payment_method];

  const business = session!.business;
  const branded = has('receipt_branding');
  const thanks = (branded && business.receipt_note) || 'Thank you for your patronage.';
  const text = [
    `*${business.name ?? 'Receipt'}*`,
    ...(branded && business.address ? [business.address] : []),
    ...(branded && business.phone ? [business.phone.replace(/^\+234/, '0')] : []),
    `Receipt ${sale.receipt_no}`,
    dateTime(sale.created_at),
    ...(sale.cancelled_at ? ['CANCELLED'] : []),
    '',
    ...lines.map((l) => `${l.qty} × ${l.name}  ${naira(Math.round(l.qty * l.unit_price))}`),
    '',
    ...(discount ? [`Discount: ${naira(discount)}`] : []),
    `Total: ${naira(sale.total)}`,
    `Paid: ${naira(sale.paid)} (${paidHow})`,
    ...(balance > 0 ? [`Balance owing: ${naira(balance)}`] : []),
    ...(refunded ? [`Returned: ${naira(refunded)}`] : []),
    '',
    thanks,
  ].join('\n');

  function share() {
    if (navigator.share) {
      navigator.share({ text }).catch(() => {});
      return;
    }
    const phone = customer?.phone.replace(/\D/g, '').replace(/^0/, '234');
    window.open(`https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}`, '_blank');
  }

  const plainText = text.replace(/\*/g, '');
  const customerPhone = customer?.phone?.replace(/[^\d+]/g, '') ?? '';
  const smsLink = `sms:${customerPhone}?body=${encodeURIComponent(plainText)}`;
  const mailLink = `mailto:${encodeURIComponent(customer?.email ?? '')}?subject=${encodeURIComponent(`Receipt ${sale.receipt_no} from ${business.name}`)}&body=${encodeURIComponent(plainText)}`;

  async function printBt() {
    setPrintMsg('');
    try {
      await printBluetooth({
        head: [business.name, ...(branded && business.address ? [business.address] : []), ...(branded && business.phone ? [business.phone.replace(/^\+234/, '0')] : [])],
        meta: [`Receipt ${sale.receipt_no}`, dateTime(sale.created_at), ...(sale.cancelled_at ? ['CANCELLED'] : []), ...(customer ? [`Customer: ${customer.name}`] : [])],
        lines: lines.map((l) => ({ left: `${l.qty} x ${l.name}`, right: naira(Math.round(l.qty * l.unit_price)) })),
        totals: [
          { left: 'Total', right: naira(sale.total) },
          ...(discount ? [{ left: 'Discount', right: naira(discount) }] : []),
          ...(sale.vat ? [{ left: 'VAT included', right: naira(sale.vat) }] : []),
          { left: `Paid (${paidHow})`, right: naira(sale.paid) },
          ...(balance > 0 ? [{ left: 'Balance owing', right: naira(balance) }] : []),
          ...(refunded ? [{ left: 'Returned', right: naira(refunded) }] : []),
        ],
        foot: [thanks],
      }, { drawer: (await getMeta<boolean>('cash_drawer', false)) && (sale.payment_method === 'cash' || (sale.parts ?? []).some((p) => p.method === 'cash')) });
      setPrintMsg('Printed.');
    } catch (e) {
      const m = (e as Error).message;
      // Closing the printer list is not an error worth showing.
      if (!/cancel/i.test(m) && (e as Error).name !== 'NotFoundError') setPrintMsg(m);
    }
  }

  async function cancel() {
    // A cashier's cancel needs the owner or a manager to type their PIN.
    const ok = cashier ? await approval.request(t('Cancel receipt {no} for {total}.', { no: sale.receipt_no, total: naira(sale.total) })) : null;
    if (cashier && !ok) return;
    await save({ sales: [{ ...sale, cancelled_at: Date.now(), ...(ok ? { approval: ok.approval } : {}) }] });
    if (ok) void syncNow();
    setConfirming(false);
  }

  const mayChange = (can('discount') || cashier) && !sale.cancelled_at;

  return (
    <Page title="Receipt" back>
      {approval.sheet}
      <article className="receipt card">
        <DocHeader business={business} branded={branded} />
        <p className="muted">
          No. {sale.receipt_no} · {dateTime(sale.created_at)}
          {sale.channel && sale.channel !== 'shop' ? ` · ${CHANNEL[sale.channel]}` : ''}
        </p>
        {sale.cancelled_at && <p><span className="tag-cancelled">Cancelled {dateTime(sale.cancelled_at)}</span></p>}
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
        {discount > 0 && (
          <div className="line">
            <span>{t('Discount')}</span>
            <span>- {naira(discount)}</span>
          </div>
        )}
        <div className="total">
          <span>{t('Total')}</span>
          <strong>{naira(sale.total)}</strong>
        </div>
        <p>
          Paid {naira(sale.paid)} by {paidHow}
        </p>
        {balance > 0 && <p className="warn">Balance owing: {naira(balance)}</p>}
        {returns.map((r) => (
          <p key={r.id} className="muted">
            Goods returned {dateTime(r.returned_on)}: {naira(r.refund)} {r.method === 'credit' ? 'taken off what they owe' : `paid back by ${METHOD[r.method]}`}
          </p>
        ))}
        {sale.note && <p className="muted">Note: {sale.note}</p>}
        {(sale.vat ?? 0) > 0 && <p className="muted">VAT included: {naira(sale.vat!)}</p>}
        {sale.invoice_id && <p className="no-print">{t('This sale is')} <Link to={`/invoices/${sale.invoice_id}`}>invoice {sale.receipt_no}</Link>.</p>}
        <p className="muted center">{thanks}</p>
      </article>
      <div className="grid2 no-print">
        <button className="btn primary" onClick={share}><Icon name="share" size={18} /> {t('Share')}</button>
        <button className="btn" onClick={() => window.print()}><Icon name="print" size={18} /> {t('Print')}</button>
      </div>
      <div className="send-row no-print" aria-label="Send the receipt">
        <a className="btn small" href={`https://wa.me/${customerPhone.replace(/^\+/, '').replace(/^0/, '234')}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} />{t('WhatsApp')}</a>
        <a className="btn small" href={smsLink}><Icon name="phone" size={18} />{t('SMS')}</a>
        <a className="btn small" href={mailLink}><Icon name="file" size={18} />{t('Email')}</a>
        {canBluetooth() && <button className="btn small" onClick={printBt}><Icon name="print" size={18} />{t('Bluetooth printer')}</button>}
      </div>
      {printMsg && <p className={printMsg === 'Printed.' ? 'muted no-print' : 'warn no-print'}>{printMsg}</p>}
      {mayChange && (
        <div className="grid2 no-print">
          <Link to={`/receipt/${sale.id}/return`} className="btn">{t('Goods returned')}</Link>
          {returns.length === 0 && !confirming && <button className="btn" onClick={() => setConfirming(true)}>{t('Cancel sale')}</button>}
          {confirming && <button className="btn danger" onClick={cancel}>{t('Yes, cancel it')}</button>}
        </div>
      )}
      {confirming && <p className="muted no-print">{t('The goods go back into stock and the sale stops counting in sales, money and debts. It stays on record as cancelled.')}</p>}
      <Link to={`/receipt/${sale.id}/delivery`} className="btn block no-print">{t('Delivery note')}</Link>
      <Link to="/sell" className="btn big block no-print">{t('New sale')}</Link>
    </Page>
  );
}

/** Records goods brought back from a sale: what comes back into stock, and the money paid back. */
export function ReturnForm() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const data = useSale(id);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [refund, setRefund] = useState<string | null>(null);
  const [method, setMethod] = useState<ReturnMethod>('cash');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const approval = useApproval();

  if (!data) return null;
  const { sale, lines, customer, returned } = data;
  // Share any discount across the goods, so the refund matches what was paid for them.
  const subtotal = lines.reduce((a, l) => a + Math.round(l.qty * l.unit_price), 0);
  const ratio = subtotal ? sale.total / subtotal : 1;
  const left = (l: (typeof lines)[number]) => (l.item_id ? l.qty - (returned.get(l.item_id) ?? 0) : l.qty);
  const worth = Math.round(lines.reduce((a, l) => a + (qty[l.id] ?? 0) * l.unit_price, 0) * ratio);
  const refundText = refund ?? (worth ? fromKobo(worth) : '');
  const methods: [ReturnMethod, string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']];
  if (customer) methods.push(['credit', 'Off their debt']);

  async function submit() {
    setError('');
    const chosen = lines.filter((l) => (qty[l.id] ?? 0) > 0);
    if (!chosen.length) return setError('Choose what was brought back.');
    const k = toKobo(refundText || '0');
    if (k === null) return setError('The amount paid back is not correct.');
    const cashier = roleOf(loadSession()) === 'cashier';
    const ok = cashier ? await approval.request(t('Goods returned on receipt {no}, {refund} paid back.', { no: sale.receipt_no, refund: naira(k) })) : null;
    if (cashier && !ok) return;
    const signed = ok ? { approval: ok.approval } : {};
    const returnId = newId();
    await save({
      sale_returns: [{ id: returnId, sale_id: sale.id, refund: k, method, account_id: method === 'credit' ? null : accountId, note: note.trim(), returned_on: Date.now(), ...signed }],
      stock_moves: chosen
        .filter((l) => l.item_id)
        .map((l) => ({ item_id: l.item_id!, qty_change: qty[l.id]!, reason: 'return' as const, sale_id: sale.id, return_id: returnId, note: '', ...signed })),
    });
    if (ok) void syncNow();
    navigate(`/receipt/${sale.id}`, { replace: true });
  }

  return (
    <Page title="Goods returned" back>
      {approval.sheet}
      <p className="muted">Receipt {sale.receipt_no}. Choose what the customer brought back.</p>
      <ul className="list card">
        {lines.map((l) => {
          const max = left(l);
          const n = qty[l.id] ?? 0;
          return (
            <li key={l.id} className="line">
              <span>{l.name} <small className="muted">{max} of {l.qty} can come back</small></span>
              <span className="qty">
                <button className="icon-btn" disabled={n <= 0} onClick={() => setQty({ ...qty, [l.id]: n - 1 })} aria-label="Less"><Icon name="minus" size={18} /></button>
                <strong>{n}</strong>
                <button className="icon-btn" disabled={n >= max} onClick={() => setQty({ ...qty, [l.id]: n + 1 })} aria-label="More"><Icon name="plus" size={18} /></button>
              </span>
            </li>
          );
        })}
      </ul>
      <section className="card">
        <Field label="Money paid back" hint={worth ? `The goods were sold for ${naira(worth)}.` : undefined}>
          <input inputMode="decimal" placeholder="₦0" value={refundText} onChange={(e) => setRefund(e.target.value)} />
        </Field>
        <Field label="How?">
          <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={methods} />
          {method !== 'credit' && <AccountPicker method={method} value={accountId} onChange={setAccountId} />}
        </Field>
        <Field label="Reason (optional)">
          <input placeholder="For example: wrong size" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big block" onClick={submit}>{t('Save return')}</button>
      </section>
    </Page>
  );
}
