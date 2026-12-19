import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Icon, Page } from '../components';
import { db, getMeta, newId, save, setMeta, type SaleMethod } from '../lib/db';
import { naira, toKobo } from '../lib/money';
import { useItems, useStock } from '../lib/queries';

interface Line { key: string; item_id: string | null; name: string; qty: number; unit_price: number; unit_cost: number }

async function nextReceiptNo(): Promise<string> {
  // Device code + date + counter, so two phones in one shop never clash.
  let device = await getMeta<string>('device', '');
  if (!device) {
    device = Math.random().toString(36).slice(2, 4).toUpperCase();
    await setMeta('device', device);
  }
  const d = new Date();
  const day = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const counterKey = `receipt-${day}`;
  const n = (await getMeta<number>(counterKey, 0)) + 1;
  await setMeta(counterKey, n);
  return `${device}${day}-${String(n).padStart(3, '0')}`;
}

export function Sell() {
  const navigate = useNavigate();
  const items = useItems();
  const stock = useStock();
  const customers = useLiveQuery(() => db.customers.orderBy('name').filter((c) => !c.deleted).toArray());
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<SaleMethod>('cash');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '' });
  const [paidNow, setPaidNow] = useState('');
  const [quick, setQuick] = useState({ name: '', amount: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const total = lines.reduce((a, l) => a + Math.round(l.qty * l.unit_price), 0);
  const shown = useMemo(
    () => (items ?? []).filter((i) => i.name.toLowerCase().includes(search.toLowerCase())),
    [items, search],
  );

  function add(item: { id: string; name: string; sell_price: number; cost_price: number }) {
    setLines((ls) => {
      const found = ls.find((l) => l.item_id === item.id);
      if (found) return ls.map((l) => (l === found ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { key: item.id, item_id: item.id, name: item.name, qty: 1, unit_price: item.sell_price, unit_cost: item.cost_price }];
    });
  }

  function addQuick() {
    const amount = toKobo(quick.amount);
    if (!amount) return;
    setLines((ls) => [...ls, { key: newId(), item_id: null, name: quick.name || 'Other item', qty: 1, unit_price: amount, unit_cost: 0 }]);
    setQuick({ name: '', amount: '' });
  }

  function changeQty(key: string, delta: number) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0));
  }

  async function complete() {
    setError('');
    if (!lines.length) return setError('Add at least one item.');
    let custId: string | null = customerId || null;
    let paid = total;
    if (method === 'credit') {
      if (!custId && !newCustomer.name.trim()) return setError('Choose who is buying on credit.');
      const p = paidNow ? toKobo(paidNow) : 0;
      if (p === null || p > total) return setError('Amount paid now is not correct.');
      paid = p;
    }
    setBusy(true);
    const saleId = newId();
    const receipt_no = await nextReceiptNo();
    const customerRows = [];
    if (method === 'credit' && !custId) {
      custId = newId();
      customerRows.push({ id: custId, name: newCustomer.name.trim(), phone: newCustomer.phone.trim(), note: '' });
    }
    await save({
      customers: customerRows,
      sales: [{ id: saleId, receipt_no, customer_id: custId, total, paid, payment_method: method, account_id: accountId, note: '' }],
      sale_items: lines.map((l) => ({ sale_id: saleId, item_id: l.item_id, name: l.name, qty: l.qty, unit_price: l.unit_price, unit_cost: l.unit_cost })),
      stock_moves: lines
        .filter((l) => l.item_id)
        .map((l) => ({ item_id: l.item_id!, qty_change: -l.qty, reason: 'sale' as const, sale_id: saleId, note: '' })),
    });
    navigate(`/receipt/${saleId}`, { replace: true });
  }

  return (
    <Page title="New sale">
      <input className="search" placeholder="Search items…" value={search} onChange={(e) => setSearch(e.target.value)} />
      {items && items.length === 0 && <Empty>No items yet. Use "Quick sale" below or add items in Stock.</Empty>}
      <div className="tiles">
        {shown.map((i) => {
          const left = stock?.get(i.id) ?? 0;
          return (
            <button key={i.id} className="tile" onClick={() => add(i)}>
              <span className="tile-name">{i.name}</span>
              <strong>{naira(i.sell_price)}</strong>
              <small className={left <= i.low_stock_at ? 'warn' : 'muted'}>
                {left} {i.unit} left
              </small>
            </button>
          );
        })}
      </div>

      <details className="card">
        <summary>Quick sale (item not in stock list)</summary>
        <div className="row">
          <input placeholder="What was sold" value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} />
          <input placeholder="₦ Amount" inputMode="decimal" value={quick.amount} onChange={(e) => setQuick({ ...quick, amount: e.target.value })} />
          <button className="btn" onClick={addQuick}>Add</button>
        </div>
      </details>

      {lines.length > 0 && (
        <section className="card">
          <h2>Basket</h2>
          <ul className="list">
            {lines.map((l) => (
              <li key={l.key} className="line">
                <span>
                  {l.name}
                  <small className="muted"> × {naira(l.unit_price)}</small>
                </span>
                <span className="qty">
                  <button className="icon-btn" onClick={() => changeQty(l.key, -1)} aria-label="Less"><Icon name="minus" size={18} /></button>
                  <strong>{l.qty}</strong>
                  <button className="icon-btn" onClick={() => changeQty(l.key, 1)} aria-label="More"><Icon name="plus" size={18} /></button>
                </span>
              </li>
            ))}
          </ul>
          <div className="total">
            <span>Total</span>
            <strong>{naira(total)}</strong>
          </div>

          <Field label="How did they pay?">
            <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={[['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS'], ['credit', 'Owing']]} />
            <AccountPicker method={method === 'credit' ? 'cash' : method} value={accountId} onChange={setAccountId} />
          </Field>

          {method === 'credit' && (
            <>
              <Field label="Customer">
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="">+ New customer</option>
                  {customers?.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              {!customerId && (
                <div className="row">
                  <input placeholder="Customer name" value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} />
                  <input placeholder="Phone (optional)" inputMode="tel" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} />
                </div>
              )}
              <Field label="Amount paid now (if any)">
                <input inputMode="decimal" placeholder="₦0" value={paidNow} onChange={(e) => setPaidNow(e.target.value)} />
              </Field>
            </>
          )}

          {error && <p className="error">{error}</p>}
          <button className="btn primary big block" onClick={complete} disabled={busy}>
            Save sale · {naira(total)}
          </button>
        </section>
      )}
    </Page>
  );
}
