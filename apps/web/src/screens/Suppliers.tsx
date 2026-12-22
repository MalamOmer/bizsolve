import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Page, Stat } from '../components';
import { db, newId, save, type PayMethod } from '../lib/db';
import { shortDate } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { useItems, useSupplierBalances, useSuppliers } from '../lib/queries';
import { t } from '../lib/i18n';

const METHODS: [PayMethod, string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']];
const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export function SupplierList() {
  const suppliers = useSuppliers();
  const balances = useSupplierBalances();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', owed: '' });
  const [error, setError] = useState('');
  const rows = (suppliers ?? []).map((s) => ({ ...s, balance: balances?.get(s.id) ?? 0 })).sort((a, b) => b.balance - a.balance);
  const total = rows.filter((s) => s.balance > 0).reduce((a, s) => a + s.balance, 0);

  async function add(e: FormEvent) {
    e.preventDefault();
    const owed = form.owed ? toKobo(form.owed) : 0;
    if (!form.name.trim()) return setError('Enter the supplier name.');
    if (owed === null) return setError('Check the amount you already owe.');
    await save({ suppliers: [{ id: newId(), name: form.name.trim(), phone: form.phone.trim(), note: '', opening_balance: owed }] });
    setForm({ name: '', phone: '', owed: '' });
    setError('');
    setAdding(false);
  }

  return (
    <Page title="Suppliers" back action={<button className="btn small primary" onClick={() => setAdding(!adding)}>+ Supplier</button>}>
      <div className="stats">
        <Stat label="You owe suppliers" value={naira(total)} tone={total > 0 ? 'warn' : undefined} />
        <Stat label="Suppliers" value={String(rows.length)} />
      </div>
      <div className="grid2">
        <Link to="/purchases/new" className="btn primary">{t('Record goods bought')}</Link>
        <Link to="/purchase-orders" className="btn">{t('Purchase orders')}</Link>
      </div>
      {adding && (
        <form className="card form" onSubmit={add}>
          <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Alhaji Bello Wholesale" required /></Field>
          <Field label="Phone"><input inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="You already owe them (₦)" hint="Leave empty if you owe nothing.">
            <input inputMode="decimal" value={form.owed} onChange={(e) => setForm({ ...form, owed: e.target.value })} placeholder="0" />
          </Field>
          {error && <p className="error">{error}</p>}
          <button className="btn primary">{t('Save supplier')}</button>
        </form>
      )}
      {rows.length === 0 && <Empty>{t('Add the people you buy goods from, to track what you bought and what you owe them.')}</Empty>}
      {rows.length > 0 && (
        <ul className="list card">
          {rows.map((s) => (
            <li key={s.id}>
              <Link to={`/suppliers/${s.id}`}>
                <span>{s.name}</span>
                <strong className={s.balance > 0 ? 'warn' : 'muted'}>{s.balance > 0 ? naira(s.balance) : 'Cleared'}</strong>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

export function SupplierDetail() {
  const { id = '' } = useParams();
  const supplier = useLiveQuery(() => db.suppliers.get(id), [id]);
  const balances = useSupplierBalances();
  const history = useLiveQuery(async () => {
    const purchases = (await db.purchases.where('supplier_id').equals(id).toArray()).filter((p) => !p.deleted);
    const payments = (await db.supplier_payments.where('supplier_id').equals(id).toArray()).filter((p) => !p.deleted);
    return [
      ...purchases.map((p) => ({ id: p.id, at: p.bought_on, label: `Bought goods${p.ref ? ` (${p.ref})` : ''}`, amount: p.total - p.paid, link: `/purchases/${p.id}` })),
      ...payments.map((p) => ({ id: p.id, at: p.paid_on, label: `Paid by ${p.method}${p.note ? `: ${p.note}` : ''}`, amount: -p.amount, link: '' })),
    ].sort((a, b) => b.at - a.at);
  }, [id]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  if (!supplier) return null;
  const balance = balances?.get(id) ?? 0;

  async function pay(e: FormEvent) {
    e.preventDefault();
    const k = toKobo(amount);
    if (!k) return;
    await save({ supplier_payments: [{ supplier_id: id, amount: k, method, account_id: accountId, note: note.trim(), paid_on: Date.now() }] });
    setAmount('');
    setNote('');
  }

  return (
    <Page title={supplier.name} back>
      <div className="stats">
        <Stat label="You owe" value={naira(Math.max(balance, 0))} tone={balance > 0 ? 'warn' : 'good'} />
        <Stat label="Phone" value={supplier.phone || 'none'} />
      </div>
      <div className="grid2">
        <Link to={`/purchases/new?supplier=${id}`} className="btn primary">{t('Goods bought')}</Link>
        {supplier.phone ? <a className="btn" href={telLink(supplier.phone)}>{t('Call')}</a> : <span />}
      </div>
      <div className="chips">
        <Link className="chip" to={`/purchase-orders/new?supplier=${id}`}>{t('Order goods')}</Link>
        <Link className="chip" to={`/suppliers/${id}/return`}>{t('Send goods back')}</Link>
      </div>
      {balance > 0 && (
        <form className="card form" onSubmit={pay}>
          <h2>Pay {supplier.name}</h2>
          <Field label="Amount (₦)">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={fromKobo(balance)} required />
          </Field>
          <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} />
          <AccountPicker method={method} value={accountId} onChange={setAccountId} />
          <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
          <button className="btn primary">{t('Save payment')}</button>
        </form>
      )}
      <section className="card">
        <h2>{t('History')}</h2>
        {supplier.opening_balance > 0 && (
          <p className="line"><span>{shortDate(supplier.created_at)} Already owed</span><strong className="warn">{naira(supplier.opening_balance)}</strong></p>
        )}
        <ul className="list">
          {history?.map((h) => (
            <li key={h.id} className="line">
              <span>{shortDate(h.at)} {h.link ? <Link to={h.link}>{h.label}</Link> : h.label}</span>
              <strong className={h.amount > 0 ? 'warn' : 'good'}>{naira(Math.abs(h.amount))}</strong>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  );
}

interface Line { key: string; itemId: string; qty: string; packs: boolean; cost: string }

/** Goods bought: the goods go into stock at what they cost, and what is not paid now is owed to the supplier. */
export function PurchaseForm() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const items = useItems();
  const suppliers = useSuppliers();
  const [supplierId, setSupplierId] = useState(params.get('supplier') ?? '');
  const [lines, setLines] = useState<Line[]>([{ key: newId(), itemId: '', qty: '', packs: false, cost: '' }]);
  const [paid, setPaid] = useState<string | null>(null);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [ref, setRef] = useState('');
  const [error, setError] = useState('');
  const byId = new Map((items ?? []).map((i) => [i.id, i]));

  const setLine = (key: string, patch: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickItem = (key: string, itemId: string) => {
    const item = byId.get(itemId);
    setLine(key, { itemId, packs: false, cost: item ? fromKobo(item.cost_price) : '' });
  };
  const togglePacks = (l: Line) => {
    const item = byId.get(l.itemId);
    const size = item?.pack_size ?? 0;
    const cost = toKobo(l.cost || '0') ?? 0;
    // Switch the cost between one unit and one pack, so the owner types what is on the supplier's bill.
    setLine(l.key, { packs: !l.packs, cost: size ? fromKobo(l.packs ? Math.round(cost / size) : cost * size) : l.cost });
  };
  const lineTotal = (l: Line) => Math.round(Number(l.qty || 0) * (toKobo(l.cost || '0') ?? 0));
  const total = lines.reduce((a, l) => a + lineTotal(l), 0);
  const paidKobo = paid === null ? total : toKobo(paid || '0');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const used = lines.filter((l) => l.itemId);
    if (!used.length) return setError('Pick at least one item.');
    for (const l of used) {
      const qty = Number(l.qty);
      if (!Number.isFinite(qty) || qty <= 0) return setError(`Check the quantity for ${byId.get(l.itemId)?.name}.`);
      if (toKobo(l.cost || '0') === null) return setError(`Check the cost for ${byId.get(l.itemId)?.name}.`);
    }
    if (paidKobo === null || paidKobo > total) return setError('What you paid cannot be more than the total.');
    if (paidKobo < total && !supplierId) return setError('Pick the supplier you owe the rest to.');
    const purchaseId = newId();
    const moves = used.map((l) => {
      const item = byId.get(l.itemId)!;
      const size = l.packs && item.pack_size ? item.pack_size : 1;
      const units = Number(l.qty) * size;
      const unitCost = Math.round((toKobo(l.cost || '0') ?? 0) / size);
      return { item, units, unitCost };
    });
    await save({
      purchases: [{ id: purchaseId, supplier_id: supplierId || null, total, paid: paidKobo, method, account_id: accountId, ref: ref.trim(), note: '', bought_on: Date.now() }],
      stock_moves: moves.map((m) => ({ item_id: m.item.id, qty_change: m.units, reason: 'purchase' as const, sale_id: null, purchase_id: purchaseId, unit_cost: m.unitCost, note: '' })),
      // The newest buying price becomes the item's cost, so profit stays right.
      items: moves.filter((m) => m.unitCost !== m.item.cost_price).map((m) => ({ ...m.item, cost_price: m.unitCost })),
    });
    navigate(`/purchases/${purchaseId}`, { replace: true });
  }

  return (
    <Page title="Goods bought" back>
      <form className="card form" onSubmit={submit}>
        <Field label="Supplier">
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">{t('No supplier (paid in full)')}</option>
            {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        {suppliers?.length === 0 && <p className="muted"><Link to="/suppliers">{t('Add a supplier')}</Link> to buy on credit.</p>}
        {(items ?? []).length === 0 && <Empty>{t('Add your items in Stock first.')}</Empty>}
        {lines.map((l) => {
          const item = byId.get(l.itemId);
          return (
            <div key={l.key} className="inset">
              <select value={l.itemId} onChange={(e) => pickItem(l.key, e.target.value)}>
                <option value="">{t('Pick an item')}</option>
                {items?.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
              {item && (
                <>
                  {item.pack_unit && item.pack_size ? (
                    <Choice value={l.packs ? 'pack' : 'unit'} onChange={(v) => (v === 'pack') !== l.packs && togglePacks(l)}
                      options={[['unit', `By ${item.unit}`], ['pack', `By ${item.pack_unit} of ${item.pack_size}`]]} />
                  ) : null}
                  <div className="grid2">
                    <Field label={`How many ${l.packs ? item.pack_unit : item.unit}?`}>
                      <input inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} required />
                    </Field>
                    <Field label={`Cost of one ${l.packs ? item.pack_unit : item.unit} (₦)`}>
                      <input inputMode="decimal" value={l.cost} onChange={(e) => setLine(l.key, { cost: e.target.value })} />
                    </Field>
                  </div>
                  <p className="line"><span className="muted">{t('Line total')}</span><strong>{naira(lineTotal(l))}</strong></p>
                </>
              )}
              {lines.length > 1 && <button type="button" className="link small danger" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>{t('Remove')}</button>}
            </div>
          );
        })}
        <button type="button" className="btn" onClick={() => setLines([...lines, { key: newId(), itemId: '', qty: '', packs: false, cost: '' }])}>+ Another item</button>
        <p className="line big"><span>{t('Total')}</span><strong>{naira(total)}</strong></p>
        <Field label="Paid now (₦)" hint={supplierId ? 'The rest goes on what you owe this supplier.' : undefined}>
          <input inputMode="decimal" value={paid ?? fromKobo(total)} onChange={(e) => setPaid(e.target.value)} />
        </Field>
        {paidKobo !== null && paidKobo > 0 && (
          <>
            <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} />
            <AccountPicker method={method} value={accountId} onChange={setAccountId} />
          </>
        )}
        <Field label="Their bill or invoice number"><input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Optional" /></Field>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save and add to stock')}</button>
      </form>
    </Page>
  );
}

export function PurchaseDetail() {
  const { id = '' } = useParams();
  const purchase = useLiveQuery(() => db.purchases.get(id), [id]);
  const supplier = useLiveQuery(async () => (purchase?.supplier_id ? db.suppliers.get(purchase.supplier_id) : undefined), [purchase?.supplier_id]);
  const lines = useLiveQuery(async () => {
    const moves = (await db.stock_moves.where('purchase_id').equals(id).toArray()).filter((m) => !m.deleted);
    const items = new Map((await db.items.bulkGet(moves.map((m) => m.item_id))).filter(Boolean).map((i) => [i!.id, i!]));
    return moves.map((m) => ({ ...m, item: items.get(m.item_id) }));
  }, [id]);
  if (!purchase) return null;
  const owed = purchase.total - purchase.paid;

  return (
    <Page title="Goods bought" back>
      <section className="card">
        <p className="muted">{shortDate(purchase.bought_on)}{purchase.ref ? ` · ${purchase.ref}` : ''}</p>
        {supplier && <p>{t('From')} <Link to={`/suppliers/${supplier.id}`}>{supplier.name}</Link></p>}
        <ul className="list">
          {lines?.map((l) => (
            <li key={l.id} className="line">
              <span>{l.qty_change} {l.item?.unit} {l.item ? <Link to={`/stock/${l.item_id}`}>{l.item.name}</Link> : 'item'} <small className="muted">at {naira(l.unit_cost ?? 0)}</small></span>
              <strong>{naira(Math.round(l.qty_change * (l.unit_cost ?? 0)))}</strong>
            </li>
          ))}
        </ul>
        <p className="line big"><span>{t('Total')}</span><strong>{naira(purchase.total)}</strong></p>
        <p className="line"><span>Paid ({purchase.method})</span><strong>{naira(purchase.paid)}</strong></p>
        {owed > 0 && <p className="line"><span>{t('Owed to the supplier')}</span><strong className="warn">{naira(owed)}</strong></p>}
      </section>
    </Page>
  );
}
