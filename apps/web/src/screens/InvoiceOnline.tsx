import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { MAX_RECEIPT_PHOTO, shrinkImage } from '../lib/images';
import { fromKobo, toKobo } from '../lib/money';
import { longDate } from '../lib/dates';
import { naira } from '../lib/money';
import { loadSession } from '../lib/session';
import { Icon } from '../components';

interface OnlineInvoice {
  business: { name: string; phone: string; email: string; address: string; logo: string; cac: string; tin: string; bank_name: string; bank_account_no: string; bank_account_name: string };
  invoice: { kind: 'invoice' | 'quote'; number: string; customer: string; issued_on: number; due_on: number | null; discount: number; total: number; note: string; terms: string; status: string; paid: number };
  items: { name: string; qty: number; unit_price: number }[];
}

/** The copy of an invoice or quote that a customer opens from the link the business sent. No login. */
export function InvoiceOnline({ businessId, invoiceId }: { businessId: string; invoiceId: string }) {
  const [data, setData] = useState<OnlineInvoice | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    // The business's own phone sends its login, so opening the link there is not counted as the customer seeing it.
    const token = loadSession()?.token;
    api<OnlineInvoice>(`/public/invoice/${businessId}/${invoiceId}`, { token })
      .then((d) => { setData(d); document.title = `${d.invoice.kind === 'quote' ? 'Quote' : 'Invoice'} ${d.invoice.number} | ${d.business.name}`; })
      .catch((e) => setError(e instanceof ApiError && e.status !== 0 ? 'This invoice link is not open. Ask the business to send it again.' : (e as Error).message));
  }, [businessId, invoiceId]);

  if (error) return <div className="shop"><div className="empty"><span className="empty-icon"><Icon name="file" size={40} /></span><p>{error}</p></div></div>;
  if (!data) return <div className="shop"><p className="muted center">Loading…</p></div>;

  const { business: b, invoice: inv, items } = data;
  const word = inv.kind === 'quote' ? 'Quote' : 'Invoice';
  const subtotal = items.reduce((a, i) => a + Math.round(i.qty * i.unit_price), 0);
  const balance = Math.max(inv.total - inv.paid, 0);
  const paidUp = inv.kind === 'invoice' && balance === 0;

  return (
    <div className="shop online-doc">
      <article className="doc card">
        <header className="doc-head">
          {b.logo && <img className="doc-logo" src={b.logo} alt="" />}
          <div>
            <h2>{b.name}</h2>
            {b.address && <p>{b.address}</p>}
            <p>{[b.phone.replace(/^\+234/, '0'), b.email].filter(Boolean).join(', ')}</p>
            {(b.cac || b.tin) && <p className="muted">{[b.cac && `CAC ${b.cac}`, b.tin && `TIN ${b.tin}`].filter(Boolean).join(', ')}</p>}
          </div>
        </header>
        <div className="doc-title">
          <h1>{word}</h1>
          <p>No. {inv.number}<br />Date: {longDate(inv.issued_on)}{inv.due_on != null && <><br />{inv.kind === 'quote' ? 'Good until' : 'Pay by'}: {longDate(inv.due_on)}</>}</p>
        </div>
        <div className="doc-to">
          <small className="muted">{inv.kind === 'quote' ? 'Prepared for' : 'Bill to'}</small>
          <strong>{inv.customer}</strong>
        </div>
        <table className="doc-lines">
          <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
          <tbody>{items.map((l, i) => <tr key={i}><td>{l.name}</td><td>{l.qty}</td><td>{naira(l.unit_price)}</td><td>{naira(Math.round(l.qty * l.unit_price))}</td></tr>)}</tbody>
        </table>
        <div className="doc-sums">
          {inv.discount > 0 && <><p className="line"><span>Subtotal</span><span>{naira(subtotal)}</span></p><p className="line"><span>Discount</span><span>- {naira(inv.discount)}</span></p></>}
          <p className="line total"><span>Total</span><strong>{naira(inv.total)}</strong></p>
          {inv.kind === 'invoice' && inv.paid > 0 && <><p className="line"><span>Paid</span><span>{naira(inv.paid)}</span></p><p className="line"><span>Still to pay</span><strong>{naira(balance)}</strong></p></>}
        </div>
        {paidUp && <p className="good center"><strong>Paid in full. Thank you.</strong></p>}
        {inv.kind === 'invoice' && !paidUp && b.bank_account_no && (
          <div className="doc-bank">
            <small className="muted">Pay to</small>
            <span>{b.bank_name}, <strong>{b.bank_account_no}</strong></span>
            <span>{b.bank_account_name || b.name}</span>
          </div>
        )}
        {inv.note && <p>{inv.note}</p>}
        {inv.terms && <p className="muted doc-terms">{inv.terms}</p>}
      </article>
      {inv.kind === 'invoice' && !paidUp && inv.status !== 'cancelled' && <ProofForm businessId={businessId} invoiceId={invoiceId} balance={balance} />}
      <div className="row no-print">
        <button className="btn" onClick={() => window.print()}><Icon name="print" size={18} />Print or save as PDF</button>
        {b.phone && <a className="btn" href={`https://wa.me/${b.phone.replace(/\D/g, '').replace(/^0/, '234')}?text=${encodeURIComponent(`Hello ${b.name}, about ${word.toLowerCase()} ${inv.number}: `)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} />Message {b.name}</a>}
      </div>
      <p className="shop-foot muted center"><img src="/favicon.svg" alt="" width={16} height={16} className="made-mark" />Made with Kirgasolve</p>
    </div>
  );
}

/** The customer tells the business they paid by transfer, with a photo of the slip. The business checks and confirms. */
function ProofForm({ businessId, invoiceId, balance }: { businessId: string; invoiceId: string; balance: number }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(fromKobo(balance));
  const [payer, setPayer] = useState('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [state, setState] = useState<'' | 'sending' | 'sent'>('');
  const [error, setError] = useState('');
  if (state === 'sent') return <p className="good center no-print">Thank you. The business will check the payment and confirm it.</p>;
  if (!open) return <div className="row no-print"><button className="btn primary" onClick={() => setOpen(true)}>I have paid, send proof</button></div>;
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const k = toKobo(amount);
    if (!k || k <= 0) return setError('Enter the amount you paid.');
    if (!payer.trim()) return setError('Enter the name on the payment.');
    setState('sending');
    try {
      await api(`/public/invoice/${businessId}/${invoiceId}/proof`, { method: 'POST', body: { amount: k, payer: payer.trim(), note: note.trim(), photo } });
      setState('sent');
    } catch (err) {
      setState('');
      setError((err as Error).message);
    }
  }
  return (
    <form className="card form no-print" onSubmit={submit}>
      <h2>Send proof of payment</h2>
      <label className="field"><span>Amount you paid (₦)</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="field"><span>Name on the payment</span><input value={payer} onChange={(e) => setPayer(e.target.value)} /></label>
      <label className="field"><span>Note (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bank and time of transfer" /></label>
      <label className="field"><span>Photo or screenshot of the transfer (optional)</span>
        <input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setPhoto(await shrinkImage(f, { sizes: [1000, 800, 600], maxChars: MAX_RECEIPT_PHOTO, photo: true })); } catch { setError('That picture could not be read.'); } } }} />
      </label>
      {photo && <img src={photo} alt="" className="proof-img" />}
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send proof'}</button>
    </form>
  );
}
