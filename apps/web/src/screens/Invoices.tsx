import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Page, Stat } from '../components';
import { db, newId, remove, save, type Customer, type Invoice, type InvoiceItem, type InvoiceKind, type PayMethod } from '../lib/db';
import { addDays, fromDateInput, longDate, startOf, toDateInput } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { invoiceLink, lineTotal, nextNumber, paidOn, reminderDue, reminderText, shareText, stateOf, STATE_LABEL, STATE_TONE, totals, type State } from '../lib/invoices';
import { useItems } from '../lib/queries';
import { can, loadSession, type Business } from '../lib/session';
import { syncNow } from '../lib/sync';
import { runRecurring, nextRepeat } from '../lib/recurring';
import { ProofsCard } from './InvoiceExtras';
import { t } from '../lib/i18n';

const METHODS: [PayMethod, string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']];

/** Every invoice and quote with its customer, what has been paid and where it stands. */
export function useInvoices() {
  return useLiveQuery(async () => {
    const invoices = (await db.invoices.toArray()).filter((i) => !i.deleted);
    const customers = new Map((await db.customers.toArray()).map((c) => [c.id, c]));
    const saleIds = invoices.map((i) => i.sale_id).filter((x): x is string => !!x);
    const sales = new Map((await db.sales.bulkGet(saleIds)).filter((s) => !!s).map((s) => [s!.id, s!]));
    const payments = saleIds.length ? await db.payments.filter((p) => !!p.sale_id && sales.has(p.sale_id)).toArray() : [];
    const returns = saleIds.length ? await db.sale_returns.where('sale_id').anyOf(saleIds).toArray() : [];
    const now = Date.now();
    return invoices
      .map((inv) => {
        const paid = paidOn(inv.sale_id ? sales.get(inv.sale_id) : undefined, payments, returns);
        const { state, balance } = stateOf(inv, paid, now);
        return { inv, customer: customers.get(inv.customer_id), paid, state, balance, remind: reminderDue(inv, balance, now) };
      })
      .sort((a, b) => b.inv.issued_on - a.inv.issued_on || b.inv.number.localeCompare(a.inv.number));
  });
}

function phoneFor(c: Customer | undefined): string {
  return (c?.phone ?? '').replace(/\D/g, '').replace(/^0/, '234');
}

function Tag({ state }: { state: State }) {
  return <small className={`tag ${STATE_TONE[state]}`}>{STATE_LABEL[state]}</small>;
}

export function InvoiceList() {
  const all = useInvoices();
  const [kind, setKind] = useState<InvoiceKind>('invoice');
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'overdue' | 'paid' | 'draft'>('all');
  useEffect(() => { const s = loadSession(); if (s && can('invoices')) void runRecurring(s.business); }, []);
  if (!all) return null;
  const repeats = all.filter((x) => x.inv.repeat_of && x.inv.status === 'draft');
  const mine = all.filter((x) => x.inv.kind === kind);
  const unpaid = all.filter((x) => x.inv.kind === 'invoice' && (x.state === 'sent' || x.state === 'viewed' || x.state === 'part_paid' || x.state === 'overdue'));
  const overdue = unpaid.filter((x) => x.state === 'overdue');
  const reminders = all.filter((x) => x.remind);
  const shown = mine.filter((x) =>
    filter === 'all' ? true
      : filter === 'unpaid' ? unpaid.includes(x)
        : filter === 'overdue' ? x.state === 'overdue'
          : filter === 'paid' ? x.state === 'paid' || x.state === 'accepted'
            : x.state === 'draft');

  return (
    <Page title="Invoices and quotes" back action={<Link className="btn small primary" to={`/invoices/new?kind=${kind}`}>+ {t(kind === 'quote' ? 'Quote' : kind === 'order' ? 'Order' : 'Invoice')}</Link>}>
      {repeats.length > 0 && <p className="notice">{t('{n} repeat invoices are ready. Check each one and send it.', { n: repeats.length })}</p>}
      <div className="stats">
        <Stat label="Waiting to be paid" value={naira(unpaid.reduce((a, x) => a + x.balance, 0))} tone={unpaid.length ? 'warn' : undefined} />
        <Stat label="Overdue" value={naira(overdue.reduce((a, x) => a + x.balance, 0))} tone={overdue.length ? 'bad' : undefined} />
      </div>
      {reminders.length > 0 && (
        <section className="card">
          <h2>{t('Reminders for today')}</h2>
          <ul className="list">
            {reminders.map((x) => (
              <li key={x.inv.id}><Link to={`/invoices/${x.inv.id}`}><span>{x.inv.number} · {x.customer?.name}</span><strong className="warn">{naira(x.balance)} ›</strong></Link></li>
            ))}
          </ul>
        </section>
      )}
      <Choice value={kind} onChange={(k) => { setKind(k); setFilter('all'); }} options={[['invoice', 'Invoices'], ['quote', 'Quotes'], ['order', 'Orders']]} />
      {kind === 'invoice' && (
        <div className="chips">
          {([['all', 'All'], ['unpaid', 'Unpaid'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['draft', 'Drafts']] as const).map(([k, label]) => (
            <button key={k} type="button" className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
      )}
      {shown.length === 0 && (
        <Empty>{t(kind === 'quote' ? 'Send a customer a price offer, then turn it into an invoice in one tap.' : kind === 'order' ? 'Write down what a customer ordered before you deliver. Send a delivery note, then turn it into an invoice.' : 'Make an invoice for goods or work you give now and get paid for later.')}</Empty>
      )}
      <ul className="list card">
        {shown.map((x) => (
          <li key={x.inv.id}>
            <Link to={`/invoices/${x.inv.id}`}>
              <span>
                {x.inv.number} · {x.customer?.name ?? 'Customer'}
                <br /><small className="muted">{longDate(x.inv.issued_on)}{x.inv.repeat && x.inv.repeat !== 'none' ? ` · ${t(x.inv.repeat === 'weekly' ? 'Every week' : 'Every month')}` : ''}</small> <Tag state={x.state} />
              </span>
              <strong>{naira(x.state === 'part_paid' || x.state === 'overdue' ? x.balance : x.inv.total)}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}

interface FormLine { key: string; itemId: string | null; name: string; qty: string; price: string }

/** Day a sale made from an invoice counts on: now if the invoice is dated today, otherwise midday of its date. */
function saleTimeFor(issuedOn: number): number {
  return issuedOn === startOf('today') ? Date.now() : issuedOn + 12 * 3_600_000;
}

/**
 * Sends an invoice: it becomes a sale on credit for the customer, so stock goes down and the money shows
 * in debts and reports. A quote only changes status.
 */
async function issue(inv: Invoice): Promise<void> {
  if (inv.status !== 'draft') return;
  const now = Date.now();
  if (inv.kind !== 'invoice') {
    await save({ invoices: [{ ...inv, status: 'sent', sent_at: now }] });
    return;
  }
  const lines = (await db.invoice_items.where('invoice_id').equals(inv.id).toArray()).filter((l) => !l.deleted);
  const items = new Map((await db.items.bulkGet(lines.map((l) => l.item_id).filter((x): x is string => !!x))).filter((i) => !!i).map((i) => [i!.id, i!]));
  const saleId = newId();
  await save({
    sales: [{
      id: saleId, created_at: saleTimeFor(inv.issued_on), receipt_no: inv.number, customer_id: inv.customer_id, total: inv.total, paid: 0,
      payment_method: 'credit', account_id: null, note: inv.note, discount: inv.discount, channel: 'other', parts: null, cancelled_at: null, invoice_id: inv.id,
    }],
    sale_items: lines.map((l) => ({ sale_id: saleId, item_id: l.item_id, name: l.name, qty: l.qty, unit_price: l.unit_price, unit_cost: l.item_id ? items.get(l.item_id)?.cost_price ?? 0 : 0 })),
    stock_moves: lines.filter((l) => l.item_id && items.has(l.item_id)).map((l) => ({ item_id: l.item_id!, qty_change: -l.qty, reason: 'sale' as const, sale_id: saleId, note: '' })),
    invoices: [{ ...inv, status: 'sent', sent_at: now, sale_id: saleId }],
  });
}

export function InvoiceForm() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [params] = useSearchParams();
  const business = loadSession()!.business;
  const items = useItems();
  const customers = useLiveQuery(() => db.customers.orderBy('name').filter((c) => !c.deleted).toArray());
  const numbers = useLiveQuery(async () => (await db.invoices.toArray()).map((i) => i.number));
  const existing = useLiveQuery(async () => {
    if (!id) return null;
    const inv = await db.invoices.get(id);
    const lines = inv ? (await db.invoice_items.where('invoice_id').equals(id).toArray()).filter((l) => !l.deleted) : [];
    return inv ? { inv, lines } : null;
  }, [id]);
  if (customers === undefined || numbers === undefined || existing === undefined || items === undefined) return null;
  if (id && !existing) return <Page title="Invoice" back><p>{t('Not found.')}</p></Page>;
  if (existing && existing.inv.status !== 'draft') {
    return <Page title={existing.inv.number} back><p>{t('This has been sent, so it cannot be changed. Cancel it and make a new one if something is wrong.')}</p></Page>;
  }
  return (
    <InvoiceEditor key={id ?? 'new'} business={business} items={items} customers={customers} numbers={numbers} existing={existing}
      kind={(existing?.inv.kind ?? (params.get('kind') === 'quote' ? 'quote' : params.get('kind') === 'order' ? 'order' : 'invoice'))} customerId={params.get('customer') ?? ''}
      onDone={(invId) => navigate(`/invoices/${invId}`, { replace: true })} />
  );
}

function InvoiceEditor(props: {
  business: Business; items: NonNullable<ReturnType<typeof useItems>>; customers: Customer[]; numbers: string[];
  existing: { inv: Invoice; lines: InvoiceItem[] } | null; kind: InvoiceKind; customerId: string; onDone: (id: string) => void;
}) {
  const { business, items, customers, numbers, existing, kind } = props;
  const today = startOf('today');
  const defaultDays = kind === 'quote' ? 14 : kind === 'order' ? 3 : business.invoice_due_days ?? 7;
  const [repeat, setRepeat] = useState<'none' | 'weekly' | 'monthly'>(existing?.inv.repeat ?? 'none');
  const [customerId, setCustomerId] = useState(existing?.inv.customer_id ?? props.customerId);
  const [newCustomer, setNewCustomer] = useState<{ name: string; phone: string } | null>(null);
  const [issued, setIssued] = useState(toDateInput(existing?.inv.issued_on ?? today));
  const [due, setDue] = useState(existing ? (existing.inv.due_on == null ? '' : toDateInput(existing.inv.due_on)) : toDateInput(addDays(today, defaultDays)));
  const [lines, setLines] = useState<FormLine[]>(() =>
    existing?.lines.length
      ? existing.lines.map((l) => ({ key: l.id, itemId: l.item_id, name: l.name, qty: String(l.qty), price: fromKobo(l.unit_price) }))
      : [{ key: newId(), itemId: null, name: '', qty: '1', price: '' }]);
  const [discount, setDiscount] = useState(existing?.inv.discount ? fromKobo(existing.inv.discount) : '');
  const [note, setNote] = useState(existing?.inv.note ?? '');
  const [terms, setTerms] = useState(existing?.inv.terms ?? business.invoice_terms ?? '');
  const [remind, setRemind] = useState(existing ? existing.inv.remind_on != null : kind === 'invoice');
  const [error, setError] = useState('');
  const byName = useMemo(() => new Map(items.map((i) => [i.name.toLowerCase(), i])), [items]);

  const parsed = lines.map((l) => ({ ...l, q: Number(l.qty), p: toKobo(l.price || '0') }));
  const sums = totals(parsed.map((l) => ({ qty: Number.isFinite(l.q) ? l.q : 0, unit_price: l.p ?? 0 })), toKobo(discount || '0') ?? 0);
  const setLine = (key: string, patch: Partial<FormLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  function typeName(key: string, name: string) {
    const item = byName.get(name.trim().toLowerCase());
    setLine(key, item ? { name: item.name, itemId: item.id, price: fromKobo(item.sell_price) } : { name, itemId: null });
  }

  async function submit(send: boolean) {
    setError('');
    const used = parsed.filter((l) => l.name.trim());
    if (!customerId && !newCustomer?.name.trim()) return setError('Pick the customer.');
    if (!used.length) return setError('Add at least one item or service.');
    for (const l of used) {
      if (!Number.isFinite(l.q) || l.q <= 0) return setError(`Check the quantity for ${l.name}.`);
      if (l.p === null) return setError(`Check the price for ${l.name}.`);
    }
    const issuedOn = fromDateInput(issued);
    if (issuedOn === null) return setError('Pick the date.');
    const dueOn = due ? fromDateInput(due) : null;
    if (due && dueOn === null) return setError('Check the due date.');
    if (dueOn !== null && dueOn < issuedOn) return setError(kind === 'quote' ? 'The "good until" date cannot be before the quote date.' : kind === 'order' ? 'The delivery date cannot be before the order date.' : 'The due date cannot be before the invoice date.');
    if (toKobo(discount || '0') === null) return setError('Check the discount.');

    let cid = customerId;
    if (!cid && newCustomer) {
      cid = newId();
      await save({ customers: [{ id: cid, name: newCustomer.name.trim(), phone: newCustomer.phone.trim(), note: '' }] });
    }
    const invId = existing?.inv.id ?? newId();
    const prefix = kind === 'quote' ? business.quote_prefix || 'QT' : kind === 'order' ? 'SO' : business.invoice_prefix || 'INV';
    const row: Invoice = {
      ...(existing?.inv ?? { created_at: Date.now(), updated_at: Date.now(), deleted: false, sent_at: null, sale_id: null, quote_id: null, reminded_at: null }),
      id: invId, kind, number: existing?.inv.number ?? nextNumber(prefix, numbers), customer_id: cid, issued_on: issuedOn, due_on: dueOn,
      discount: sums.discount, total: sums.total, note: note.trim(), terms: terms.trim(), status: 'draft',
      remind_on: kind === 'invoice' && remind ? dueOn ?? issuedOn : null,
      repeat: kind === 'invoice' ? repeat : 'none',
      next_on: kind === 'invoice' && repeat !== 'none' ? existing?.inv.next_on ?? nextRepeat(issuedOn, repeat) : null,
    };
    const keep = new Set(used.map((l) => l.key));
    await save({
      invoices: [row],
      invoice_items: [
        ...used.map((l) => ({ id: existing?.lines.some((x) => x.id === l.key) ? l.key : newId(), invoice_id: invId, item_id: l.itemId, name: l.name.trim(), qty: l.q, unit_price: l.p! })),
      ],
    });
    // Lines taken off a draft are marked deleted, so other phones drop them too.
    for (const old of existing?.lines ?? []) if (!keep.has(old.id)) await remove('invoice_items', old.id);
    if (send) await issue((await db.invoices.get(invId))!);
    props.onDone(invId);
  }

  const word = kind === 'quote' ? 'quote' : kind === 'order' ? 'order' : 'invoice';
  return (
    <Page title={existing ? `Change ${existing.inv.number}` : `New ${word}`} back>
      <form className="card form" onSubmit={(e: FormEvent) => { e.preventDefault(); void submit(true); }}>
        <Field label="Customer">
          <select value={newCustomer ? '+' : customerId} onChange={(e) => {
            if (e.target.value === '+') { setNewCustomer({ name: '', phone: '' }); setCustomerId(''); } else { setNewCustomer(null); setCustomerId(e.target.value); }
          }}>
            <option value="">{t('Pick a customer')}</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="+">+ New customer</option>
          </select>
        </Field>
        {newCustomer && (
          <div className="grid2">
            <Field label="Name"><input value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} /></Field>
            <Field label="Phone"><input inputMode="tel" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} /></Field>
          </div>
        )}
        <div className="grid2">
          <Field label={kind === 'quote' ? 'Quote date' : kind === 'order' ? 'Order date' : 'Invoice date'}><input type="date" value={issued} onChange={(e) => setIssued(e.target.value)} /></Field>
          <Field label={kind === 'quote' ? 'Price good until' : kind === 'order' ? 'Deliver by' : 'Pay by'}><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        </div>

        <datalist id="invoice-items">{items.map((i) => <option key={i.id} value={i.name} />)}</datalist>
        {lines.map((l) => (
          <div key={l.key} className="inset">
            <Field label="Item or service"><input list="invoice-items" value={l.name} onChange={(e) => typeName(l.key, e.target.value)} placeholder="Type or pick from stock" /></Field>
            <div className="grid2">
              <Field label="Quantity"><input inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></Field>
              <Field label="Price for one (₦)"><input inputMode="decimal" value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value })} /></Field>
            </div>
            <p className="line">
              <span className="muted">{l.itemId ? 'From stock' : 'Not in stock list'}</span>
              <strong>{naira(lineTotal({ qty: Number(l.qty) || 0, unit_price: toKobo(l.price || '0') ?? 0 }))}</strong>
            </p>
            {lines.length > 1 && <button type="button" className="link small danger" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>{t('Remove')}</button>}
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setLines([...lines, { key: newId(), itemId: null, name: '', qty: '1', price: '' }])}>+ Another line</button>

        <Field label="Discount (₦)"><input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></Field>
        <p className="line big"><span>{t('Total')}</span><strong>{naira(sums.total)}</strong></p>
        <Field label="Note to the customer"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Field label="Terms"><textarea rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} /></Field>
        {kind === 'invoice' && (
          <label className="check"><input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} /> {t('Remind me on the pay-by date if it is not paid')}</label>
        )}
        {kind === 'invoice' && (
          <Field label="Repeat" hint={repeat === 'none' ? undefined : t('A new draft is made for you each time. You check it and send it.')}>
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
              <option value="none">{t('Does not repeat')}</option>
              <option value="weekly">{t('Every week')}</option>
              <option value="monthly">{t('Every month')}</option>
            </select>
          </Field>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t(kind === 'quote' ? 'Save quote' : kind === 'order' ? 'Save order' : 'Save invoice')}</button>
        <button type="button" className="btn" onClick={() => void submit(false)}>{t('Save as draft')}</button>
        {kind === 'invoice' && <p className="muted">{t('Saving the invoice takes the goods out of stock and adds the total to what the customer owes.')}</p>}
      </form>
    </Page>
  );
}

/** The business block at the top of an invoice, quote, statement or receipt. */
export function DocHeader({ business, branded = true }: { business: Business; branded?: boolean }) {
  return (
    <header className="doc-head">
      {branded && business.logo && <img className="doc-logo" src={business.logo} alt="" />}
      <div>
        <h2>{business.name}</h2>
        {branded && business.address && <p>{business.address}</p>}
        {branded && <p>{[business.phone?.replace(/^\+234/, '0'), business.email].filter(Boolean).join(' · ')}</p>}
        {branded && (business.cac || business.tin) && (
          <p className="muted">{[business.cac && `CAC ${business.cac}`, business.tin && `TIN ${business.tin}`].filter(Boolean).join(' · ')}</p>
        )}
      </div>
    </header>
  );
}

export function InvoiceView() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const business = loadSession()!.business;
  const data = useLiveQuery(async () => {
    const inv = await db.invoices.get(id);
    if (!inv) return null;
    const lines = (await db.invoice_items.where('invoice_id').equals(id).toArray()).filter((l) => !l.deleted);
    const customer = await db.customers.get(inv.customer_id);
    const sale = inv.sale_id ? await db.sales.get(inv.sale_id) : undefined;
    const payments = sale ? (await db.payments.filter((p) => p.sale_id === sale.id && !p.deleted).toArray()) : [];
    const returns = sale ? await db.sale_returns.where('sale_id').equals(sale.id).toArray() : [];
    const made = inv.kind !== 'invoice' ? await db.invoices.filter((x) => x.quote_id === inv.id && !x.deleted).first() : undefined;
    const from = inv.quote_id ? await db.invoices.get(inv.quote_id) : undefined;
    return { inv, lines, customer, sale, payments, returns, made, from };
  }, [id]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('transfer');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);

  if (data === undefined) return null;
  if (data === null) return <Page title="Invoice" back><p>{t('Not found.')}</p></Page>;
  const { inv, lines, customer, sale, payments, returns, made, from } = data;
  const paid = paidOn(sale, payments, returns);
  const { state, balance } = stateOf(inv, paid);
  const sums = totals(lines, inv.discount);
  const word = inv.kind === 'quote' ? 'Quote' : inv.kind === 'order' ? 'Sales order' : 'Invoice';
  const name = customer?.name ?? 'Customer';
  const link = invoiceLink(business.id, inv.id);
  const text = shareText(inv, lines, business, name, balance, link);
  const style = business.invoice_style ?? 'simple';
  const open = inv.status === 'sent' && inv.kind === 'invoice' && balance > 0;

  async function sendBy(how: 'whatsapp' | 'email' | 'print') {
    if (inv.status === 'draft') await issue(inv);
    // Send it to the cloud now, so the online copy opens when the customer taps the link.
    void syncNow().catch(() => undefined);
    if (how === 'print') {
      window.print();
      return;
    }
    if (how === 'email') {
      window.location.href = `mailto:${customer?.email ?? ''}?subject=${encodeURIComponent(`${word} ${inv.number} from ${business.name}`)}&body=${encodeURIComponent(text)}`;
      return;
    }
    window.open(`https://wa.me/${phoneFor(customer)}?text=${encodeURIComponent(text)}`, '_blank');
  }

  async function pay(e: FormEvent) {
    e.preventDefault();
    const k = toKobo(amount || fromKobo(balance));
    if (!k || !sale) return;
    await save({ payments: [{ customer_id: inv.customer_id, sale_id: sale.id, amount: Math.min(k, balance), method, account_id: accountId, note: `${word} ${inv.number}` }] });
    setAmount('');
  }

  async function remindNow(how: 'whatsapp' | 'sms' | 'email' = 'whatsapp') {
    await save({ invoices: [{ ...inv, reminded_at: Date.now() }] });
    const text = reminderText(inv, business, name, balance);
    if (how === 'sms') window.location.href = `sms:${(customer?.phone ?? '').replace(/[^\d+]/g, '')}?body=${encodeURIComponent(text)}`;
    else if (how === 'email') window.location.href = `mailto:${customer?.email ?? ''}?subject=${encodeURIComponent(`Reminder: ${word} ${inv.number} from ${business.name}`)}&body=${encodeURIComponent(text)}`;
    else window.open(`https://wa.me/${phoneFor(customer)}?text=${encodeURIComponent(text)}`, '_blank');
  }

  async function makeInvoice() {
    const numbers = (await db.invoices.toArray()).map((i) => i.number);
    const invId = newId();
    const today = startOf('today');
    await save({
      invoices: [
        { id: invId, kind: 'invoice', number: nextNumber(business.invoice_prefix || 'INV', numbers), customer_id: inv.customer_id, issued_on: today,
          due_on: addDays(today, business.invoice_due_days ?? 7), discount: inv.discount, total: inv.total, note: inv.note, terms: business.invoice_terms || inv.terms,
          status: 'draft', sent_at: null, sale_id: null, quote_id: inv.id, remind_on: addDays(today, business.invoice_due_days ?? 7), reminded_at: null },
        { ...inv, status: 'accepted' },
      ],
      invoice_items: lines.map((l) => ({ invoice_id: invId, item_id: l.item_id, name: l.name, qty: l.qty, unit_price: l.unit_price })),
    });
    navigate(`/invoices/${invId}/edit`);
  }

  async function cancel() {
    await save({
      invoices: [{ ...inv, status: 'cancelled' }],
      ...(sale && !sale.cancelled_at ? { sales: [{ ...sale, cancelled_at: Date.now() }] } : {}),
    });
    setConfirming(false);
  }

  async function removeDraft() {
    for (const l of lines) await remove('invoice_items', l.id);
    await remove('invoices', inv.id);
    navigate('/invoices', { replace: true });
  }

  return (
    <Page title={`${word} ${inv.number}`} back>
      <p className="no-print"><Tag state={state} />{from && <> {t('From quote')} <Link to={`/invoices/${from.id}`}>{from.number}</Link></>}{made && <> {t('Invoice')} <Link to={`/invoices/${made.id}`}>{made.number}</Link></>}</p>
      <article className={`doc card style-${style}`} style={{ ['--accent' as string]: business.invoice_color ?? '#1f7a4d' }}>
        <DocHeader business={business} />
        <div className="doc-title">
          <h1>{word.toUpperCase()}</h1>
          <p>No. {inv.number}<br />Date: {longDate(inv.issued_on)}{inv.due_on != null && <><br />{inv.kind === 'quote' ? 'Good until' : 'Pay by'}: {longDate(inv.due_on)}</>}</p>
        </div>
        <div className="doc-to">
          <small className="muted">{inv.kind === 'quote' ? 'Prepared for' : 'Bill to'}</small>
          <strong>{name}</strong>
          {customer?.address && <span>{customer.address}</span>}
          {customer?.phone && <span>{customer.phone}</span>}
          {customer?.email && <span>{customer.email}</span>}
        </div>
        <table className="doc-lines">
          <thead><tr><th>{t('Item')}</th><th>{t('Qty')}</th><th>{t('Price')}</th><th>{t('Amount')}</th></tr></thead>
          <tbody>
            {lines.map((l) => <tr key={l.id}><td>{l.name}</td><td>{l.qty}</td><td>{naira(l.unit_price)}</td><td>{naira(lineTotal(l))}</td></tr>)}
          </tbody>
        </table>
        <div className="doc-sums">
          {inv.discount > 0 && <><p className="line"><span>{t('Subtotal')}</span><span>{naira(sums.subtotal)}</span></p><p className="line"><span>{t('Discount')}</span><span>- {naira(inv.discount)}</span></p></>}
          <p className="line total"><span>{t('Total')}</span><strong>{naira(inv.total)}</strong></p>
          {inv.kind === 'invoice' && paid > 0 && <><p className="line"><span>{t('Paid')}</span><span>{naira(paid)}</span></p><p className="line"><span>{t('Still to pay')}</span><strong>{naira(balance)}</strong></p></>}
        </div>
        {inv.kind === 'invoice' && business.bank_account_no && (
          <div className="doc-bank">
            <small className="muted">{t('Pay to')}</small>
            <span>{business.bank_name} · <strong>{business.bank_account_no}</strong></span>
            <span>{business.bank_account_name || business.name}</span>
          </div>
        )}
        {inv.note && <p>{inv.note}</p>}
        {inv.terms && <p className="muted doc-terms">{inv.terms}</p>}
        <p className="muted center">{t('Thank you for your business.')}</p>
      </article>

      <div className="no-print">
        {inv.status === 'draft' && (
          <div className="row">
            <Link className="btn" to={`/invoices/${inv.id}/edit`}>{t('Change')}</Link>
            <button className="btn primary" onClick={() => void issue(inv)}>{inv.kind === 'quote' ? 'Mark as sent' : 'Save and send'}</button>
          </div>
        )}
        {inv.status !== 'cancelled' && (
          <div className="row">
            <button className="btn" onClick={() => void sendBy('whatsapp')}>{t('WhatsApp')}</button>
            <button className="btn" onClick={() => void sendBy('email')}>{t('Email')}</button>
            <button className="btn" onClick={() => void sendBy('print')}>{t('Print or PDF')}</button>
          </div>
        )}
        {inv.status !== 'draft' && inv.status !== 'cancelled' && (
          <div className="row">
            <button className="btn" onClick={() => { void syncNow().catch(() => undefined); void navigator.clipboard?.writeText(link).then(() => setCopied(true)); }}>{copied ? 'Link copied' : 'Copy online link'}</button>
            <a className="btn" href={link} target="_blank" rel="noreferrer">{t('Open online copy')}</a>
          </div>
        )}
        {inv.viewed_at ? <p className="good">The customer opened the online copy on {longDate(inv.viewed_at)}.</p> : inv.status === 'sent' ? <p className="muted">{t('You will see here when the customer opens the online copy.')}</p> : null}
        {inv.status === 'draft' && <p className="muted">Sending a draft saves it as sent first{inv.kind === 'invoice' ? ', so the goods come out of stock and the customer owes the total' : ''}.</p>}

        {inv.kind !== 'invoice' && inv.status === 'sent' && (
          <button className="btn primary block" onClick={() => void makeInvoice()}>{t('Make it an invoice')}</button>
        )}
        {inv.kind !== 'quote' && inv.status !== 'draft' && inv.status !== 'cancelled' && (
          <div className="row">
            <Link className="btn" to={`/invoices/${inv.id}/delivery`}>{t('Delivery note')}</Link>
            {inv.kind === 'invoice' && can('invoices') && <Link className="btn" to={`/credit-notes/new?invoice=${inv.id}`}>{t('Credit note')}</Link>}
          </div>
        )}
        {inv.kind === 'invoice' && <ProofsCard inv={inv} sale={sale} balance={balance} />}
        {inv.repeat && inv.repeat !== 'none' && inv.status !== 'cancelled' && (
          <p className="muted">{t(inv.repeat === 'weekly' ? 'Repeats every week.' : 'Repeats every month.')} {inv.next_on ? t('Next draft on {date}.', { date: longDate(inv.next_on) }) : ''} <button className="link" onClick={() => void save({ invoices: [{ ...inv, repeat: 'none', next_on: null }] })}>{t('Stop repeating')}</button></p>
        )}

        {open && (
          <form className="card form" onSubmit={pay}>
            <h2>{t('Record a payment')}</h2>
            <Field label="Amount (₦)" hint={`Still to pay: ${naira(balance)}`}>
              <input inputMode="decimal" value={amount} placeholder={fromKobo(balance)} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} />
            <AccountPicker method={method} value={accountId} onChange={setAccountId} />
            <button className="btn primary">{t('Save payment')}</button>
          </form>
        )}
        {open && (
          <section className="card form">
            <h2>{t('Reminder')}</h2>
            {customer?.phone || customer?.email ? (
              <div className="send-row">
                {customer?.phone && <button className="btn" onClick={() => void remindNow('whatsapp')}>{t('WhatsApp')}</button>}
                {customer?.phone && <button className="btn" onClick={() => void remindNow('sms')}>{t('SMS')}</button>}
                {customer?.email && <button className="btn" onClick={() => void remindNow('email')}>{t('Email')}</button>}
              </div>
            ) : <p className="muted">{t('Add the customer\'s phone number or email to send reminders.')}</p>}
            <Field label="Remind me on" hint={inv.reminded_at ? `Last reminder sent ${longDate(inv.reminded_at)}` : undefined}>
              <input type="date" value={inv.remind_on == null ? '' : toDateInput(inv.remind_on)}
                onChange={(e) => void save({ invoices: [{ ...inv, remind_on: fromDateInput(e.target.value) }] })} />
            </Field>
          </section>
        )}
        {payments.length > 0 && (
          <section className="card">
            <h2>{t('Payments')}</h2>
            <ul className="list">
              {payments.map((p) => <li key={p.id} className="line"><span>{longDate(p.created_at)} · {METHODS.find((m) => m[0] === p.method)?.[1]}</span><strong className="good">{naira(p.amount)}</strong></li>)}
            </ul>
          </section>
        )}
        {customer && <Link className="line wide card" to={`/debts/${customer.id}`}><span>{customer.name}'s account</span><span>›</span></Link>}

        {inv.status === 'draft' && <button className="link danger" onClick={() => void removeDraft()}>{t('Delete draft')}</button>}
        {(inv.status === 'sent') && !confirming && <button className="link danger" onClick={() => setConfirming(true)}>Cancel this {word.toLowerCase()}</button>}
        {confirming && (
          <>
            <p className="muted">{inv.kind === 'invoice'
              ? `The goods go back into stock and ${name} no longer owes this total.${paid > 0 ? ` The ${naira(paid)} already paid stays on their account as money paid ahead.` : ''} It stays on record as cancelled.`
              : `The ${word.toLowerCase()} stays on record as cancelled.`}</p>
            <button className="btn danger" onClick={() => void cancel()}>{t('Yes, cancel it')}</button>
          </>
        )}
      </div>
    </Page>
  );
}
