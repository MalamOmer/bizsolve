import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Choice, Empty, Field, Icon, Page, ScanButton, Stat } from '../components';
import { db, newId, save, type CountLine, type Item, type TransferLine } from '../lib/db';
import { dateTime, fromDateInput, shortDate, toDateInput } from '../lib/dates';
import { naira } from '../lib/money';
import { can, has, loadSession } from '../lib/session';
import { useItems, useStock } from '../lib/queries';
import { deviceBranch } from '../lib/device';
import { Barcode } from '../parts';
import { t } from '../lib/i18n';

const live = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);
const DAY = 24 * 60 * 60 * 1000;

/** Count the shelf with the phone, then fix every difference in one go. */
export function StockCount() {
  const items = useItems();
  const stock = useStock();
  const past = useLiveQuery(async () => live(await db.stock_counts.orderBy('counted_on').reverse().limit(10).toArray()));
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState('');
  const q = search.trim().toLowerCase();
  const shown = (items ?? []).filter((i) => !q || i.name.toLowerCase().includes(q) || (i.code ?? '') === search.trim());
  const counted = Object.entries(counts).filter(([, v]) => v.trim() !== '' && Number.isFinite(Number(v)));
  const diffs = counted.map(([id, v]) => ({ id, expected: stock?.get(id) ?? 0, counted: Number(v) })).filter((d) => d.counted !== d.expected);
  const byId = new Map((items ?? []).map((i) => [i.id, i]));
  const lost = diffs.reduce((a, d) => a + (d.counted - d.expected) * (byId.get(d.id)?.cost_price ?? 0), 0);

  function onCode(code: string) {
    const item = (items ?? []).find((i) => i.code === code.trim());
    if (item) {
      setCounts((c) => ({ ...c, [item.id]: String(Number(c[item.id] || 0) + 1) }));
      setSearch(item.name);
    } else setSearch(code);
  }

  async function finish() {
    if (!counted.length) return;
    const id = newId();
    const branch = await deviceBranch();
    const lines: CountLine[] = counted.map(([itemId, v]) => ({ item_id: itemId, expected: stock?.get(itemId) ?? 0, counted: Number(v) }));
    await save({
      stock_counts: [{ id, branch_id: branch, counted_on: Date.now(), lines, note: note.trim() }],
      stock_moves: diffs.map((d) => ({ item_id: d.id, qty_change: d.counted - d.expected, reason: 'count' as const, sale_id: null, count_id: id, branch_id: branch, note: note.trim() || 'Stock count' })),
    });
    setCounts({});
    setNote('');
    setDone(t('Saved. {n} items were fixed to what you counted.', { n: diffs.length }));
  }

  return (
    <Page title="Count stock" back wide>
      <p className="muted">{t('Type what is on the shelf for each item, or scan each item once. Items you leave empty stay as they are.')}</p>
      <div className="row search-row">
        <input className="search" placeholder={t('Search or scan')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <ScanButton onCode={onCode} />
      </div>
      <ul className="list card tight">
        {shown.map((i) => {
          const expected = stock?.get(i.id) ?? 0;
          const v = counts[i.id] ?? '';
          const off = v.trim() !== '' && Number(v) !== expected;
          return (
            <li key={i.id} className="line">
              <span className="stack grow">
                <span>{i.name}</span>
                <small className="muted">{t('Records say {n} {unit}', { n: expected, unit: i.unit })}</small>
              </span>
              <input className={`price-edit ${off ? 'warn' : ''}`} inputMode="decimal" placeholder={String(expected)} value={v} aria-label={t('Counted for {name}', { name: i.name })}
                onChange={(e) => setCounts({ ...counts, [i.id]: e.target.value })} />
            </li>
          );
        })}
      </ul>
      <section className="card">
        <div className="stats">
          <Stat label="Counted" value={String(counted.length)} />
          <Stat label="Different" value={String(diffs.length)} tone={diffs.length ? 'warn' : undefined} />
          {can('cost') && <Stat label="Value of the difference" value={naira(lost)} tone={lost < 0 ? 'bad' : undefined} />}
        </div>
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('For example: end of month count')} /></Field>
        {done && <p className="good">{done}</p>}
        <button className="btn primary block" disabled={!counted.length} onClick={finish}>{t('Save the count')}</button>
      </section>
      {past && past.length > 0 && (
        <section className="card">
          <h2>{t('Past counts')}</h2>
          <ul className="list">
            {past.map((c) => (
              <li key={c.id} className="line">
                <span>{dateTime(c.counted_on)}{c.note ? <small className="muted"> {c.note}</small> : null}</span>
                <span className="muted">{t('{n} counted, {d} different', { n: c.lines.length, d: c.lines.filter((l) => l.counted !== l.expected).length })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}

/** Barcode labels for items that have none, printed on A4 sticker sheets or a label printer. */
export function Labels() {
  const [params] = useSearchParams();
  const items = useItems();
  const [picked, setPicked] = useState<Record<string, number>>(() => (params.get('item') ? { [params.get('item')!]: 1 } : {}));
  const [msg, setMsg] = useState('');
  const chosen = (items ?? []).filter((i) => (picked[i.id] ?? 0) > 0);

  /** Gives an item without a code a short code of its own, so the label can be scanned at the counter. */
  async function giveCodes() {
    const used = new Set((items ?? []).map((i) => i.code).filter(Boolean));
    const changes: Item[] = [];
    for (const i of chosen) {
      if (i.code) continue;
      let code = '';
      do code = `KS${Math.floor(10000000 + Math.random() * 89999999)}`; while (used.has(code));
      used.add(code);
      changes.push({ ...i, code });
    }
    if (changes.length) await save({ items: changes });
    setMsg(changes.length ? t('{n} items got a new code.', { n: changes.length }) : '');
  }

  const sheet = chosen.flatMap((i) => Array.from({ length: picked[i.id]! }, (_, n) => ({ key: `${i.id}-${n}`, item: i })));
  return (
    <Page title="Barcode labels" back wide>
      <div className="no-print">
        <p className="muted">{t('Choose items and how many labels each. Items with no code get one, so the label scans at the counter.')}</p>
        <ul className="list card tight">
          {(items ?? []).map((i) => (
            <li key={i.id} className="line">
              <span className="stack grow"><span>{i.name}</span><small className="muted">{i.code || t('No code yet')}</small></span>
              <input className="price-edit" inputMode="numeric" placeholder="0" value={picked[i.id] || ''} aria-label={t('Labels for {name}', { name: i.name })}
                onChange={(e) => setPicked({ ...picked, [i.id]: Math.min(200, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
            </li>
          ))}
        </ul>
        {msg && <p className="good">{msg}</p>}
        <div className="grid2">
          <button className="btn" disabled={!chosen.some((i) => !i.code)} onClick={giveCodes}>{t('Give codes to items without one')}</button>
          <button className="btn primary" disabled={!sheet.length || chosen.some((i) => !i.code)} onClick={() => window.print()}><Icon name="print" size={18} />{t('Print labels')}</button>
        </div>
      </div>
      <div className="label-sheet">
        {sheet.map(({ key, item }) => item.code && (
          <div key={key} className="label">
            <strong>{item.name}</strong>
            <Barcode value={item.code} height={40} />
            <span>{item.code}</span>
            <strong>{naira(item.sell_price)}</strong>
          </div>
        ))}
      </div>
    </Page>
  );
}

/** Batches with expiry dates. Near-expiry stock shows first, so it is sold or returned in time. */
export function Expiry() {
  const items = useItems();
  const batches = useLiveQuery(async () => live(await db.batches.orderBy('expires_on').toArray()).filter((b) => !b.cleared));
  const [form, setForm] = useState({ item_id: '', batch_no: '', qty: '', expires: '' });
  const [error, setError] = useState('');
  const byId = new Map((items ?? []).map((i) => [i.id, i]));
  const now = Date.now();
  const tracked = (items ?? []).filter((i) => i.track_expiry);
  const choices = tracked.length ? tracked : items ?? [];

  async function add() {
    setError('');
    const expires = fromDateInput(form.expires);
    if (!form.item_id) return setError(t('Choose the item.'));
    if (!expires) return setError(t('Enter the expiry date.'));
    const qty = Number(form.qty);
    if (!Number.isFinite(qty) || qty <= 0) return setError(t('Enter how many are in this batch.'));
    await save({ batches: [{ item_id: form.item_id, batch_no: form.batch_no.trim(), qty, expires_on: expires, cleared: false, note: '' }] });
    setForm({ item_id: form.item_id, batch_no: '', qty: '', expires: '' });
  }

  const groups: [string, typeof batches][] = [
    ['Expired', batches?.filter((b) => b.expires_on && b.expires_on < now)],
    ['Expires within 30 days', batches?.filter((b) => b.expires_on && b.expires_on >= now && b.expires_on < now + 30 * DAY)],
    ['Later', batches?.filter((b) => !b.expires_on || b.expires_on >= now + 30 * DAY)],
  ];
  return (
    <Page title="Expiry dates" back layout="narrow">
      {can('stock.edit') && (
        <section className="card form">
          <h2>{t('Add a batch')}</h2>
          <Field label="Item">
            <select value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })}>
              <option value="">{t('Choose')}</option>
              {choices.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </Field>
          <div className="grid2">
            <Field label="How many"><input inputMode="decimal" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} /></Field>
            <Field label="Expires on"><input type="date" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} /></Field>
          </div>
          <Field label="Batch number (optional)"><input value={form.batch_no} onChange={(e) => setForm({ ...form, batch_no: e.target.value })} /></Field>
          {error && <p className="error">{error}</p>}
          <button className="btn primary block" onClick={add}>{t('Add batch')}</button>
        </section>
      )}
      {batches?.length === 0 && <Empty icon="calendar">{t('Add batches with their expiry dates. Kirgasolve warns you 30 days before they expire.')}</Empty>}
      {groups.map(([label, list]) => list && list.length > 0 && (
        <section key={label} className="card">
          <h2>{t(label)}</h2>
          <ul className="list">
            {list.map((b) => (
              <li key={b.id} className="line">
                <span className="stack grow">
                  <span>{byId.get(b.item_id)?.name ?? t('Item')}{b.batch_no ? ` · ${b.batch_no}` : ''}</span>
                  <small className={b.expires_on! < now ? 'bad' : 'muted'}>{t('{n} {unit}, expires {date}', { n: b.qty, unit: byId.get(b.item_id)?.unit ?? '', date: shortDate(b.expires_on!) })}</small>
                </span>
                {can('stock.edit') && <button className="btn small" onClick={() => save({ batches: [{ ...b, cleared: true }] })}>{t('Sold or removed')}</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}

/** Moves stock from one branch to another. What is sent comes off one branch and arrives at the other. */
export function Transfers() {
  const navigate = useNavigate();
  const items = useItems();
  const branches = useLiveQuery(async () => live(await db.branches.toArray()).filter((b) => !b.archived));
  const past = useLiveQuery(async () => live(await db.stock_transfers.orderBy('sent_on').reverse().limit(20).toArray()));
  const [from, setFrom] = useState<string>('');
  const [to, setTo] = useState<string>('');
  const [lines, setLines] = useState<TransferLine[]>([]);
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const name = (id: string | null) => (id ? branches?.find((b) => b.id === id)?.name ?? t('Branch') : t('Main shop'));

  async function send() {
    setError('');
    if (from === to) return setError(t('Choose two different places.'));
    const ok = lines.filter((l) => l.qty > 0);
    if (!ok.length) return setError(t('Add what you are sending.'));
    const id = newId();
    const fromId = from || null;
    const toId = to || null;
    await save({
      stock_transfers: [{ id, from_branch: fromId, to_branch: toId, lines: ok, sent_on: Date.now(), note: note.trim() }],
      stock_moves: ok.flatMap((l) => [
        { item_id: l.item_id, qty_change: -l.qty, reason: 'transfer' as const, sale_id: null, transfer_id: id, branch_id: fromId, note: `To ${name(toId)}` },
        { item_id: l.item_id, qty_change: l.qty, reason: 'transfer' as const, sale_id: null, transfer_id: id, branch_id: toId, note: `From ${name(fromId)}` },
      ]),
    });
    setLines([]);
    setNote('');
  }

  if (!has('branches')) return <Page title="Branch transfers" back><p className="muted">{t('Branches come with BizPremium.')} <Link to="/plan">{t('See the plans')}</Link></p></Page>;
  return (
    <Page title="Branch transfers" back layout="narrow">
      {branches?.length === 0 ? (
        <Empty icon="truck">{t('Add a branch first.')} <button className="link" onClick={() => navigate('/branches')}>{t('Branches')}</button></Empty>
      ) : (
        <section className="card form">
          <div className="grid2">
            <Field label="From">
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                <option value="">{t('Main shop')}</option>
                {branches?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
            <Field label="To">
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">{t('Main shop')}</option>
                {branches?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="row">
            <select className="grow" value={pick} onChange={(e) => setPick(e.target.value)} aria-label={t('Item')}>
              <option value="">{t('Choose an item')}</option>
              {items?.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            <button className="btn" disabled={!pick} onClick={() => { const i = items!.find((x) => x.id === pick)!; setLines([...lines.filter((l) => l.item_id !== pick), { item_id: i.id, name: i.name, qty: 1 }]); setPick(''); }}>{t('Add')}</button>
          </div>
          <ul className="list">
            {lines.map((l) => (
              <li key={l.item_id} className="line">
                <span>{l.name}</span>
                <input className="price-edit" inputMode="decimal" value={l.qty || ''} onChange={(e) => setLines(lines.map((x) => (x.item_id === l.item_id ? { ...x, qty: Number(e.target.value) || 0 } : x)))} aria-label={t('How many')} />
              </li>
            ))}
          </ul>
          <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('For example: sent with the driver')} /></Field>
          {error && <p className="error">{error}</p>}
          <button className="btn primary block" onClick={send}>{t('Send the stock')}</button>
        </section>
      )}
      {past && past.length > 0 && (
        <section className="card">
          <h2>{t('Recent transfers')}</h2>
          <ul className="list">
            {past.map((tr) => (
              <li key={tr.id} className="line">
                <span className="stack"><span>{name(tr.from_branch)} → {name(tr.to_branch)}</span><small className="muted">{dateTime(tr.sent_on)} · {tr.lines.map((l) => `${l.qty} ${l.name}`).join(', ')}</small></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}

/** Stock per branch, worked out from stock moves that carry a branch. Moves with no branch belong to the main shop. */
export function useBranchStock(): Map<string, Map<string, number>> | undefined {
  return useLiveQuery(async () => {
    const cancelled = new Set((await db.sales.toArray()).filter((s) => s.cancelled_at).map((s) => s.id));
    const out = new Map<string, Map<string, number>>();
    for (const m of live(await db.stock_moves.toArray())) {
      if (m.sale_id && cancelled.has(m.sale_id)) continue;
      const b = m.branch_id ?? '';
      const per = out.get(b) ?? new Map<string, number>();
      per.set(m.item_id, (per.get(m.item_id) ?? 0) + m.qty_change);
      out.set(b, per);
    }
    return out;
  });
}

/** Everything that changed an item's stock, with who did it. */
export function useMoveNames(): Map<string, string> {
  const staff = useLiveQuery(() => db.staff_members.toArray());
  return useMemo(() => {
    const m = new Map<string, string>();
    for (const s of staff ?? []) if (s.user_id && !s.deleted) m.set(s.user_id, s.name);
    const me = loadSession()?.user;
    if (me) m.set(me.id, me.name || t('You'));
    return m;
  }, [staff]);
}

export { toDateInput };
