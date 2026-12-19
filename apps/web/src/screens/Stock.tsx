import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Choice, Empty, Field, Page, Stat } from '../components';
import { db, newId, save } from '../lib/db';
import { shortDate } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { useItems, useStock } from '../lib/queries';
import { can } from '../lib/session';

export function StockList() {
  const items = useItems();
  const stock = useStock();
  const [search, setSearch] = useState('');
  const shown = (items ?? []).filter((i) => i.name.toLowerCase().includes(search.toLowerCase()));
  const value = (items ?? []).reduce((a, i) => a + Math.max(0, stock?.get(i.id) ?? 0) * i.cost_price, 0);

  return (
    <Page title="Stock" action={can('stock.edit') && <Link to="/stock/new" className="btn small primary">+ Item</Link>}>
      <div className="stats">
        <Stat label="Items" value={String(items?.length ?? 0)} />
        {can('cost') && <Stat label="Stock value (cost)" value={naira(value)} />}
      </div>
      <input className="search" placeholder="Search items…" value={search} onChange={(e) => setSearch(e.target.value)} />
      {items?.length === 0 && <Empty>Add the things you sell, with their cost and selling price.</Empty>}
      <ul className="list card">
        {shown.map((i) => {
          const left = stock?.get(i.id) ?? 0;
          return (
            <li key={i.id}>
              <Link to={`/stock/${i.id}`}>
                <span>
                  {i.name}
                  <small className="muted"> {naira(i.sell_price)}</small>
                </span>
                <strong className={left <= i.low_stock_at ? 'warn' : ''}>
                  {left} {i.unit}
                </strong>
              </Link>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}

export function ItemForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = useLiveQuery(async () => (id ? await db.items.get(id) : undefined), [id]);
  const editing = Boolean(id);
  const [form, setForm] = useState<{ name: string; unit: string; cost: string; price: string; qty: string; low: string } | null>(null);
  const [error, setError] = useState('');

  const f = form ?? (existing
    ? { name: existing.name, unit: existing.unit, cost: fromKobo(existing.cost_price), price: fromKobo(existing.sell_price), qty: '', low: String(existing.low_stock_at) }
    : { name: '', unit: 'pcs', cost: '', price: '', qty: '', low: '5' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setForm({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const cost = toKobo(f.cost || '0');
    const price = toKobo(f.price);
    const qty = f.qty ? Number(f.qty) : 0;
    if (!f.name.trim()) return setError('Enter the item name.');
    if (price === null || cost === null) return setError('Check the prices.');
    if (!Number.isFinite(qty) || qty < 0) return setError('Check the quantity.');
    const itemId = id ?? newId();
    await save({
      items: [{ id: itemId, name: f.name.trim(), unit: f.unit || 'pcs', cost_price: cost, sell_price: price, low_stock_at: Number(f.low) || 0, archived: false }],
      stock_moves: qty > 0 ? [{ item_id: itemId, qty_change: qty, reason: 'restock', sale_id: null, note: editing ? 'Restock' : 'Opening stock' }] : [],
    });
    navigate(`/stock/${itemId}`, { replace: true });
  }

  if (editing && existing === undefined) return null;
  return (
    <Page title={editing ? 'Edit item' : 'New item'} back>
      <form className="card form" onSubmit={submit}>
        <Field label="Item name">
          <input value={f.name} onChange={set('name')} placeholder="Peak Milk (tin)" required />
        </Field>
        <Field label="Unit" hint="pcs, carton, bag, kg, litre, yard…">
          <input value={f.unit} onChange={set('unit')} />
        </Field>
        <div className="grid2">
          <Field label="Cost price (₦)">
            <input inputMode="decimal" value={f.cost} onChange={set('cost')} placeholder="450" />
          </Field>
          <Field label="Selling price (₦)">
            <input inputMode="decimal" value={f.price} onChange={set('price')} placeholder="500" required />
          </Field>
        </div>
        <div className="grid2">
          <Field label={editing ? 'Add to stock' : 'Quantity in stock'}>
            <input inputMode="decimal" value={f.qty} onChange={set('qty')} placeholder="0" />
          </Field>
          <Field label="Warn me at">
            <input inputMode="numeric" value={f.low} onChange={set('low')} />
          </Field>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">Save item</button>
      </form>
    </Page>
  );
}

const REASONS: [string, string][] = [['restock', 'Restock'], ['damage', 'Damaged / lost'], ['adjust', 'Count fix']];

export function ItemDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const item = useLiveQuery(() => db.items.get(id), [id]);
  const stock = useStock();
  const moves = useLiveQuery(() => db.stock_moves.where('item_id').equals(id).filter((m) => !m.deleted).reverse().sortBy('created_at'), [id]);
  const [reason, setReason] = useState('restock');
  const [qty, setQty] = useState('');

  if (!item) return null;
  const left = stock?.get(id) ?? 0;

  async function move(e: FormEvent) {
    e.preventDefault();
    const n = Number(qty);
    if (!n) return;
    // Restock adds. Damage removes. Count fix sets the change to reach the counted number.
    const change = reason === 'restock' ? Math.abs(n) : reason === 'damage' ? -Math.abs(n) : n - left;
    await save({ stock_moves: [{ item_id: id, qty_change: change, reason: reason as 'restock' | 'damage' | 'adjust', sale_id: null, note: '' }] });
    setQty('');
  }

  async function archive() {
    await save({ items: [{ ...item!, archived: true }] });
    navigate('/stock', { replace: true });
  }

  return (
    <Page title={item.name} back action={can('stock.edit') && <Link to={`/stock/${id}/edit`} className="btn small">Edit</Link>}>
      <div className="stats">
        <Stat label="In stock" value={`${left} ${item.unit}`} tone={left <= item.low_stock_at ? 'warn' : undefined} />
        <Stat label="Sells for" value={naira(item.sell_price)} />
        {can('cost') && <Stat label="Costs" value={naira(item.cost_price)} />}
        {can('profit') && <Stat label="Profit each" value={naira(item.sell_price - item.cost_price)} tone="good" />}
      </div>
      {can('stock.edit') && <form className="card form" onSubmit={move}>
        <h2>Change stock</h2>
        <Choice value={reason} onChange={setReason} options={REASONS} />
        <Field label={reason === 'adjust' ? 'How many do you have now?' : 'How many?'}>
          <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required />
        </Field>
        <button className="btn primary">Save</button>
      </form>}
      <section className="card">
        <h2>History</h2>
        <ul className="list">
          {moves?.slice(0, 30).map((m) => (
            <li key={m.id} className="line">
              <span>
                {shortDate(m.created_at)} <small className="muted">{m.reason}</small>
              </span>
              <strong className={m.qty_change < 0 ? 'bad' : 'good'}>{m.qty_change > 0 ? `+${m.qty_change}` : m.qty_change}</strong>
            </li>
          ))}
        </ul>
      </section>
      {can('stock.edit') && <button className="link danger" onClick={archive}>Stop selling this item</button>}
    </Page>
  );
}
