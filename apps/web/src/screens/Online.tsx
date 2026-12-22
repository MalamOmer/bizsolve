import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import qrcode from 'qrcode-generator';
import { AccountPicker, Choice, Empty, Field, Page } from '../components';
import { db, newId, save, type DiscountCode, type OnlineOrder, type SaleMethod } from '../lib/db';
import { dateTime, fromDateInput, shortDate, toDateInput } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { deviceBranch, openShift } from '../lib/device';
import { can, has, loadSession } from '../lib/session';
import { shopLink } from './Shop';
import { nextReceiptNo } from './Sell';
import { t } from '../lib/i18n';

const wa = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '234');

/* ---------- Orders from the shop page ---------- */

const STATUS: Record<OnlineOrder['status'], string> = { new: 'New', accepted: 'Accepted', done: 'Done', cancelled: 'Cancelled' };

export function OnlineOrders() {
  const [tab, setTab] = useState<'open' | 'all'>('open');
  const orders = useLiveQuery(async () => (await db.online_orders.toArray()).filter((o) => !o.deleted).sort((a, b) => b.created_at - a.created_at));
  const [openId, setOpenId] = useState<string | null>(null);
  if (!orders) return null;
  const shown = orders.filter((o) => tab === 'all' || o.status === 'new' || o.status === 'accepted');
  const business = loadSession()!.business;

  return (
    <Page title="Online orders" back>
      <Choice value={tab} onChange={setTab} options={[['open', 'To handle'], ['all', 'All']]} />
      {!business.shop_on && <p className="notice">{t('Your shop link is off, so no new orders can come in.')} <Link to="/stock">{t('Turn it on')}</Link></p>}
      {shown.length === 0 && <Empty icon="sell">{t('Orders customers send from your shop link show here. You accept each one, then record the sale when they pay.')}</Empty>}
      {shown.map((o) => (
        <section key={o.id} className="card">
          <button type="button" className="list-row link-like wide" onClick={() => setOpenId(openId === o.id ? null : o.id)}>
            <span className="grow">{o.number} · {o.name}<small>{dateTime(o.created_at)} · {t('{n} items', { n: o.lines.reduce((s, l) => s + l.qty, 0) })}</small></span>
            <strong>{naira(o.total)}</strong>
            <span className={`badge ${o.status === 'new' ? 'warn' : ''}`}>{t(STATUS[o.status])}</span>
          </button>
          {openId === o.id && <OrderDetail order={o} />}
        </section>
      ))}
    </Page>
  );
}

function OrderDetail({ order }: { order: OnlineOrder }) {
  const navigate = useNavigate();
  const [method, setMethod] = useState<SaleMethod>('transfer');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const business = loadSession()!.business;
  const editable = can('online');
  const reply = (text: string) => `https://wa.me/${wa(order.phone)}?text=${encodeURIComponent(text)}`;

  async function status(next: OnlineOrder['status']) {
    await save({ online_orders: [{ ...order, status: next }] });
  }

  async function recordSale(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const items = await db.items.bulkGet(order.lines.map((l) => l.item_id ?? ''));
    const known = (await db.customers.toArray()).find((c) => !c.deleted && c.phone.replace(/\D/g, '').endsWith(order.phone.replace(/\D/g, '').slice(-10)));
    const customerId = known?.id ?? newId();
    const saleId = newId();
    const branch = await deviceBranch();
    const shift = await openShift();
    const paid = method === 'credit' ? 0 : order.total;
    await save({
      customers: known ? [] : [{ id: customerId, name: order.name, phone: order.phone, note: '', address: order.address }],
      sales: [{
        id: saleId, receipt_no: await nextReceiptNo(), customer_id: customerId, total: order.total, paid, payment_method: method,
        account_id: method === 'credit' ? null : accountId, note: t('Online order {n}', { n: order.number }), discount: order.discount, channel: 'whatsapp',
        parts: null, cancelled_at: null, branch_id: branch, shift_id: shift?.id ?? null,
      }],
      sale_items: order.lines.map((l, i) => ({ sale_id: saleId, item_id: l.item_id, name: l.name, qty: l.qty, unit_price: l.unit_price, unit_cost: items[i]?.cost_price ?? 0 })),
      stock_moves: order.lines.filter((l) => l.item_id).map((l) => ({ item_id: l.item_id!, qty_change: -l.qty, reason: 'sale' as const, sale_id: saleId, note: '', branch_id: branch })),
      online_orders: [{ ...order, status: 'done', sale_id: saleId }],
    });
    navigate(`/receipt/${saleId}`);
  }

  return (
    <div className="order-detail">
      <ul className="list">
        {order.lines.map((l, i) => <li key={i} className="line"><span>{l.qty} × {l.name}</span><span>{naira(Math.round(l.qty * l.unit_price))}</span></li>)}
        {order.discount > 0 && <li className="line"><span>{t('Discount code {code}', { code: order.code })}</span><span>−{naira(order.discount)}</span></li>}
        <li className="line"><strong>{t('Total')}</strong><strong>{naira(order.total)}</strong></li>
      </ul>
      <p className="muted">{[order.phone, order.address, order.note].filter(Boolean).join(' · ')}</p>
      <div className="row">
        <a className="btn small" href={`tel:${order.phone}`}>{t('Call')}</a>
        <a className="btn small" href={reply(`Hello ${order.name}, this is ${business.name} about your order ${order.number}.`)} target="_blank" rel="noreferrer">WhatsApp</a>
      </div>
      {editable && order.status === 'new' && (
        <div className="row">
          <button className="btn" onClick={() => void status('cancelled')}>{t('Cannot do it')}</button>
          <button className="btn primary" onClick={() => void status('accepted')}>{t('Accept the order')}</button>
        </div>
      )}
      {editable && order.status === 'accepted' && (
        <form className="form" onSubmit={recordSale}>
          <p className="muted">{t('When the customer pays or takes the goods, record the sale. Stock comes off then.')}</p>
          <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={[['transfer', 'Transfer'], ['cash', 'Cash'], ['pos', 'POS'], ['credit', 'On credit']]} />
          {method !== 'credit' && <AccountPicker method={method} value={accountId} onChange={setAccountId} />}
          <div className="row">
            <button type="button" className="btn" onClick={() => void status('cancelled')}>{t('Cancel order')}</button>
            <button className="btn primary" disabled={busy}>{t('Record the sale')}</button>
          </div>
        </form>
      )}
      {order.sale_id && <Link className="btn small" to={`/receipt/${order.sale_id}`}>{t('See the receipt')}</Link>}
    </div>
  );
}

/* ---------- Discount codes ---------- */

export function DiscountCodes() {
  const codes = useLiveQuery(async () => (await db.discount_codes.toArray()).filter((c) => !c.deleted).sort((a, b) => Number(b.active) - Number(a.active) || a.code.localeCompare(b.code)));
  const uses = useLiveQuery(async () => {
    const m = new Map<string, number>();
    for (const s of await db.sales.toArray()) if (s.code_id && !s.deleted && !s.cancelled_at) m.set(s.code_id, (m.get(s.code_id) ?? 0) + 1);
    return m;
  });
  const [open, setOpen] = useState<DiscountCode | 'new' | null>(null);
  if (!codes || !uses) return null;
  return (
    <Page title="Discount codes" back action={can('discount') ? <button className="btn small primary" onClick={() => setOpen('new')}>{t('+ Code')}</button> : undefined}>
      {open && <CodeForm code={open === 'new' ? undefined : open} onDone={() => setOpen(null)} />}
      {codes.length === 0 && !open && <Empty icon="star">{t('Make a code like SALLAH10 for a promotion. Customers give it at the counter or type it on your shop page.')}</Empty>}
      {codes.length > 0 && (
        <section className="card">
          {codes.map((c) => {
            const ended = c.ends_on !== null && c.ends_on < Date.now();
            return (
              <div key={c.id} className="list-row">
                <span className="grow"><strong>{c.code}</strong><small>{c.kind === 'percent' ? t('{n}% off', { n: c.value }) : t('{amount} off', { amount: naira(c.value) })}{c.min_total ? ` · ${t('orders over {amount}', { amount: naira(c.min_total) })}` : ''}{c.ends_on ? ` · ${t('until {date}', { date: shortDate(c.ends_on) })}` : ''} · {t('used {n} times', { n: uses.get(c.id) ?? 0 })}</small></span>
                {(!c.active || ended) && <span className="badge">{ended ? t('Ended') : t('Off')}</span>}
                {can('discount') && <button className="btn small" onClick={() => setOpen(c)}>{t('Change')}</button>}
              </div>
            );
          })}
        </section>
      )}
    </Page>
  );
}

function CodeForm({ code, onDone }: { code?: DiscountCode; onDone: () => void }) {
  const [f, setF] = useState({
    code: code?.code ?? '', kind: code?.kind ?? ('percent' as DiscountCode['kind']), value: code ? (code.kind === 'percent' ? String(code.value) : fromKobo(code.value)) : '',
    min: code?.min_total ? fromKobo(code.min_total) : '', ends: code?.ends_on ? toDateInput(code.ends_on) : '', active: code?.active ?? true, online: code?.online ?? has('online_shop'),
  });
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = f.code.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9-]{3,20}$/.test(name)) return setError(t('Use 3 to 20 letters or numbers, like SALLAH10.'));
    const taken = (await db.discount_codes.toArray()).some((c) => !c.deleted && c.id !== code?.id && c.code.toUpperCase() === name);
    if (taken) return setError(t('You already have that code.'));
    const value = f.kind === 'percent' ? Number(f.value) : toKobo(f.value);
    if (value === null || !(value > 0) || (f.kind === 'percent' && value > 90)) return setError(t('Check the discount. A percentage can be up to 90.'));
    const min = toKobo(f.min || '0');
    if (min === null) return setError(t('Check the smallest order.'));
    await save({ discount_codes: [{ ...(code ?? {}), id: code?.id ?? newId(), code: name, kind: f.kind, value, min_total: min, ends_on: f.ends ? fromDateInput(f.ends) : null, active: f.active, online: f.online }] });
    onDone();
  }
  return (
    <form className="card form" onSubmit={submit}>
      <Field label="Code"><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="SALLAH10" autoCapitalize="characters" /></Field>
      <Choice value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={[['percent', 'Percent off'], ['amount', 'Naira off']]} />
      <div className="grid2">
        <Field label={f.kind === 'percent' ? 'Percent' : 'Amount (₦)'}><input inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
        <Field label="Smallest order (₦)"><input inputMode="decimal" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
      </div>
      <Field label="Ends on"><input type="date" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} /></Field>
      <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('The code works')}</label>
      {has('online_shop') && <label className="check"><input type="checkbox" checked={f.online} onChange={(e) => setF({ ...f, online: e.target.checked })} /> {t('Customers can use it on the shop page too')}</label>}
      {error && <p className="error">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>{t('Back')}</button><button className="btn primary">{t('Save')}</button></div>
    </form>
  );
}

/* ---------- Business card, flyer and QR code ---------- */

/** Draws a QR code for text on a canvas context, filling size × size at x, y. */
export function drawQr(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / (n + 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#111813';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(x + (c + 1) * cell, y + (r + 1) * cell, Math.ceil(cell), Math.ceil(cell));
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

type Design = 'card' | 'flyer';

export function Marketing() {
  const business = loadSession()!.business;
  const [design, setDesign] = useState<Design>('flyer');
  const [headline, setHeadline] = useState(t('Now taking orders on WhatsApp'));
  const [offer, setOffer] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const link = business.shop_on && business.shop_slug ? shopLink(business.shop_slug) : `https://wa.me/${wa(business.phone)}`;

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const [w, h] = design === 'card' ? [1050, 600] : [1080, 1350];
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const green = '#1f6b46';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = green;
    ctx.fillRect(0, 0, w, design === 'card' ? 14 : 22);
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#111813';
    const font = (size: number, weight = 600) => `${weight} ${size}px Inter, system-ui, sans-serif`;
    if (design === 'card') {
      ctx.font = font(52, 700);
      wrapText(ctx, business.name, 560).slice(0, 2).forEach((l, i) => ctx.fillText(l, 60, 70 + i * 62));
      ctx.font = font(30, 400);
      ctx.fillStyle = '#55665d';
      ctx.fillText(business.business_type || '', 60, 210);
      ctx.fillStyle = '#111813';
      ctx.font = font(32, 500);
      const rows = [business.phone, business.address, business.email].filter(Boolean) as string[];
      rows.forEach((r, i) => wrapText(ctx, r, 560).slice(0, 1).forEach((l) => ctx.fillText(l, 60, 330 + i * 52)));
      drawQr(ctx, link, 690, 150, 300);
      ctx.font = font(22, 400);
      ctx.fillStyle = '#55665d';
      ctx.fillText(t('Scan to order'), 760, 470);
    } else {
      ctx.font = font(44, 600);
      ctx.fillStyle = green;
      wrapText(ctx, business.name, w - 160).slice(0, 2).forEach((l, i) => ctx.fillText(l, 80, 90 + i * 54));
      ctx.fillStyle = '#111813';
      ctx.font = font(88, 700);
      const lines = wrapText(ctx, headline || ' ', w - 160).slice(0, 3);
      lines.forEach((l, i) => ctx.fillText(l, 80, 240 + i * 100));
      let y = 260 + lines.length * 100;
      if (offer.trim()) {
        ctx.font = font(48, 500);
        ctx.fillStyle = green;
        wrapText(ctx, offer, w - 160).slice(0, 2).forEach((l, i) => ctx.fillText(l, 80, y + i * 60));
        y += 140;
      }
      drawQr(ctx, link, 80, Math.max(y, 760), 420);
      ctx.fillStyle = '#111813';
      ctx.font = font(40, 600);
      const ty = Math.max(y, 760);
      ctx.fillText(t('Scan to order'), 540, ty + 60);
      ctx.font = font(36, 400);
      ctx.fillStyle = '#55665d';
      [business.phone, business.address].filter(Boolean).forEach((r, i) => wrapText(ctx, r!, w - 620).slice(0, 2).forEach((l, j) => ctx.fillText(l, 540, ty + 140 + i * 100 + j * 44)));
    }
  }, [design, headline, offer, business, link]);

  function download() {
    const a = document.createElement('a');
    a.href = canvas.current!.toDataURL('image/png');
    a.download = `${design === 'card' ? 'business-card' : 'flyer'}.png`;
    a.click();
  }

  return (
    <Page title="Card, flyer and QR code" back>
      <Choice value={design} onChange={setDesign} options={[['flyer', 'Flyer or status'], ['card', 'Business card']]} />
      {design === 'flyer' && (
        <div className="card form">
          <Field label="Headline"><input value={headline} maxLength={60} onChange={(e) => setHeadline(e.target.value)} /></Field>
          <Field label="Offer" hint={t('Optional, like 10% off with code SALLAH10.')}><input value={offer} maxLength={60} onChange={(e) => setOffer(e.target.value)} /></Field>
        </div>
      )}
      <canvas ref={canvas} className="design-preview" />
      <p className="muted">{business.shop_on ? t('The QR code opens your shop page.') : t('The QR code opens a WhatsApp chat with your business number. Turn on your shop link to point it at your prices instead.')}</p>
      <button className="btn primary" onClick={download}>{t('Download picture')}</button>
    </Page>
  );
}
