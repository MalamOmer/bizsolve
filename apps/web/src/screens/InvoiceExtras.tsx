import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Empty, Field, Page } from '../components';
import { db, newId, save, type Invoice, type Sale } from '../lib/db';
import { dateTime, fromDateInput, longDate, startOf, toDateInput } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { nextNumber } from '../lib/invoices';
import { useBalances } from '../lib/queries';
import { can } from '../lib/session';
import { t } from '../lib/i18n';

/**
 * Proofs of payment the customer sent from the online invoice. Confirming one records the payment;
 * check the money is in the account first, because a slip can be faked.
 */
export function ProofsCard({ inv, sale, balance }: { inv: Invoice; sale: Sale | undefined; balance: number }) {
  const proofs = useLiveQuery(() => db.payment_proofs.where('invoice_id').equals(inv.id).filter((p) => !p.deleted).reverse().sortBy('created_at'), [inv.id]);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  if (!proofs?.length) return null;
  const waiting = proofs.filter((p) => p.status === 'new');

  async function confirm(id: string) {
    const p = proofs!.find((x) => x.id === id);
    if (!p || !sale) return;
    const paymentId = newId();
    const amount = Math.min(p.amount, Math.max(balance, 0)) || p.amount;
    await save({
      payments: [{ id: paymentId, customer_id: inv.customer_id, sale_id: sale.id, amount, method: 'transfer', account_id: accountId, note: `Invoice ${inv.number}, paid by ${p.payer}` }],
      payment_proofs: [{ ...p, status: 'confirmed', payment_id: paymentId }],
    });
    setOpen(null);
  }

  return (
    <section className="card">
      <h2>{t('Proof of payment')}</h2>
      {waiting.length > 0 && <p className="notice">{t('Check that the money is in your account before you confirm. A photo of a slip can be faked.')}</p>}
      {proofs.map((p) => (
        <div key={p.id} className="list-row">
          <span className="grow">
            <strong>{naira(p.amount)}</strong> {t('from {name}', { name: p.payer })}
            <small>{dateTime(p.created_at)}{p.note ? ` · ${p.note}` : ''}</small>
            {p.photo && <img src={p.photo} alt={t('Payment slip')} className="proof-img" />}
            {open === p.id && (
              <span className="stack">
                <AccountPicker method="transfer" value={accountId} onChange={setAccountId} />
                <span className="row">
                  <button className="btn primary small" onClick={() => void confirm(p.id)}>{t('Yes, the money came in')}</button>
                  <button className="btn small" onClick={() => setOpen(null)}>{t('Back')}</button>
                </span>
              </span>
            )}
          </span>
          {p.status === 'new' && open !== p.id && can('invoices') && (
            <span className="row">
              <button className="btn small primary" onClick={() => setOpen(p.id)}>{t('Confirm')}</button>
              <button className="btn small" onClick={() => void save({ payment_proofs: [{ ...p, status: 'rejected' }] })}>{t('Not received')}</button>
            </span>
          )}
          {p.status !== 'new' && <small className={`tag ${p.status === 'confirmed' ? 'good' : 'muted'}`}>{t(p.status === 'confirmed' ? 'Confirmed' : 'Not received')}</small>}
        </div>
      ))}
    </section>
  );
}

/** Credit notes: money taken off what a customer owes, for goods sent back, a price mistake or goodwill. */
export function CreditNotes() {
  const rows = useLiveQuery(async () => {
    const notes = (await db.credit_notes.toArray()).filter((c) => !c.deleted).sort((a, b) => b.issued_on - a.issued_on);
    const customers = new Map((await db.customers.toArray()).map((c) => [c.id, c.name]));
    return notes.map((n) => ({ n, name: customers.get(n.customer_id) ?? t('Customer') }));
  });
  if (!rows) return null;
  return (
    <Page title="Credit notes" back action={can('invoices') ? <Link className="btn small primary" to="/credit-notes/new">{t('+ Credit note')}</Link> : undefined}>
      {rows.length === 0 && <Empty icon="file">{t('A credit note takes money off what a customer owes, for goods sent back or a price mistake. Any extra stays as credit they can spend.')}</Empty>}
      <ul className="list card">
        {rows.map(({ n, name }) => (
          <li key={n.id}>
            <Link to={`/debts/${n.customer_id}`}>
              <span>{n.number} · {name}<br /><small className="muted">{longDate(n.issued_on)}{n.reason ? ` · ${n.reason}` : ''}</small></span>
              <strong>{naira(n.amount)}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}

export function CreditNoteForm() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const invoiceId = params.get('invoice');
  const data = useLiveQuery(async () => ({
    customers: (await db.customers.orderBy('name').toArray()).filter((c) => !c.deleted),
    invoice: invoiceId ? await db.invoices.get(invoiceId) : undefined,
    numbers: (await db.credit_notes.toArray()).map((c) => c.number),
  }), [invoiceId]);
  const balances = useBalances();
  const [customerId, setCustomerId] = useState(params.get('customer') ?? '');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [day, setDay] = useState(toDateInput(startOf('today')));
  const [error, setError] = useState('');
  if (!data || !balances) return null;
  const cid = data.invoice?.customer_id ?? customerId;
  const owes = balances.get(cid) ?? 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const k = toKobo(amount);
    if (!cid) return setError(t('Pick the customer.'));
    if (!k || k <= 0) return setError(t('Enter the amount.'));
    if (!reason.trim()) return setError(t('Say why, so the customer and your records know.'));
    const on = fromDateInput(day);
    if (on === null) return setError(t('Pick the date.'));
    await save({ credit_notes: [{ id: newId(), number: nextNumber('CN', data!.numbers), customer_id: cid, invoice_id: data!.invoice?.id ?? null, sale_id: data!.invoice?.sale_id ?? null, amount: k, reason: reason.trim(), issued_on: on }] });
    navigate(`/debts/${cid}`, { replace: true });
  }

  return (
    <Page title="New credit note" back>
      <form className="card form" onSubmit={submit}>
        {data.invoice ? <p>{t('For invoice {number}', { number: data.invoice.number })}</p> : (
          <Field label="Customer">
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">{t('Pick a customer')}</option>
              {data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        {cid && <p className="muted">{owes > 0 ? t('Owes {amount} now.', { amount: naira(owes) }) : owes < 0 ? t('Has {amount} credit now.', { amount: naira(-owes) }) : t('Owes nothing now.')}</p>}
        <Field label="Amount (₦)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={owes > 0 ? fromKobo(owes) : ''} /></Field>
        <Field label="Reason"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Goods sent back, price mistake')} /></Field>
        <Field label="Date"><input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save credit note')}</button>
        <p className="muted">{t('This takes the amount off what the customer owes. If it is more than they owe, the rest stays as credit for their next purchase.')}</p>
      </form>
    </Page>
  );
}
