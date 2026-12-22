import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Icon, Page, Stat } from '../components';
import { db, newId, save, type PayMethod } from '../lib/db';
import { shortDate } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { useBalances, useSupplierBalances } from '../lib/queries';
import { liveSales } from '../lib/ledger';
import { debtAges } from '../lib/reports';
import { can, has, loadSession } from '../lib/session';
import { t } from '../lib/i18n';

export function Debts() {
  const customers = useLiveQuery(() => db.customers.orderBy('name').filter((c) => !c.deleted).toArray());
  const balances = useBalances();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', address: '', email: '' });
  const [msg, setMsg] = useState('');
  const canPick = typeof navigator !== 'undefined' && 'contacts' in navigator && 'ContactsManager' in window;
  const owing = (customers ?? [])
    .map((c) => ({ ...c, balance: balances?.get(c.id) ?? 0 }))
    .sort((a, b) => b.balance - a.balance);
  const total = owing.filter((c) => c.balance > 0).reduce((a, c) => a + c.balance, 0);
  const supplierBalances = useSupplierBalances();
  const iOwe = [...(supplierBalances?.values() ?? [])].filter((b) => b > 0).reduce((a, b) => a + b, 0);
  // How many days each customer has owed, from the oldest sale not yet paid.
  const days = useLiveQuery(async () => {
    const sales = liveSales(await db.sales.toArray());
    const ids = new Set(sales.map((x) => x.id));
    const returns = (await db.sale_returns.toArray()).filter((r) => !r.deleted && r.method === 'credit' && ids.has(r.sale_id));
    return new Map(debtAges(sales, (await db.payments.toArray()).filter((p) => !p.deleted), returns).map((a) => [a.customerId, a.days]));
  });

  async function addCustomer(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    await save({ customers: [{ id: newId(), name: form.name.trim(), phone: form.phone.trim(), address: form.address.trim(), email: form.email.trim(), note: '' }] });
    setForm({ name: '', phone: '', address: '', email: '' });
    setAdding(false);
  }

  /** Adds customers picked from the phone's contacts (Android Chrome). Names already in the list are skipped. */
  async function fromContacts() {
    try {
      const picked: { name?: string[]; tel?: string[]; email?: string[] }[] = await (navigator as any).contacts.select(['name', 'tel', 'email'], { multiple: true });
      const have = new Set((customers ?? []).map((c) => c.name.trim().toLowerCase()));
      const rows = picked
        .map((c) => ({ name: (c.name?.[0] ?? '').trim(), phone: (c.tel?.[0] ?? '').replace(/[^\d+]/g, ''), email: c.email?.[0] ?? '' }))
        .filter((c) => c.name && !have.has(c.name.toLowerCase()));
      if (rows.length) await save({ customers: rows.map((c) => ({ id: newId(), name: c.name, phone: c.phone, email: c.email, address: '', note: '' })) });
      setMsg(rows.length ? `Added ${rows.length} customer${rows.length > 1 ? 's' : ''}.` : 'Those people are already in your list.');
    } catch {
      setMsg('Could not open your contacts.');
    }
  }

  return (
    <Page title="Debt book" wide action={<button className="btn small primary" onClick={() => setAdding(!adding)}><Icon name="plus" size={18} />{t('Customer')}</button>}>
      <div className="stats">
        <Stat label="Total owed to you" value={naira(total)} tone={total > 0 ? 'warn' : undefined} />
        <Stat label="Customers owing" value={String(owing.filter((c) => c.balance > 0).length)} />
      </div>
      {has('customer_statements') && can('discount') && (
        <div className="chips">
          <Link className="chip" to="/customers/message">{t('Message customers')}</Link>
          <Link className="chip" to="/customers/groups">{t('Price groups')}</Link>
          {can('invoices') && has('invoices') && <Link className="chip" to="/credit-notes">{t('Credit notes')}</Link>}
        </div>
      )}
      {can('suppliers') && has('suppliers') && (
        <Link to="/suppliers" className="line wide card"><span>{t('You owe suppliers')}</span><strong className={iOwe > 0 ? 'warn' : 'muted'}>{naira(iOwe)} ›</strong></Link>
      )}
      {adding && (
        <form className="card form" onSubmit={addCustomer}>
          <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
          <Field label="Phone"><input inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Address"><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Optional" /></Field>
          <Field label="Email"><input type="email" inputMode="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Optional" /></Field>
          <button className="btn primary">{t('Save customer')}</button>
          {canPick && <button type="button" className="btn" onClick={fromContacts}>{t('Add from phone contacts')}</button>}
        </form>
      )}
      {msg && <p>{msg}</p>}
      {customers?.length === 0 && <Empty icon="book">{t('No one owes you yet. When a customer buys on credit, they show up here with what they owe, and you can send a polite WhatsApp reminder with one tap.')}</Empty>}
      <ul className="list card">
        {owing.map((c) => (
          <li key={c.id}>
            <Link to={`/debts/${c.id}`}>
              <span className="avatar">{c.name.trim().slice(0, 1).toUpperCase()}</span>
              <span className="stack grow"><span>{c.name}</span>{c.balance > 0 && days?.has(c.id) && <small className={`muted owed-days ${(days.get(c.id) ?? 0) > 90 ? 'bad' : ''}`}>{days.get(c.id) === 0 ? 'since today' : `${days.get(c.id)} days`}</small>}</span>
              <strong className={c.balance > 0 ? 'warn' : 'muted'}>{c.balance > 0 ? naira(c.balance) : c.balance < 0 ? t('{amount} credit', { amount: naira(-c.balance) }) : 'Cleared'}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}

export function CustomerDetail() {
  const { id = '' } = useParams();
  const session = loadSession();
  const customer = useLiveQuery(() => db.customers.get(id), [id]);
  const balances = useBalances();
  const history = useLiveQuery(async () => {
    const sales = (await db.sales.where('customer_id').equals(id).toArray()).filter((s) => !s.deleted);
    const payments = (await db.payments.where('customer_id').equals(id).toArray()).filter((p) => !p.deleted);
    const credited = sales.length
      ? (await db.sale_returns.where('sale_id').anyOf(sales.map((s) => s.id)).toArray()).filter((r) => !r.deleted && r.method === 'credit')
      : [];
    const receiptOf = new Map(sales.map((s) => [s.id, s.receipt_no]));
    const notes = (await db.credit_notes.where('customer_id').equals(id).toArray()).filter((c) => !c.deleted);
    return [
      ...sales.map((s) => {
        const doc = s.invoice_id ? `invoice ${s.receipt_no}` : `receipt ${s.receipt_no}`;
        const link = s.invoice_id ? `/invoices/${s.invoice_id}` : `/receipt/${s.id}`;
        return s.cancelled_at
          ? { id: s.id, at: s.created_at, label: `Cancelled (${doc})`, amount: 0, link }
          : { id: s.id, at: s.created_at, label: `Bought (${doc})`, amount: s.total - s.paid, link };
      }),
      ...credited.map((r) => ({ id: r.id, at: r.returned_on, label: `Goods returned (receipt ${receiptOf.get(r.sale_id)})`, amount: -r.refund, link: `/receipt/${r.sale_id}` })),
      ...payments.map((p) => ({ id: p.id, at: p.created_at, label: p.sale_id ? `Paid by ${p.method}` : `Paid by ${p.method}${p.note ? ` (${p.note})` : ''}`, amount: -p.amount, link: '' })),
      ...notes.map((c) => ({ id: c.id, at: c.issued_on, label: `Credit note ${c.number}${c.reason ? ` (${c.reason})` : ''}`, amount: -c.amount, link: '' })),
    ].sort((a, b) => b.at - a.at);
  }, [id]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ name: string; phone: string; address: string; email: string; note: string; limit: string; group: string } | null>(null);
  const [payNote, setPayNote] = useState('');
  const groups = useLiveQuery(async () => (await db.customer_groups.toArray()).filter((g) => !g.deleted).sort((a, b) => a.name.localeCompare(b.name)));

  if (!customer) return null;
  const invoicing = can('invoices') && has('invoices');

  async function saveDetails(e: FormEvent) {
    e.preventDefault();
    if (!editing || !editing.name.trim() || !customer) return;
    const limit = editing.limit.trim() ? toKobo(editing.limit) : 0;
    if (limit === null) return;
    await save({ customers: [{ ...customer, name: editing.name.trim(), phone: editing.phone.trim(), address: editing.address.trim(), email: editing.email.trim(), note: editing.note.trim(), credit_limit: limit, group_id: editing.group || null }] });
    setEditing(null);
  }
  const balance = balances?.get(id) ?? 0;

  async function pay(e: FormEvent) {
    e.preventDefault();
    const k = toKobo(amount);
    if (!k) return;
    await save({ payments: [{ customer_id: id, sale_id: null, amount: k, method, account_id: accountId, note: balance > 0 ? '' : payNote.trim() || 'Deposit' }] });
    setAmount('');
    setPayNote('');
  }

  const reminder = `Hello ${customer.name}, this is a kind reminder from ${session?.business.name}. Your balance is ${naira(balance)}. Thank you.`;
  const phone = customer.phone.replace(/\D/g, '').replace(/^0/, '234');

  return (
    <Page title={customer.name} back>
      <div className="stats">
        {balance < 0
          ? <Stat label="Credit to spend" value={naira(-balance)} tone="good" />
          : <Stat label="Owes you" value={naira(Math.max(balance, 0))} tone={balance > 0 ? 'warn' : 'good'} />}
        <Stat label="Phone" value={customer.phone || 'none'} />
      </div>
      {(customer.address || customer.email || customer.note || customer.credit_limit || customer.group_id) && !editing && (
        <section className="card">
          {customer.group_id && <p>{t('Group')}: {groups?.find((g) => g.id === customer.group_id)?.name}</p>}
          {customer.credit_limit ? <p>{t('Credit limit {amount}', { amount: naira(customer.credit_limit) })}</p> : null}
          {customer.address && <p>{customer.address}</p>}
          {customer.email && <p>{customer.email}</p>}
          {customer.note && <p className="muted">{customer.note}</p>}
        </section>
      )}
      {editing ? (
        <form className="card form" onSubmit={saveDetails}>
          <Field label="Name"><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></Field>
          <Field label="Phone"><input inputMode="tel" value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></Field>
          <Field label="Address"><input value={editing.address} onChange={(e) => setEditing({ ...editing, address: e.target.value })} /></Field>
          <Field label="Email"><input type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} /></Field>
          <Field label="Note"><textarea rows={2} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></Field>
          {can('discount') && (
            <div className="grid2">
              <Field label="Credit limit (₦)" hint={t('Leave empty for no limit.')}><input inputMode="decimal" value={editing.limit} onChange={(e) => setEditing({ ...editing, limit: e.target.value })} /></Field>
              <Field label="Price group">
                <select value={editing.group} onChange={(e) => setEditing({ ...editing, group: e.target.value })}>
                  <option value="">{t('No group')}</option>
                  {groups?.map((g) => <option key={g.id} value={g.id}>{g.name}{g.discount_pct ? ` (${g.discount_pct}% off)` : ''}</option>)}
                </select>
              </Field>
            </div>
          )}
          <div className="row"><button type="button" className="btn" onClick={() => setEditing(null)}>{t('Back')}</button><button className="btn primary">{t('Save')}</button></div>
        </form>
      ) : (
        <div className="row">
          <button className="btn" onClick={() => setEditing({ name: customer.name, phone: customer.phone, address: customer.address ?? '', email: customer.email ?? '', note: customer.note, limit: customer.credit_limit ? fromKobo(customer.credit_limit) : '', group: customer.group_id ?? '' })}>{t('Change details')}</button>
          {has('customer_statements')
            ? <Link className="btn" to={`/customers/${id}/statement`}>{t('Statement')}</Link>
            : <Link className="btn" to="/plan">{t('Statement')} <small className="plan-pill">{t('BizBasic')}</small></Link>}
        </div>
      )}
      {invoicing && (
        <div className="row">
          <Link className="btn" to={`/invoices/new?customer=${id}`}>{t('New invoice')}</Link>
          <Link className="btn" to={`/invoices/new?kind=quote&customer=${id}`}>{t('New quote')}</Link>
        </div>
      )}
      {balance <= 0 && (
        <form className="card form" onSubmit={pay}>
          <h2>{t('Take a deposit')}</h2>
          <p className="muted">{t('Money paid ahead stays as credit. It is used first on their next sale.')}</p>
          <Field label="Amount (₦)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="For"><input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder={t('Deposit for an order')} /></Field>
          <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={[['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']]} />
          <AccountPicker method={method} value={accountId} onChange={setAccountId} />
          <button className="btn primary">{t('Save deposit')}</button>
        </form>
      )}
      {balance > 0 && (
        <>
          <form className="card form" onSubmit={pay}>
            <h2>{t('Record payment')}</h2>
            <Field label="Amount (₦)">
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </Field>
            <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={[['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']]} />
            <AccountPicker method={method} value={accountId} onChange={setAccountId} />
            <button className="btn primary">{t('Save payment')}</button>
          </form>
          {customer.phone && (
            <div className="send-row">
              <a className="btn" href={`https://wa.me/${phone}?text=${encodeURIComponent(reminder)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} />{t('WhatsApp reminder')}</a>
              <a className="btn" href={`sms:${customer.phone.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(reminder)}`}><Icon name="phone" size={18} />{t('SMS reminder')}</a>
            </div>
          )}
        </>
      )}
      <section className="card">
        <h2>{t('History')}</h2>
        <ul className="list">
          {history?.map((h) => (
            <li key={h.id} className="line">
              <span>
                {shortDate(h.at)} {h.link ? <Link to={h.link}>{h.label}</Link> : h.label}
              </span>
              <strong className={h.amount > 0 ? 'warn' : 'good'}>{naira(Math.abs(h.amount))}</strong>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}
