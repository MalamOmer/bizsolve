import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Choice, Empty, Field, Icon, Page, ScanButton, Stat } from '../components';
import { CatalogueCard } from './Shop';
import { MAX_ITEM_PHOTO, shrinkImage } from '../lib/images';
import { db, newId, save, type Item, type MoveReason } from '../lib/db';
import { fromDateInput, shortDate, toDateInput } from '../lib/dates';
import { promoFor } from '../lib/prices';
import { useMoveNames } from './StockTools';
import { MOVE_LABEL } from '../lib/ledger';
import { fromKobo, naira, toKobo } from '../lib/money';
import { PRODUCT_COLUMNS, readProducts, toCsv } from '../lib/csv';
import { useItems, useStock } from '../lib/queries';
import { can, has, loadSession } from '../lib/session';
import { t } from '../lib/i18n';

/** How much stock reads in packs as well as units, for example "50 pcs (2 cartons and 2 pcs)". */
export function inPacks(qty: number, item: Pick<Item, 'unit' | 'pack_unit' | 'pack_size'>): string {
  const size = item.pack_size ?? 0;
  if (!item.pack_unit || size <= 1 || qty < size) return '';
  const packs = Math.floor(qty / size);
  const rest = +(qty - packs * size).toFixed(3);
  return `${packs} ${item.pack_unit}${packs === 1 ? '' : 's'}${rest ? ` and ${rest} ${item.unit}` : ''}`;
}

export function StockList() {
  const items = useItems();
  const stock = useStock();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const session = loadSession();
  const q = search.trim().toLowerCase();
  const categories = [...new Set((items ?? []).map((i) => i.category ?? '').filter(Boolean))].sort();
  const left = (i: Item) => stock?.get(i.id) ?? 0;
  const low = (items ?? []).filter((i) => left(i) <= i.low_stock_at);
  const shown = (lowOnly ? low : items ?? []).filter(
    (i) => (!q || i.name.toLowerCase().includes(q) || (i.code ?? '').toLowerCase() === q) && (!category || i.category === category),
  );
  const atCost = (items ?? []).reduce((a, i) => a + Math.max(0, left(i)) * i.cost_price, 0);
  const atPrice = (items ?? []).reduce((a, i) => a + Math.max(0, left(i)) * i.sell_price, 0);
  const reorder = `Items to buy for ${session?.business.name ?? 'the shop'}:\n${low.map((i) => `- ${i.name}: ${left(i)} ${i.unit} left`).join('\n')}`;

  return (
    <Page title="Products and stock" wide action={can('stock.edit') && <Link to="/stock/new" className="btn small primary"><Icon name="plus" size={18} />{t('Product')}</Link>}>
      <div className="stats">
        <Stat label="Items" value={String(items?.length ?? 0)} />
        <Stat label="Running low" value={String(low.length)} tone={low.length ? 'warn' : undefined} />
        {can('cost') && <Stat label="Stock value (cost)" value={naira(atCost)} />}
        <Stat label="Stock value (selling)" value={naira(atPrice)} />
      </div>
      {can('settings') && (items?.length ?? 0) > 0 && <CatalogueCard />}
      <div className="row search-row">
        <input className="search" placeholder="Search by name or code…" value={search} onChange={(e) => setSearch(e.target.value)} />
        {has('barcode') && <ScanButton onCode={setSearch} />}
      </div>
      {(categories.length > 0 || low.length > 0) && (
        <div className="chips">
          <button type="button" className={!category && !lowOnly ? 'chip on' : 'chip'} onClick={() => { setCategory(''); setLowOnly(false); }}>{t('All')}</button>
          {low.length > 0 && <button type="button" className={lowOnly ? 'chip on' : 'chip'} onClick={() => setLowOnly(!lowOnly)}>{t('Running low')}</button>}
          {categories.map((c) => (
            <button type="button" key={c} className={category === c ? 'chip on' : 'chip'} onClick={() => setCategory(category === c ? '' : c)}>{c}</button>
          ))}
        </div>
      )}
      {(can('stock.count') || has('advanced_stock') || has('barcode') || has('branches')) && (
        <div className="chips">
          {can('stock.count') && <Link to="/stock/count" className="chip">{t('Count stock')}</Link>}
          {has('barcode') && can('stock.edit') && <Link to="/stock/labels" className="chip">{t('Barcode labels')}</Link>}
          {has('advanced_stock') && <Link to="/stock/expiry" className="chip">{t('Expiry dates')}</Link>}
          {has('branches') && can('stock.edit') && <Link to="/transfers" className="chip">{t('Branch transfers')}</Link>}
        </div>
      )}
      {lowOnly && low.length > 0 && (
        <a className="btn block" href={`https://wa.me/?text=${encodeURIComponent(reorder)}`} target="_blank" rel="noreferrer">{t('Share the list of items to buy')}</a>
      )}
      {items?.length === 0 && <Empty icon="box">{t('Add the things you sell, with their cost and selling price. Then every sale takes them out of stock for you.')}</Empty>}
      {shown.length > 0 && <ul className="list card tight">
        {shown.map((i) => (
          <li key={i.id}>
            <Link to={`/stock/${i.id}`}>
              {i.photo ? <img src={i.photo} alt="" className="thumb-sm" /> : <span className="thumb-sm"><Icon name="box" size={18} /></span>}
              <span className="stack grow">
                <span>{i.name}</span>
                <small className="muted">{promoFor(i) !== null ? <><s>{naira(i.sell_price)}</s> {naira(promoFor(i)!)}</> : naira(i.sell_price)}{i.category ? `, ${i.category}` : ''}</small>
              </span>
              <span className={`level ${left(i) <= 0 ? 'bad' : left(i) <= i.low_stock_at ? 'low' : 'ok'}`}>
                {left(i) <= 0 ? t('Sold out') : `${left(i)} ${i.unit}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>}
      {can('stock.edit') && (
        <p className="center">
          <Link to="/stock/import" className="link small">Bring in or save your product list {has('import_export') ? '' : '(BizSuper)'}</Link>
        </p>
      )}
    </Page>
  );
}

type ItemFields = { name: string; code: string; category: string; unit: string; cost: string; price: string; qty: string; low: string; packUnit: string; packSize: string; wholesale: string; wholesaleMin: string;
  promo: string; promoUntil: string; supplier: string; expiry: boolean; variant: string };

export function ItemForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const parentId = params.get('parent');
  const existing = useLiveQuery(async () => (id ? await db.items.get(id) : undefined), [id]);
  const parent = useLiveQuery(async () => (parentId ? await db.items.get(parentId) : undefined), [parentId]);
  const suppliers = useLiveQuery(async () => (await db.suppliers.orderBy('name').toArray()).filter((x) => !x.deleted));
  const categories = useLiveQuery(async () => [...new Set((await db.items.toArray()).map((i) => i.category ?? '').filter(Boolean))].sort());
  const editing = Boolean(id);
  const [form, setForm] = useState<ItemFields | null>(null);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [photoBusy, setPhotoBusy] = useState(false);
  const wholesale = has('wholesale_prices');
  const shownPhoto = photo === undefined ? existing?.photo ?? null : photo;

  const f: ItemFields = form ?? (existing
    ? {
        name: existing.name, code: existing.code ?? '', category: existing.category ?? '', unit: existing.unit,
        cost: fromKobo(existing.cost_price), price: fromKobo(existing.sell_price), qty: '', low: String(existing.low_stock_at),
        packUnit: existing.pack_unit ?? '', packSize: existing.pack_size ? String(existing.pack_size) : '',
        wholesale: existing.wholesale_price ? fromKobo(existing.wholesale_price) : '', wholesaleMin: existing.wholesale_min ? String(existing.wholesale_min) : '',
        promo: existing.promo_price ? fromKobo(existing.promo_price) : '', promoUntil: existing.promo_until ? toDateInput(existing.promo_until) : '',
        supplier: existing.supplier_id ?? '', expiry: Boolean(existing.track_expiry), variant: existing.variant ?? '',
      }
    : parent
    ? {
        // A new size or colour starts from its main product.
        name: parent.name, code: '', category: parent.category ?? '', unit: parent.unit, cost: fromKobo(parent.cost_price), price: fromKobo(parent.sell_price), qty: '', low: String(parent.low_stock_at),
        packUnit: parent.pack_unit ?? '', packSize: parent.pack_size ? String(parent.pack_size) : '', wholesale: parent.wholesale_price ? fromKobo(parent.wholesale_price) : '', wholesaleMin: parent.wholesale_min ? String(parent.wholesale_min) : '',
        promo: '', promoUntil: '', supplier: parent.supplier_id ?? '', expiry: Boolean(parent.track_expiry), variant: '',
      }
    : { name: '', code: '', category: '', unit: 'pcs', cost: '', price: '', qty: '', low: '5', packUnit: '', packSize: '', wholesale: '', wholesaleMin: '', promo: '', promoUntil: '', supplier: '', expiry: false, variant: '' });
  const parentOf = existing?.parent_id ?? parentId ?? null;
  const set = (k: keyof ItemFields) => (e: { target: { value: string } }) => setForm({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const cost = toKobo(f.cost || '0');
    const price = toKobo(f.price);
    const whole = toKobo(f.wholesale || '0');
    const qty = f.qty ? Number(f.qty) : 0;
    const packSize = f.packSize ? Number(f.packSize) : 0;
    const wholesaleMin = f.wholesaleMin ? Number(f.wholesaleMin) : 0;
    if (!f.name.trim()) return setError('Enter the item name.');
    if (price === null || cost === null || whole === null) return setError('Check the prices.');
    if (!Number.isFinite(qty) || qty < 0) return setError('Check the quantity.');
    if (!Number.isFinite(packSize) || packSize < 0 || (f.packUnit.trim() && packSize < 2)) return setError('Say how many are in one pack.');
    if (!Number.isFinite(wholesaleMin) || wholesaleMin < 0) return setError('Check the wholesale quantity.');
    if (whole > 0 && wholesaleMin <= 0) return setError('Say how many a customer buys to get the wholesale price.');
    const promo = toKobo(f.promo || '0');
    if (promo === null || (promo > 0 && promo >= price)) return setError('The sale price must be below the selling price.');
    if (parentOf && !f.variant.trim()) return setError('Say which size or colour this is.');
    const code = f.code.trim();
    if (code) {
      const clash = (await db.items.where('code').equals(code).toArray()).find((i) => i.id !== id && !i.deleted && !i.archived);
      if (clash) return setError(`${clash.name} already has this code.`);
    }
    const itemId = id ?? newId();
    await save({
      items: [{
        ...(existing ?? {}), id: itemId, name: f.name.trim(), unit: f.unit || 'pcs', cost_price: cost, sell_price: price, low_stock_at: Number(f.low) || 0, archived: false,
        code, category: f.category.trim(), pack_unit: f.packUnit.trim(), pack_size: f.packUnit.trim() ? packSize : 0,
        wholesale_price: whole, wholesale_min: whole ? wholesaleMin : 0, photo: shownPhoto,
        promo_price: promo, promo_until: promo ? fromDateInput(f.promoUntil) : null, supplier_id: f.supplier || null, track_expiry: f.expiry,
        parent_id: parentOf, variant: parentOf ? f.variant.trim() : '',
      }],
      stock_moves: qty > 0 ? [{ item_id: itemId, qty_change: qty, reason: 'restock', sale_id: null, note: editing ? 'Restock' : 'Opening stock' }] : [],
    });
    navigate(`/stock/${itemId}`, { replace: true });
  }

  if (editing && existing === undefined) return null;
  return (
    <Page title={editing ? 'Edit item' : parentOf ? 'New size or colour' : 'New item'} back>
      <form className="card form" onSubmit={submit}>
        <div className="photo-pick">
          {shownPhoto ? <img src={shownPhoto} alt="" className="item-photo" /> : <span className="item-photo empty-photo"><Icon name="box" size={28} /></span>}
          <label className="btn small">
            {photoBusy ? 'Getting the photo…' : shownPhoto ? 'Change photo' : 'Add a photo'}
            <input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setPhotoBusy(true);
              try { setPhoto(await shrinkImage(file, { sizes: [480, 360, 240], maxChars: MAX_ITEM_PHOTO, photo: true })); }
              catch (err) { setError((err as Error).message); }
              setPhotoBusy(false);
            }} />
          </label>
          {shownPhoto && <button type="button" className="link small danger" onClick={() => setPhoto(null)}>{t('Remove')}</button>}
        </div>
        <Field label="Item name">
          <input value={f.name} onChange={set('name')} placeholder="Peak Milk (tin)" required />
        </Field>
        {parentOf && (
          <Field label="Size or colour" hint="Each size or colour keeps its own stock.">
            <input value={f.variant} onChange={set('variant')} placeholder="Large, red, 1 litre…" required />
          </Field>
        )}
        <div className="grid2">
          <Field label="Unit" hint="pcs, bag, kg, litre…">
            <input value={f.unit} onChange={set('unit')} />
          </Field>
          <Field label="Category" hint="Drinks, provisions…">
            <input value={f.category} onChange={set('category')} list="categories" />
            <datalist id="categories">{categories?.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
        </div>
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
        <details className="inset" open={Boolean(f.code || f.packUnit || f.wholesale)}>
          <summary>{t('Code, pack size and wholesale price')}</summary>
          <Field label="Product code" hint="The barcode number, or your own code.">
            <div className="row">
              <input value={f.code} onChange={set('code')} inputMode="text" />
              {has('barcode') && <ScanButton onCode={(code) => setForm({ ...f, code })} />}
            </div>
          </Field>
          <div className="grid2">
            <Field label="Comes in a" hint="carton, crate, bag…">
              <input value={f.packUnit} onChange={set('packUnit')} placeholder="carton" />
            </Field>
            <Field label={`${f.unit || 'pcs'} in one`}>
              <input inputMode="decimal" value={f.packSize} onChange={set('packSize')} placeholder="24" />
            </Field>
          </div>
          {wholesale ? (
            <div className="grid2">
              <Field label="Wholesale price (₦)">
                <input inputMode="decimal" value={f.wholesale} onChange={set('wholesale')} placeholder="470" />
              </Field>
              <Field label="When buying at least">
                <input inputMode="decimal" value={f.wholesaleMin} onChange={set('wholesaleMin')} placeholder="12" />
              </Field>
            </div>
          ) : (
            <p className="muted">{t('Wholesale prices come with BizSuper.')} <Link to="/plan">{t('See the plans')}</Link></p>
          )}
        </details>
        <details className="inset" open={Boolean(f.promo || f.supplier || f.expiry)}>
          <summary>{t('Sale price, supplier and expiry')}</summary>
          <div className="grid2">
            <Field label="Sale price (₦)" hint="Shows at the counter and on your shop page.">
              <input inputMode="decimal" value={f.promo} onChange={set('promo')} placeholder="450" />
            </Field>
            <Field label="Sale ends on" hint="Leave empty to keep it until you change it.">
              <input type="date" value={f.promoUntil} onChange={set('promoUntil')} />
            </Field>
          </div>
          {has('suppliers') && (
            <Field label="Usual supplier" hint="To order more on WhatsApp when it runs low.">
              <select value={f.supplier} onChange={set('supplier')}>
                <option value="">{t('None')}</option>
                {suppliers?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </Field>
          )}
          {has('advanced_stock') && (
            <label className="check">
              <input type="checkbox" checked={f.expiry} onChange={(e) => setForm({ ...f, expiry: e.target.checked })} />
              <span>{t('Track batches and expiry dates for this item')}</span>
            </label>
          )}
        </details>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save item')}</button>
      </form>
    </Page>
  );
}

const ADD_REASONS: MoveReason[] = ['restock'];
const REMOVE_REASONS: MoveReason[] = ['damage', 'expired', 'theft', 'gift', 'other'];
const REASON_CHOICES: [string, string][] = [
  ['restock', 'Restock'], ['damage', 'Damaged'], ['expired', 'Expired'], ['theft', 'Stolen'], ['gift', 'Given away'], ['other', 'Other'], ['adjust', 'Count fix'],
];

export function ItemDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const item = useLiveQuery(() => db.items.get(id), [id]);
  const stock = useStock();
  const moves = useLiveQuery(() => db.stock_moves.where('item_id').equals(id).filter((m) => !m.deleted).reverse().sortBy('created_at'), [id]);
  const variants = useLiveQuery(() => db.items.where('parent_id').equals(id).filter((i) => !i.deleted && !i.archived).toArray(), [id]);
  const parentItem = useLiveQuery(async () => { const i = await db.items.get(id); return i?.parent_id ? db.items.get(i.parent_id) : undefined; }, [id]);
  const supplier = useLiveQuery(async () => { const i = await db.items.get(id); return i?.supplier_id ? db.suppliers.get(i.supplier_id) : undefined; }, [id]);
  const batches = useLiveQuery(() => db.batches.where('item_id').equals(id).filter((b) => !b.deleted && !b.cleared).toArray(), [id]);
  const names = useMoveNames();
  const [allMoves, setAllMoves] = useState(false);
  const [reason, setReason] = useState('restock');
  const [qty, setQty] = useState('');
  const [packs, setPacks] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  if (!item) return null;
  const left = stock?.get(id) ?? 0;
  const hasPack = Boolean(item.pack_unit && (item.pack_size ?? 0) > 1);

  async function move(e: FormEvent) {
    e.preventDefault();
    const n = Number(qty) * (packs && hasPack ? item!.pack_size! : 1);
    if (!Number.isFinite(n) || (!n && reason !== 'adjust')) return;
    if (reason === 'other' && !note.trim()) return setError('Say what happened, so you remember later.');
    // Restock adds. Damage, expiry, theft, gifts and other losses remove. A count fix moves stock to the number counted.
    const r = reason as MoveReason;
    const change = ADD_REASONS.includes(r) ? Math.abs(n) : REMOVE_REASONS.includes(r) ? -Math.abs(n) : n - left;
    if (!change) return setQty('');
    await save({ stock_moves: [{ item_id: id, qty_change: change, reason: r, sale_id: null, note: note.trim() }] });
    setQty('');
    setNote('');
    setError('');
  }

  async function archive() {
    await save({ items: [{ ...item!, archived: true }] });
    navigate('/stock', { replace: true });
  }

  const packText = inPacks(left, item);
  const promo = promoFor(item);
  const orderText = `Hello${supplier ? ` ${supplier.name}` : ''}, please send ${Math.max(item.low_stock_at * 2 - left, 1)} ${item.unit} of ${item.name} to ${loadSession()?.business.name ?? 'my shop'}. Thank you.`;
  return (
    <Page title={item.name} back action={can('stock.edit') && <Link to={`/stock/${id}/edit`} className="btn small">{t('Edit')}</Link>}>
      {item.photo && <img src={item.photo} alt={item.name} className="item-hero" />}
      <div className="stats">
        <Stat label="In stock" value={`${left} ${item.unit}`} tone={left <= item.low_stock_at ? 'warn' : undefined} />
        <Stat label="Sells for" value={naira(promo ?? item.sell_price)} />
        {can('cost') && <Stat label="Costs" value={naira(item.cost_price)} />}
        {can('profit') && <Stat label="Profit each" value={naira(item.sell_price - item.cost_price)} tone="good" />}
      </div>
      {(packText || item.code || item.category || item.wholesale_price) ? (
        <section className="card">
          {packText && <p className="line"><span>{t('In packs')}</span><strong>{packText}</strong></p>}
          {hasPack && <p className="line"><span>One {item.pack_unit}</span><strong>{item.pack_size} {item.unit}</strong></p>}
          {item.wholesale_price ? <p className="line"><span>Wholesale from {item.wholesale_min} {item.unit}</span><strong>{naira(item.wholesale_price)}</strong></p> : null}
          {item.code && <p className="line"><span>{t('Code')}</span><strong>{item.code}</strong></p>}
          {item.category && <p className="line"><span>{t('Category')}</span><strong>{item.category}</strong></p>}
        </section>
      ) : null}
      {promo !== null && <p className="notice">{t('On sale at {price} instead of {was}', { price: naira(promo), was: naira(item.sell_price) })}{item.promo_until ? ` ${t('until {date}', { date: shortDate(item.promo_until) })}` : ''}</p>}
      {parentItem && <p className="muted">{t('A size or colour of')} <Link to={`/stock/${parentItem.id}`}>{parentItem.name}</Link></p>}
      {!item.parent_id && (variants?.length || (can('stock.edit') && has('advanced_stock'))) ? (
        <section className="card">
          <div className="section-head"><h2>{t('Sizes and colours')}</h2>{can('stock.edit') && has('advanced_stock') && <Link to={`/stock/new?parent=${id}`} className="btn small"><Icon name="plus" size={16} />{t('Add')}</Link>}</div>
          {variants?.length ? (
            <ul className="list">
              {variants.map((v) => (
                <li key={v.id}><Link to={`/stock/${v.id}`} className="line"><span>{v.variant || v.name}</span><span className="muted">{stock?.get(v.id) ?? 0} {v.unit}</span></Link></li>
              ))}
            </ul>
          ) : <p className="muted">{t('Sell one product in several sizes or colours, each with its own stock.')}</p>}
        </section>
      ) : null}
      {(item.track_expiry || (batches?.length ?? 0) > 0) && (
        <section className="card">
          <div className="section-head"><h2>{t('Batches and expiry')}</h2><Link to="/stock/expiry" className="btn small">{t('Manage')}</Link></div>
          <ul className="list">
            {batches?.map((b) => <li key={b.id} className="line"><span>{b.batch_no || t('Batch')}</span><span className={b.expires_on && b.expires_on < Date.now() ? 'bad' : 'muted'}>{b.qty} · {b.expires_on ? shortDate(b.expires_on) : ''}</span></li>)}
          </ul>
        </section>
      )}
      {(left <= item.low_stock_at && supplier?.phone) ? (
        <a className="btn block" href={`https://wa.me/${supplier.phone.replace(/\D/g, '').replace(/^0/, '234')}?text=${encodeURIComponent(orderText)}`} target="_blank" rel="noreferrer">
          <Icon name="whatsapp" size={18} />{t('Order more from {name} on WhatsApp', { name: supplier.name })}
        </a>
      ) : null}
      {has('barcode') && can('stock.edit') && <Link to={`/stock/labels?item=${id}`} className="btn block">{t('Print barcode labels')}</Link>}
      {can('stock.edit') && <form className="card form" onSubmit={move}>
        <h2>{t('Change stock')}</h2>
        <Choice value={reason} onChange={(r) => { setReason(r); setError(''); }} options={REASON_CHOICES} />
        {hasPack && reason !== 'adjust' && (
          <Choice value={packs ? 'pack' : 'unit'} onChange={(v) => setPacks(v === 'pack')} options={[['unit', item.unit], ['pack', item.pack_unit!]]} />
        )}
        <Field label={reason === 'adjust' ? `How many ${item.unit} do you have now?` : `How many ${packs && hasPack ? item.pack_unit : item.unit}?`}>
          <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required />
        </Field>
        {reason !== 'restock' && (
          <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={reason === 'other' ? 'What happened?' : 'Optional'} /></Field>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn primary">{t('Save')}</button>
      </form>}
      <section className="card">
        <h2>{t('History')}</h2>
        <ul className="list">
          {moves?.slice(0, allMoves ? undefined : 30).map((m) => (
            <li key={m.id} className="line">
              <span>
                {shortDate(m.created_at)} <small className="muted">{MOVE_LABEL[m.reason]}{m.note ? `: ${m.note}` : ''}{m.created_by && names.get(m.created_by) ? `, ${names.get(m.created_by)}` : ''}</small>
              </span>
              <strong className={m.qty_change < 0 ? 'bad' : 'good'}>{m.qty_change > 0 ? `+${m.qty_change}` : m.qty_change}</strong>
            </li>
          ))}
        </ul>
      </section>
      {(moves?.length ?? 0) > 30 && !allMoves && <button className="link" onClick={() => setAllMoves(true)}>{t('Show all {n} changes', { n: moves!.length })}</button>}
      {can('stock.edit') && <button className="link danger" onClick={archive}>{t('Stop selling this item')}</button>}
    </Page>
  );
}

/** Kobo from a spreadsheet cell, which may have ₦ and commas. */
const cellKobo = (v: string | undefined) => (v ? toKobo(v) : 0);
const cellNumber = (v: string | undefined) => {
  if (!v) return 0;
  const n = Number(v.replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Brings a product list in from a spreadsheet file, or saves the stock list as one. */
export function StockImport() {
  const items = useItems();
  const stock = useStock();
  const [message, setMessage] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!has('import_export')) return <LockedImport />;

  function exportList() {
    const rows: (string | number)[][] = [[...PRODUCT_COLUMNS]];
    for (const i of items ?? []) {
      rows.push([
        i.name, i.code ?? '', i.category ?? '', i.unit, fromKobo(i.cost_price), fromKobo(i.sell_price),
        i.wholesale_price ? fromKobo(i.wholesale_price) : '', i.wholesale_min || '', i.pack_unit ?? '', i.pack_size || '', i.low_stock_at, stock?.get(i.id) ?? 0,
      ]);
    }
    const blob = new Blob(['\uFEFF' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kirgasolve-stock-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setMessage('');
    const { rows, error } = readProducts(await file.text());
    if (error) {
      setBusy(false);
      setProblems([]);
      return setMessage(error);
    }
    const all = (await db.items.toArray()).filter((i) => !i.deleted && !i.archived);
    const byCode = new Map(all.filter((i) => i.code).map((i) => [i.code!, i]));
    const byName = new Map(all.map((i) => [i.name.trim().toLowerCase(), i]));
    const bad: string[] = [];
    const changed: Item[] = [];
    const opening: { item_id: string; qty_change: number; reason: 'restock'; sale_id: null; note: string }[] = [];
    let added = 0;
    let updated = 0;
    for (const r of rows) {
      const v = r.values;
      const found = (v.code && byCode.get(v.code)) || byName.get(r.name.toLowerCase());
      const cost = cellKobo(v.cost_price);
      const price = cellKobo(v.sell_price);
      const whole = cellKobo(v.wholesale_price);
      const nums = [cellNumber(v.wholesale_min), cellNumber(v.pack_size), cellNumber(v.warn_at), cellNumber(v.in_stock)];
      if (cost === null || price === null || whole === null || nums.includes(null)) {
        bad.push(`Row ${r.line} (${r.name}): check the numbers.`);
        continue;
      }
      if (!found && !v.sell_price) {
        bad.push(`Row ${r.line} (${r.name}): a new item needs a selling price.`);
        continue;
      }
      const [wMin, pSize, warn, inStock] = nums as number[];
      const base = found ?? ({ id: newId(), name: r.name, unit: 'pcs', cost_price: 0, sell_price: 0, low_stock_at: 5, archived: false } as Item);
      const item: Item = {
        ...base,
        name: r.name,
        unit: v.unit || base.unit,
        cost_price: v.cost_price ? cost : base.cost_price,
        sell_price: v.sell_price ? price : base.sell_price,
        code: v.code ?? base.code ?? '',
        category: v.category ?? base.category ?? '',
        pack_unit: v.pack_unit ?? base.pack_unit ?? '',
        pack_size: v.pack_size ? pSize : base.pack_size ?? 0,
        wholesale_price: v.wholesale_price ? whole : base.wholesale_price ?? 0,
        wholesale_min: v.wholesale_min ? wMin : base.wholesale_min ?? 0,
        low_stock_at: v.warn_at ? warn : base.low_stock_at,
      };
      changed.push(item);
      if (item.code) byCode.set(item.code, item);
      byName.set(item.name.toLowerCase(), item);
      if (found) updated++;
      else {
        added++;
        // Stock is only set for new items; existing stock is changed with a count fix, so its history stays true.
        if (inStock > 0) opening.push({ item_id: item.id, qty_change: inStock, reason: 'restock', sale_id: null, note: 'Opening stock' });
      }
    }
    // Save in small batches so a long list does not hold up the phone.
    for (let i = 0; i < changed.length; i += 100) await save({ items: changed.slice(i, i + 100) });
    if (opening.length) await save({ stock_moves: opening });
    setBusy(false);
    setProblems(bad);
    setMessage(`${added} new item${added === 1 ? '' : 's'} added and ${updated} updated.${bad.length ? ` ${bad.length} row${bad.length === 1 ? '' : 's'} skipped.` : ''}`);
  }

  return (
    <Page title="Product list" back>
      <section className="card">
        <h2>{t('Save your stock list')}</h2>
        <p className="muted">{t('A spreadsheet file (CSV) of every item, with prices and stock. It opens in Excel and Google Sheets.')}</p>
        <button className="btn primary" onClick={exportList}>{t('Save as spreadsheet')}</button>
      </section>
      <section className="card form">
        <h2>{t('Bring in a product list')}</h2>
        <p className="muted">
          Use a CSV file with a header row. Kirgasolve reads these columns: {PRODUCT_COLUMNS.join(', ')}. Only "name" is needed; a new item also needs a selling price.
          Items with the same code or name are updated, and stock is set only for new items.
        </p>
        <label className="btn block">
          {busy ? 'Reading…' : 'Pick a file'}
          <input type="file" accept=".csv,text/csv" hidden onChange={importFile} disabled={busy} />
        </label>
        {message && <p>{message}</p>}
        {problems.length > 0 && <ul className="muted">{problems.slice(0, 20).map((p) => <li key={p}>{p}</li>)}</ul>}
      </section>
    </Page>
  );
}

function LockedImport() {
  return (
    <Page title="Product list" back>
      <section className="card center">
        <h2>{t('This is part of BizSuper')}</h2>
        <p>{t('Bring in your product list from a spreadsheet, and save your stock list as one.')}</p>
        <Link to="/plan" className="btn primary block">{t('See the plans')}</Link>
      </section>
    </Page>
  );
}
