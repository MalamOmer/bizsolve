import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components';
import { api, ApiError } from '../lib/api';
import { naira } from '../lib/money';
import { loadSession, saveSession, type Business } from '../lib/session';
import { orderText, waNumber } from '../lib/shop';
import { t } from '../lib/i18n';

interface ShopItem { id: string; name: string; unit: string; price: number; was?: number | null; category: string; photo: string; available: boolean }
interface ShopData { shop: { name: string; business_type: string; phone: string; address: string; logo: string; ordering?: boolean }; items: ShopItem[] }

export function shopLink(slug: string): string {
  return `${window.location.origin}/shop/${slug}`;
}

/** The public catalogue page customers open from a WhatsApp link. No login. */
export function ShopPage({ slug }: { slug: string }) {
  const [data, setData] = useState<ShopData | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [checkout, setCheckout] = useState(false);
  const [placed, setPlaced] = useState<{ number: string; total: number } | null>(null);

  useEffect(() => {
    api<ShopData>(`/shop/${encodeURIComponent(slug)}`)
      .then((d) => { setData(d); document.title = `${d.shop.name} | Kirgasolve`; })
      .catch((e) => setError(e instanceof ApiError && e.status !== 0 ? 'This shop link is not open. Ask the shop for a new link.' : (e as Error).message));
  }, [slug]);

  const categories = useMemo(() => [...new Set((data?.items ?? []).map((i) => i.category).filter(Boolean))], [data]);
  const shown = (data?.items ?? []).filter((i) => (!category || i.category === category) && i.name.toLowerCase().includes(search.trim().toLowerCase()));
  const lines = (data?.items ?? []).filter((i) => basket[i.id]).map((i) => ({ name: i.name, qty: basket[i.id]!, price: i.price }));
  const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const change = (id: string, d: number) => setBasket((b) => { const n = Math.max(0, (b[id] ?? 0) + d); const next = { ...b }; if (n) next[id] = n; else delete next[id]; return next; });

  if (error) return <div className="shop"><div className="empty"><span className="empty-icon"><Icon name="sell" size={40} /></span><p>{error}</p></div></div>;
  if (!data) return <div className="shop"><p className="muted center">{t('Loading…')}</p></div>;

  const { shop } = data;
  const order = `https://wa.me/${waNumber(shop.phone)}?text=${encodeURIComponent(orderText(shop.name, lines))}`;
  const initials = shop.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

  return (
    <div className="shop">
      <header className="shop-head">
        {shop.logo ? <img src={shop.logo} alt="" className="shop-logo" /> : <span className="shop-mark big">{initials}</span>}
        <div className="stack grow">
          <h1>{shop.name}</h1>
          <small className="muted">{[shop.address, `${data.items.length} products`].filter(Boolean).join(', ')}</small>
        </div>
      </header>
      <input className="search" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search products" />
      {categories.length > 1 && (
        <div className="chips">
          <button type="button" className={!category ? 'chip on' : 'chip'} onClick={() => setCategory('')}>{t('All')}</button>
          {categories.map((c) => <button type="button" key={c} className={category === c ? 'chip on' : 'chip'} onClick={() => setCategory(category === c ? '' : c)}>{c}</button>)}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="empty">{t('No products match. Try another word.')}</p>
      ) : (
        <ul className="list card tight">
          {shown.map((i) => (
            <li key={i.id} className="line shop-item">
              {i.photo ? <img src={i.photo} alt="" className="thumb-md" /> : <span className="thumb-md"><Icon name="box" size={22} /></span>}
              <span className="stack grow">
                <span>{i.name}</span>
                <span><strong>{naira(i.price)}</strong>{i.was ? <> <s className="muted">{naira(i.was)}</s></> : null} <small className="muted">a {i.unit}</small></span>
              </span>
              {!i.available ? (
                <span className="level bad">{t('Sold out')}</span>
              ) : basket[i.id] ? (
                <span className="qty">
                  <button className="icon-btn" onClick={() => change(i.id, -1)} aria-label={`One less ${i.name}`}><Icon name="minus" size={18} /></button>
                  <strong>{basket[i.id]}</strong>
                  <button className="icon-btn" onClick={() => change(i.id, 1)} aria-label={`One more ${i.name}`}><Icon name="plus" size={18} /></button>
                </span>
              ) : (
                <button className="btn small" onClick={() => change(i.id, 1)}>{t('Add')}</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="muted center shop-foot">Prices from {shop.name}. <img src="/favicon.svg" alt="" width={16} height={16} className="made-mark" />Made with Kirgasolve.</p>
      {placed && (
        <div className="card shop-done">
          <h2>{t('Order {n} sent', { n: placed.number })}</h2>
          <p>{t('{shop} will call or message you to confirm. Total {total}.', { shop: shop.name, total: naira(placed.total) })}</p>
        </div>
      )}
      {checkout && count > 0 && !placed && (
        <OrderForm slug={slug} lines={(data?.items ?? []).filter((i) => basket[i.id]).map((i) => ({ id: i.id, qty: basket[i.id]! }))} onPlaced={(o) => { setPlaced(o); setBasket({}); setCheckout(false); }} onBack={() => setCheckout(false)} />
      )}
      {count > 0 && !checkout && (
        <div className="shop-order">
          {shop.ordering && <button className="btn primary big block" onClick={() => setCheckout(true)}>{t('Order {n} items, {total}', { n: count, total: naira(total) })}</button>}
          <a className={`btn ${shop.ordering ? '' : 'primary'} big block`} href={order} target="_blank" rel="noreferrer">
            <Icon name="whatsapp" size={20} />{shop.ordering ? t('Or order on WhatsApp') : `Order ${count} on WhatsApp, ${naira(total)}`}
          </a>
        </div>
      )}
    </div>
  );
}

function OrderForm({ slug, lines, onPlaced, onBack }: { slug: string; lines: { id: string; qty: number }[]; onPlaced: (o: { number: string; total: number }) => void; onBack: () => void }) {
  const [f, setF] = useState({ name: '', phone: '', address: '', note: '', code: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim() || !f.phone.trim()) return setError(t('Enter your name and phone number.'));
    setBusy(true);
    setError('');
    try {
      const { order } = await api<{ order: { number: string; total: number } }>(`/shop/${encodeURIComponent(slug)}/order`, { method: 'POST', body: { ...f, code: f.code.trim() || undefined, lines } });
      onPlaced(order);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }
  return (
    <form className="card form shop-checkout" onSubmit={submit}>
      <h2>{t('Your details')}</h2>
      <label className="field"><span>{t('Name')}</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></label>
      <label className="field"><span>{t('Phone')}</span><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" placeholder="0803 123 4567" /></label>
      <label className="field"><span>{t('Delivery address')}</span><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} autoComplete="street-address" placeholder={t('Leave empty to pick up')} /></label>
      <label className="field"><span>{t('Note')}</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      <label className="field"><span>{t('Discount code')}</span><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></label>
      <p className="muted">{t('The shop confirms the price and how you pay before anything is sent.')}</p>
      {error && <p className="error">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onBack}>{t('Back')}</button><button className="btn primary" disabled={busy}>{t('Send order')}</button></div>
    </form>
  );
}

/** On the products screen: the owner turns the catalogue link on and shares it. */
export function CatalogueCard() {
  const session = loadSession();
  const [business, setBusiness] = useState<Business | undefined>(session?.business);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(business?.shop_slug ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  if (!session || !business) return null;

  async function update(on: boolean, slug?: string) {
    setBusy(true);
    setMsg('');
    try {
      const res = await api<{ business: Business }>('/business/shop', { method: 'PUT', body: slug ? { on, slug } : { on }, token: session!.token });
      const current = loadSession();
      if (current) saveSession({ ...current, business: { ...current.business, ...res.business } });
      setBusiness(res.business);
      setName(res.business.shop_slug ?? '');
      setEditing(false);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  }

  const link = business.shop_slug ? shopLink(business.shop_slug) : '';
  const share = `https://wa.me/?text=${encodeURIComponent(`See what we sell at ${business.name} and order on WhatsApp: ${link}`)}`;

  if (!business.shop_on) {
    return (
      <section className="card catalogue">
        <span className="tint ok"><Icon name="whatsapp" size={20} /></span>
        <div className="stack grow">
          <strong>{t('Share your products on WhatsApp')}</strong>
          <small className="muted">{t('Get a link customers can open to see your prices and order. Your business phone number shows on the page. Buying prices and stock counts stay private.')}</small>
          {msg && <p className="error">{msg}</p>}
          <div className="row"><button className="btn primary small" disabled={busy} onClick={() => update(true)}>{t('Turn on the link')}</button></div>
        </div>
      </section>
    );
  }

  return (
    <section className="card catalogue">
      <span className="tint ok"><Icon name="whatsapp" size={20} /></span>
      <div className="stack grow">
        <strong>{t('Your WhatsApp catalogue is on')}</strong>
        <a href={link} target="_blank" rel="noreferrer" className="shop-url">{link.replace(/^https?:\/\//, '')}</a>
        {editing ? (
          <form className="row" onSubmit={(e) => { e.preventDefault(); update(true, name); }}>
            <input value={name} onChange={(e) => setName(e.target.value.toLowerCase())} aria-label="Link name" placeholder="your-shop-name" />
            <button className="btn small primary" disabled={busy}>{t('Save')}</button>
          </form>
        ) : null}
        {msg && <p className="error">{msg}</p>}
        <div className="row">
          <a className="btn small primary" href={share} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={16} />{t('Share')}</a>
          <button className="btn small" onClick={async () => { await navigator.clipboard?.writeText(link).catch(() => undefined); setCopied(true); }}>{copied ? 'Copied' : 'Copy link'}</button>
          {!editing && <button className="btn small" onClick={() => setEditing(true)}>{t('Change name')}</button>}
          <button className="btn small" disabled={busy} onClick={() => update(false)}>{t('Turn off')}</button>
        </div>
      </div>
    </section>
  );
}
