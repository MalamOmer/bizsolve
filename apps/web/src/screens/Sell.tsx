import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Icon, Page, ScanButton } from '../components';
import { db, getMeta, newId, save, setMeta, type Channel, type Item, type SalePart, type SaleMethod } from '../lib/db';
import { fromKobo, naira, toKobo } from '../lib/money';
import { can, has } from '../lib/session';
import { priceFor } from '../lib/prices';
import { useItems, useStock } from '../lib/queries';
import { t } from '../lib/i18n';

interface Line { key: string; item_id: string | null; name: string; qty: number; unit_price: number; unit_cost: number; manual?: boolean; wholesale?: boolean }

interface Part { method: SalePart['method']; amount: string; account_id: string | null }

const CHANNELS: [Channel, string][] = [['shop', 'Shop'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram'], ['phone', 'Phone call'], ['market', 'Market'], ['other', 'Other']];
const PAY_OPTIONS: [SalePart['method'], string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS'], ['ussd', 'USSD']];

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
  const [discount, setDiscount] = useState('');
  const [channel, setChannel] = useState<Channel>('shop');
  const [note, setNote] = useState('');
  const [parts, setParts] = useState<Part[]>([{ method: 'cash', amount: '', account_id: null }, { method: 'transfer', amount: '', account_id: null }]);
  const [editing, setEditing] = useState<string | null>(null);
  const mayDiscount = can('discount');
  const wholesaleOn = has('wholesale_prices');
  const byId = useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items]);
  // How often each item sold in the last 30 days, so the best sellers come first.
  const sold = useLiveQuery(async () => {
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const map = new Map<string, number>();
    for (const l of await db.sale_items.where('created_at').above(since).toArray()) {
      if (!l.deleted && l.item_id) map.set(l.item_id, (map.get(l.item_id) ?? 0) + 1);
    }
    return map;
  });
  /** A line with its quantity changed, keeping a hand-typed price and otherwise moving between retail and wholesale. */
  const withQty = (l: Line, qty: number): Line => {
    const item = l.item_id ? byId.get(l.item_id) : undefined;
    if (!item || l.manual) return { ...l, qty };
    const p = priceFor(item, qty, wholesaleOn);
    return { ...l, qty, unit_price: p.price, wholesale: p.wholesale };
  };

  const subtotal = lines.reduce((a, l) => a + Math.round(l.qty * l.unit_price), 0);
  const off = mayDiscount && discount ? toKobo(discount) ?? 0 : 0;
  const total = Math.max(0, subtotal - off);
  const partsSum = parts.reduce((a, p) => a + (toKobo(p.amount) ?? 0), 0);

  function setPart(i: number, change: Partial<Part>) {
    setParts((ps) => {
      const next = ps.map((p, j) => (j === i ? { ...p, ...change } : p));
      // Fill the last part with what is left, so the parts always add up to the total.
      if (change.amount !== undefined && next.length === 2 && i === 0) {
        const left = total - (toKobo(next[0]!.amount) ?? 0);
        next[1] = { ...next[1]!, amount: left > 0 ? fromKobo(left) : '' };
      }
      return next;
    });
  }

  function setPrice(key: string, value: string) {
    const k = toKobo(value);
    if (k === null) return;
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, unit_price: k, manual: true, wholesale: false } : l)));
  }
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [...(items ?? [])].sort((a, b) => (sold?.get(b.id) ?? 0) - (sold?.get(a.id) ?? 0));
    return (items ?? []).filter((i) => i.name.toLowerCase().includes(q) || (i.code ?? '').toLowerCase() === q);
  }, [items, search, sold]);

  const inBasket = useMemo(() => new Map(lines.filter((l) => l.item_id).map((l) => [l.item_id!, l.qty])), [lines]);
  const basketCount = lines.reduce((a, l) => a + l.qty, 0);

  function add(item: Item) {
    setLines((ls) => {
      const found = ls.find((l) => l.item_id === item.id);
      if (found) return ls.map((l) => (l === found ? withQty(l, l.qty + 1) : l));
      const p = priceFor(item, 1, wholesaleOn);
      return [...ls, { key: item.id, item_id: item.id, name: item.name, qty: 1, unit_price: p.price, unit_cost: item.cost_price, wholesale: p.wholesale }];
    });
  }

  /** A scanned or typed code adds its item straight to the basket. */
  function addByCode(code: string) {
    // A barcode or item code first; otherwise Enter adds the only product whose name matches.
    const item = (items ?? []).find((i) => i.code && i.code === code.trim())
      ?? (code.trim() && shown.length === 1 ? shown[0] : undefined);
    if (item) {
      add(item);
      setSearch('');
    } else setSearch(code);
  }

  function addQuick() {
    const amount = toKobo(quick.amount);
    if (!amount) return;
    setLines((ls) => [...ls, { key: newId(), item_id: null, name: quick.name || t('Other item'), qty: 1, unit_price: amount, unit_cost: 0 }]);
    setQuick({ name: '', amount: '' });
  }

  function changeQty(key: string, delta: number) {
    setLines((ls) => ls.map((l) => (l.key === key ? withQty(l, l.qty + delta) : l)).filter((l) => l.qty > 0));
  }

  async function complete() {
    setError('');
    if (!lines.length) return setError(t('Add at least one item.'));
    if (off > subtotal) return setError(t('The discount is more than the sale.'));
    let custId: string | null = customerId || null;
    let paid = total;
    let saleParts: { method: SalePart['method']; account_id: string | null; amount: number }[] | null = null;
    if (method === 'split') {
      saleParts = parts.map((p) => ({ method: p.method, account_id: p.account_id, amount: toKobo(p.amount) ?? 0 })).filter((p) => p.amount > 0);
      if (saleParts.length < 2) return setError(t('Enter at least two amounts for a split payment.'));
      if (partsSum !== total) return setError(t('The amounts add up to {sum}, not {total}.', { sum: naira(partsSum), total: naira(total) }));
    }
    if (method === 'credit') {
      if (!custId && !newCustomer.name.trim()) return setError(t('Choose who is buying on credit.'));
      const p = paidNow ? toKobo(paidNow) : 0;
      if (p === null || p > total) return setError(t('Amount paid now is not correct.'));
      paid = p;
    }
    setBusy(true);
    const saleId = newId();
    const receipt_no = await nextReceiptNo();
    const customerRows = [];
    if (!custId && newCustomer.name.trim()) {
      custId = newId();
      customerRows.push({ id: custId, name: newCustomer.name.trim(), phone: newCustomer.phone.trim(), note: '' });
    }
    await save({
      customers: customerRows,
      sales: [{
        id: saleId, receipt_no, customer_id: custId, total, paid, payment_method: method, account_id: method === 'split' ? null : accountId,
        note: note.trim(), discount: off, channel, parts: saleParts, cancelled_at: null,
      }],
      sale_items: lines.map((l) => ({ sale_id: saleId, item_id: l.item_id, name: l.name, qty: l.qty, unit_price: l.unit_price, unit_cost: l.unit_cost })),
      stock_moves: lines
        .filter((l) => l.item_id)
        .map((l) => ({ item_id: l.item_id!, qty_change: -l.qty, reason: 'sale' as const, sale_id: saleId, note: '' })),
    });
    navigate(`/receipt/${saleId}`, { replace: true });
  }

  return (
    <Page title="New sale" wide>
      <div className="sell">
      <div className="sell-pick">
      <div className="row search-row">
        <input className="search" type="search" aria-label={t('Search products by name')} placeholder={t('Search products by name')} value={search} onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addByCode(search); }} />
        {has('barcode') && <ScanButton onCode={addByCode} />}
      </div>
      {items && items.length > 0 && <p className="muted sell-hint">{t('Tap + on a product to add it. Tap again to add one more.')}</p>}
      {search.trim() !== '' && shown.length === 0 && <p className="muted">{t('No product called "{q}". Use "Add an item not in your list" below.', { q: search.trim() })}</p>}
      {items && items.length === 0 && <Empty>{t('No items yet. Use "Add an item not in your list" below, or add items in Stock.')}</Empty>}
      <div className="tiles">
        {shown.map((i) => {
          const left = stock?.get(i.id) ?? 0;
          return (
            <button key={i.id} type="button" className={inBasket.has(i.id) ? 'tile in' : 'tile'} onClick={() => add(i)}
              aria-label={t('Add {name}, {price}', { name: i.name, price: naira(i.sell_price) }) + (inBasket.has(i.id) ? `, ${t('{n} in basket', { n: inBasket.get(i.id)! })}` : '')}>
              {i.photo && <img src={i.photo} alt="" className="tile-photo" />}
              <span className="tile-name">{i.name}</span>
              <strong>{naira(i.sell_price)}</strong>
              <small className={left <= i.low_stock_at ? 'warn' : 'muted'}>
                {t('{n} {unit} left', { n: left, unit: i.unit })}
              </small>
              <span className="tile-add" aria-hidden="true">
                {inBasket.has(i.id) ? <span className="tile-count">{inBasket.get(i.id)}</span> : null}
                <span className="tile-plus"><Icon name="plus" size={18} /></span>
              </span>
            </button>
          );
        })}
      </div>

      <details className="card">
        <summary>{t('Add an item not in your list')}</summary>
        <div className="row">
          <input placeholder={t('What was sold')} value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} />
          <input placeholder={t('₦ Amount')} inputMode="decimal" value={quick.amount} onChange={(e) => setQuick({ ...quick, amount: e.target.value })} />
          <button className="btn" onClick={addQuick}>{t('Add')}</button>
        </div>
      </details>

      </div>
      <div className="sell-cart">
      {lines.length > 0 && (
        <section className="card" id="basket">
          <h2>{t('Basket')}</h2>
          <ul className="list">
            {lines.map((l) => (
              <li key={l.key} className="line">
                <span>
                  {l.name}
                  {l.wholesale && <small className="tag"> {t('wholesale')}</small>}
                  {editing === l.key ? (
                    <input className="price-edit" inputMode="decimal" autoFocus defaultValue={fromKobo(l.unit_price)}
                      onBlur={(e) => { setPrice(l.key, e.target.value); setEditing(null); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                  ) : mayDiscount ? (
                    <button type="button" className="link small" onClick={() => setEditing(l.key)}> × {naira(l.unit_price)} ✎</button>
                  ) : (
                    <small className="muted"> × {naira(l.unit_price)}</small>
                  )}
                </span>
                <span className="qty">
                  <button className="icon-btn" onClick={() => changeQty(l.key, -1)} aria-label={t('Less')}><Icon name="minus" size={18} /></button>
                  <strong>{l.qty}</strong>
                  <button className="icon-btn" onClick={() => changeQty(l.key, 1)} aria-label={t('More')}><Icon name="plus" size={18} /></button>
                  {l.item_id && (byId.get(l.item_id)?.pack_size ?? 0) > 1 && (
                    <button type="button" className="link small" onClick={() => changeQty(l.key, byId.get(l.item_id!)!.pack_size!)}>
                      + 1 {byId.get(l.item_id)!.pack_unit || 'pack'}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {mayDiscount && (
            <div className="line">
              <span>{t('Discount')}</span>
              <input className="price-edit" inputMode="decimal" placeholder="₦0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
          )}
          <div className="total">
            <span>{t('Total')}</span>
            <strong>{naira(total)}</strong>
          </div>

          <Field label="How did they pay?">
            <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={[['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS'], ['ussd', 'USSD'], ['split', 'Split'], ['credit', 'Owing']]} />
            {method !== 'split' && <AccountPicker method={method === 'credit' ? 'cash' : method} value={accountId} onChange={setAccountId} />}
          </Field>

          {method === 'split' && (
            <div className="inset">
              {parts.map((p, i) => (
                <div key={i}>
                  <div className="row">
                    <Choice value={p.method} onChange={(m) => setPart(i, { method: m, account_id: null })} options={PAY_OPTIONS} />
                    <input inputMode="decimal" placeholder={t('₦ Amount')} value={p.amount} onChange={(e) => setPart(i, { amount: e.target.value })} />
                  </div>
                  <AccountPicker method={p.method} value={p.account_id} onChange={(id) => setPart(i, { account_id: id })} />
                </div>
              ))}
              {parts.length < 4 && (
                <button type="button" className="link small" onClick={() => setParts((ps) => [...ps, { method: 'pos', amount: '', account_id: null }])}>{t('+ Another part')}</button>
              )}
              <p className={partsSum === total ? 'muted' : 'warn'}>{t('Adds up to {sum} of {total}', { sum: naira(partsSum), total: naira(total) })}</p>
            </div>
          )}

          {method !== 'credit' && (
            <details className="inset">
              <summary>{t('Customer, note and where the sale came from')}</summary>
              <Field label="Customer (optional)">
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="">{t('No customer, or a new one')}</option>
                  {customers?.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              {!customerId && (
                <div className="row">
                  <input placeholder={t('New customer name')} value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} />
                  <input placeholder={t('Phone (optional)')} inputMode="tel" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} />
                </div>
              )}
              <Field label="Where from?">
                <Choice value={channel} onChange={setChannel} options={CHANNELS} />
              </Field>
              <Field label="Note">
                <input placeholder={t('For example: to deliver on Monday')} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </details>
          )}

          {method === 'credit' && (
            <>
              <Field label="Customer">
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="">{t('+ New customer')}</option>
                  {customers?.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              {!customerId && (
                <div className="row">
                  <input placeholder={t('Customer name')} value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} />
                  <input placeholder={t('Phone (optional)')} inputMode="tel" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} />
                </div>
              )}
              <Field label="Amount paid now (if any)">
                <input inputMode="decimal" placeholder="₦0" value={paidNow} onChange={(e) => setPaidNow(e.target.value)} />
              </Field>
              <Field label="Where from?">
                <Choice value={channel} onChange={setChannel} options={CHANNELS} />
              </Field>
              <Field label="Note">
                <input placeholder={t('For example: pays on Friday')} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </>
          )}

          {error && <p className="error">{error}</p>}
          <button className="btn primary big block" onClick={complete} disabled={busy}>
            {t('Save sale · {total}', { total: naira(total) })}
          </button>
        </section>
      )}
      </div>
      </div>
      {lines.length > 0 && (
        <div className="basket-bar">
          <span>{t('{n} in basket', { n: basketCount })} <strong>{naira(total)}</strong></span>
          <button type="button" className="btn primary" onClick={() => document.getElementById('basket')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{t('See basket')}</button>
        </div>
      )}
    </Page>
  );
}
