import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Page } from '../components';
import { db, newId, save, type OrderLine, type PayMethod, type PurchaseOrder } from '../lib/db';
import { addDays, fromDateInput, longDate, shortDate, startOf, toDateInput } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { nextNumber } from '../lib/invoices';
import { useItems, useStock, useSuppliers } from '../lib/queries';
import { loadSession } from '../lib/session';
import { t } from '../lib/i18n';

const METHODS: [PayMethod, string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']];
const STATUS: Record<PurchaseOrder['status'], string> = { open: 'Waiting', part: 'Part received', received: 'Received', cancelled: 'Cancelled' };
const wa = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '234');
const orderTotal = (lines: OrderLine[]) => lines.reduce((s, l) => s + Math.round(l.qty * l.unit_cost), 0);

/** The words sent to the supplier on WhatsApp. */
export function orderText(o: PurchaseOrder, business: string, supplier: string, units: Map<string, string>): string {
  const rows = o.lines.map((l) => `${l.qty} ${l.item_id ? units.get(l.item_id) ?? '' : ''} ${l.name}`.replace(/\s+/g, ' ').trim());
  return [`Hello ${supplier}, ${business} would like to order (${o.number}):`, ...rows.map((r) => `- ${r}`),
    o.expected_on ? `Please deliver by ${longDate(o.expected_on)}.` : '', 'Thank you.'].filter(Boolean).join('\n');
}

export function PurchaseOrders() {
  const rows = useLiveQuery(async () => {
    const orders = (await db.purchase_orders.toArray()).filter((o) => !o.deleted).sort((a, b) => b.ordered_on - a.ordered_on);
    const suppliers = new Map((await db.suppliers.toArray()).map((s) => [s.id, s.name]));
    return orders.map((o) => ({ o, name: o.supplier_id ? suppliers.get(o.supplier_id) ?? '' : '' }));
  });
  const [show, setShow] = useState<'open' | 'all'>('open');
  if (!rows) return null;
  const shown = rows.filter(({ o }) => show === 'all' || o.status === 'open' || o.status === 'part');
  return (
    <Page title="Purchase orders" back action={<Link className="btn small primary" to="/purchase-orders/new">{t('+ Order')}</Link>}>
      <Choice value={show} onChange={setShow} options={[['open', 'Waiting'], ['all', 'All']]} />
      {shown.length === 0 && <Empty icon="truck">{t('Order goods from a supplier, send the order on WhatsApp, then tick off what arrives.')}</Empty>}
      <ul className="list card">
        {shown.map(({ o, name }) => (
          <li key={o.id}>
            <Link to={`/purchase-orders/${o.id}`}>
              <span>{o.number}{name ? ` · ${name}` : ''}<br /><small className="muted">{shortDate(o.ordered_on)} · {t(STATUS[o.status])}</small></span>
              <strong>{naira(orderTotal(o.lines))}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}

interface FormLine { key: string; itemId: string; qty: string; cost: string }

export function PurchaseOrderForm() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const items = useItems();
  const suppliers = useSuppliers();
  const stock = useStock();
  const numbers = useLiveQuery(async () => (await db.purchase_orders.toArray()).map((o) => o.number));
  const [supplierId, setSupplierId] = useState(params.get('supplier') ?? '');
  const [expected, setExpected] = useState(toDateInput(addDays(startOf('today'), 3)));
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<FormLine[]>(() => {
    const item = params.get('item');
    return [{ key: newId(), itemId: item ?? '', qty: '', cost: '' }];
  });
  const [error, setError] = useState('');
  if (!items || !suppliers || !numbers || !stock) return null;
  const byId = new Map(items.map((i) => [i.id, i]));
  const low = items.filter((i) => i.low_stock_at > 0 && (stock.get(i.id) ?? 0) <= i.low_stock_at && (!supplierId || i.supplier_id === supplierId));
  const setLine = (key: string, patch: Partial<FormLine>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + Math.round(Number(l.qty || 0) * (toKobo(l.cost || '0') ?? 0)), 0);

  function addLow() {
    const have = new Set(lines.map((l) => l.itemId));
    const extra = low.filter((i) => !have.has(i.id)).map((i) => ({ key: newId(), itemId: i.id, qty: String(Math.max(i.low_stock_at * 2 - (stock!.get(i.id) ?? 0), 1)), cost: fromKobo(i.cost_price) }));
    setLines([...lines.filter((l) => l.itemId), ...extra]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const used = lines.filter((l) => l.itemId);
    if (!supplierId) return setError(t('Pick the supplier.'));
    if (!used.length) return setError(t('Pick at least one item.'));
    for (const l of used) {
      if (!(Number(l.qty) > 0)) return setError(t('Check the quantity for {name}.', { name: byId.get(l.itemId)?.name ?? '' }));
      if (toKobo(l.cost || '0') === null) return setError(t('Check the cost for {name}.', { name: byId.get(l.itemId)?.name ?? '' }));
    }
    const id = newId();
    await save({ purchase_orders: [{
      id, number: nextNumber('PO', numbers!), supplier_id: supplierId, ordered_on: startOf('today'), expected_on: expected ? fromDateInput(expected) : null,
      lines: used.map((l) => ({ item_id: l.itemId, name: byId.get(l.itemId)!.name, qty: Number(l.qty), unit_cost: toKobo(l.cost || '0') ?? 0, received: 0 })),
      status: 'open', note: note.trim(),
    }] });
    navigate(`/purchase-orders/${id}`, { replace: true });
  }

  return (
    <Page title="New purchase order" back>
      <form className="card form" onSubmit={submit}>
        <Field label="Supplier">
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">{t('Pick the supplier')}</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        {suppliers.length === 0 && <p className="muted"><Link to="/suppliers">{t('Add a supplier')}</Link></p>}
        {low.length > 0 && <button type="button" className="btn" onClick={addLow}>{t('Add the {n} items running low', { n: low.length })}</button>}
        {lines.map((l) => (
          <div key={l.key} className="inset">
            <select value={l.itemId} onChange={(e) => { const i = byId.get(e.target.value); setLine(l.key, { itemId: e.target.value, cost: i ? fromKobo(i.cost_price) : '' }); }}>
              <option value="">{t('Pick an item')}</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            {l.itemId && (
              <div className="grid2">
                <Field label={t('How many {unit}?', { unit: byId.get(l.itemId)?.unit ?? '' })}><input inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></Field>
                <Field label="Cost of one (₦)"><input inputMode="decimal" value={l.cost} onChange={(e) => setLine(l.key, { cost: e.target.value })} /></Field>
              </div>
            )}
            {lines.length > 1 && <button type="button" className="link small danger" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>{t('Remove')}</button>}
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setLines([...lines, { key: newId(), itemId: '', qty: '', cost: '' }])}>{t('+ Another item')}</button>
        <p className="line big"><span>{t('Total')}</span><strong>{naira(total)}</strong></p>
        <Field label="Deliver by"><input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} /></Field>
        <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Optional')} /></Field>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save order')}</button>
        <p className="muted">{t('Nothing changes in stock until the goods arrive and you receive them.')}</p>
      </form>
    </Page>
  );
}

export function PurchaseOrderView() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const business = loadSession()!.business;
  const data = useLiveQuery(async () => {
    const o = await db.purchase_orders.get(id);
    if (!o) return null;
    const supplier = o.supplier_id ? await db.suppliers.get(o.supplier_id) : undefined;
    const items = new Map((await db.items.toArray()).map((i) => [i.id, i]));
    const received = (await db.purchases.toArray()).filter((p) => p.order_id === id && !p.deleted);
    return { o, supplier, items, received };
  }, [id]);
  const [arriving, setArriving] = useState<Record<string, string> | null>(null);
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [error, setError] = useState('');
  if (data === undefined) return null;
  if (data === null) return <Page title="Purchase order" back><p>{t('Not found.')}</p></Page>;
  const { o, supplier, items, received } = data;
  const units = new Map([...items.values()].map((i) => [i.id, i.unit]));
  const open = o.status === 'open' || o.status === 'part';
  const left = (l: OrderLine) => Math.max(l.qty - l.received, 0);
  const arrivingTotal = arriving ? o.lines.reduce((s, l, i) => s + Math.round(Number(arriving[i] || 0) * l.unit_cost), 0) : 0;

  async function receive(e: FormEvent) {
    e.preventDefault();
    setError('');
    const qtys = o.lines.map((l, i) => Number(arriving![i] || 0));
    if (qtys.some((q, i) => !(q >= 0) || q > left(o.lines[i]!) + 1e-9)) return setError(t('You cannot receive more than is still to come.'));
    if (!qtys.some((q) => q > 0)) return setError(t('Enter what arrived.'));
    const paidK = paid ? toKobo(paid) : 0;
    if (paidK === null || paidK > arrivingTotal) return setError(t('What you paid cannot be more than the total.'));
    const purchaseId = newId();
    const lines = o.lines.map((l, i) => ({ ...l, received: l.received + qtys[i]! }));
    const done = lines.every((l) => l.received >= l.qty);
    await save({
      purchases: [{ id: purchaseId, supplier_id: o.supplier_id, total: arrivingTotal, paid: paidK, method, account_id: accountId, ref: o.number, note: '', bought_on: Date.now(), order_id: o.id }],
      stock_moves: o.lines.flatMap((l, i) => (qtys[i]! > 0 && l.item_id ? [{ item_id: l.item_id, qty_change: qtys[i]!, reason: 'purchase' as const, sale_id: null, purchase_id: purchaseId, unit_cost: l.unit_cost, note: o.number }] : [])),
      items: o.lines.flatMap((l, i) => {
        const item = l.item_id ? items.get(l.item_id) : undefined;
        return qtys[i]! > 0 && item && item.cost_price !== l.unit_cost ? [{ ...item, cost_price: l.unit_cost }] : [];
      }),
      purchase_orders: [{ ...o, lines, status: done ? 'received' : 'part' }],
    });
    setArriving(null);
    setPaid('');
  }

  const text = orderText(o, business.name, supplier?.name ?? '', units);
  return (
    <Page title={`${t('Purchase order')} ${o.number}`} back>
      <section className="card">
        <p className="muted">{longDate(o.ordered_on)} · {t(STATUS[o.status])}{o.expected_on ? ` · ${t('Deliver by {date}', { date: shortDate(o.expected_on) })}` : ''}</p>
        {supplier && <p>{t('From')} <Link to={`/suppliers/${supplier.id}`}>{supplier.name}</Link></p>}
        <ul className="list">
          {o.lines.map((l, i) => (
            <li key={i} className="line">
              <span>{l.qty} {l.item_id ? units.get(l.item_id) : ''} {l.name}<br /><small className="muted">{t('{n} received', { n: l.received })} · {naira(l.unit_cost)}</small></span>
              <strong>{naira(Math.round(l.qty * l.unit_cost))}</strong>
            </li>
          ))}
        </ul>
        <p className="line big"><span>{t('Total')}</span><strong>{naira(orderTotal(o.lines))}</strong></p>
        {o.note && <p className="muted">{o.note}</p>}
      </section>
      {open && !arriving && (
        <div className="row">
          {supplier?.phone && <a className="btn" href={`https://wa.me/${wa(supplier.phone)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">{t('Send on WhatsApp')}</a>}
          <button className="btn primary" onClick={() => setArriving(Object.fromEntries(o.lines.map((l, i) => [i, String(left(l))])))}>{t('Goods arrived')}</button>
        </div>
      )}
      {arriving && (
        <form className="card form" onSubmit={receive}>
          <h2>{t('What arrived?')}</h2>
          {o.lines.map((l, i) => left(l) > 0 && (
            <Field key={i} label={`${l.name} (${t('{n} still to come', { n: left(l) })})`}>
              <input inputMode="decimal" value={arriving[i] ?? ''} onChange={(e) => setArriving({ ...arriving, [i]: e.target.value })} />
            </Field>
          ))}
          <p className="line"><span>{t('Value of goods received')}</span><strong>{naira(arrivingTotal)}</strong></p>
          <Field label="Paid now (₦)" hint={t('The rest goes on what you owe this supplier.')}><input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0" /></Field>
          {paid && toKobo(paid) ? <><Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} /><AccountPicker method={method} value={accountId} onChange={setAccountId} /></> : null}
          {error && <p className="error">{error}</p>}
          <button className="btn primary">{t('Add to stock')}</button>
          <button type="button" className="btn" onClick={() => setArriving(null)}>{t('Back')}</button>
        </form>
      )}
      {received.length > 0 && (
        <section className="card">
          <h2>{t('Deliveries')}</h2>
          <ul className="list">{received.map((p) => <li key={p.id}><Link to={`/purchases/${p.id}`}><span>{shortDate(p.bought_on)}</span><strong>{naira(p.total)}</strong></Link></li>)}</ul>
        </section>
      )}
      {open && <button className="link danger" onClick={() => void save({ purchase_orders: [{ ...o, status: o.status === 'part' ? 'received' : 'cancelled' }] }).then(() => navigate('/purchase-orders'))}>{t(o.status === 'part' ? 'Close: the rest will not come' : 'Cancel this order')}</button>}
    </Page>
  );
}

/** Goods sent back to a supplier: stock goes down and what you owe them goes down by their cost. */
export function PurchaseReturnForm() {
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const items = useItems();
  const supplier = useLiveQuery(() => db.suppliers.get(id), [id]);
  const stock = useStock();
  const [lines, setLines] = useState<FormLine[]>([{ key: newId(), itemId: '', qty: '', cost: '' }]);
  const [note, setNote] = useState('');
  const [day, setDay] = useState(toDateInput(startOf('today')));
  const [error, setError] = useState('');
  if (!items || !supplier || !stock) return null;
  const byId = new Map(items.map((i) => [i.id, i]));
  const setLine = (key: string, patch: Partial<FormLine>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + Math.round(Number(l.qty || 0) * (toKobo(l.cost || '0') ?? 0)), 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const used = lines.filter((l) => l.itemId);
    if (!used.length) return setError(t('Pick at least one item.'));
    for (const l of used) {
      const q = Number(l.qty);
      if (!(q > 0)) return setError(t('Check the quantity for {name}.', { name: byId.get(l.itemId)?.name ?? '' }));
      if (q > (stock!.get(l.itemId) ?? 0)) return setError(t('You have only {n} of {name} in stock.', { n: stock!.get(l.itemId) ?? 0, name: byId.get(l.itemId)?.name ?? '' }));
    }
    const on = fromDateInput(day);
    if (on === null) return setError(t('Pick the date.'));
    const returnId = newId();
    await save({
      purchase_returns: [{ id: returnId, supplier_id: id, purchase_id: null, amount: total, note: note.trim(), returned_on: on }],
      stock_moves: used.map((l) => ({ item_id: l.itemId, qty_change: -Number(l.qty), reason: 'supplier_return' as const, sale_id: null, unit_cost: toKobo(l.cost || '0') ?? 0, note: note.trim() || supplier!.name })),
    });
    navigate(`/suppliers/${id}`, { replace: true });
  }

  return (
    <Page title={t('Send back to {name}', { name: supplier.name })} back>
      <form className="card form" onSubmit={submit}>
        {lines.map((l) => (
          <div key={l.key} className="inset">
            <select value={l.itemId} onChange={(e) => { const i = byId.get(e.target.value); setLine(l.key, { itemId: e.target.value, cost: i ? fromKobo(i.cost_price) : '' }); }}>
              <option value="">{t('Pick an item')}</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            {l.itemId && (
              <div className="grid2">
                <Field label="How many"><input inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></Field>
                <Field label="Cost of one (₦)"><input inputMode="decimal" value={l.cost} onChange={(e) => setLine(l.key, { cost: e.target.value })} /></Field>
              </div>
            )}
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setLines([...lines, { key: newId(), itemId: '', qty: '', cost: '' }])}>{t('+ Another item')}</button>
        <p className="line big"><span>{t('Comes off what you owe')}</span><strong>{naira(total)}</strong></p>
        <Field label="Reason"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Damaged, wrong item, expired')} /></Field>
        <Field label="Date"><input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save return')}</button>
      </form>
    </Page>
  );
}
