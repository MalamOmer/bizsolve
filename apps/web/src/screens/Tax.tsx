import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Choice, Empty, Field, Page, Stat } from '../components';
import { db, newId, remove, save, type BizDocument, type DocKind } from '../lib/db';
import { fromDateInput, longDate, shortDate, toDateInput } from '../lib/dates';
import { naira } from '../lib/money';
import { liveSales } from '../lib/ledger';
import { api } from '../lib/api';
import { shrinkImage } from '../lib/images';
import { can, loadSession, saveSession, type Business } from '../lib/session';
import { monthKey, monthName, monthRange } from './Team';
import { t } from '../lib/i18n';

type VatMode = NonNullable<Business['vat_mode']>;
const DAY = 86_400_000;

/** VAT collected on sales and paid on goods bought in one month, and what is left to pay. */
export function vatForMonth(sales: { vat?: number; created_at: number }[], purchases: { vat?: number; bought_on: number }[], key: string) {
  const [from, to] = monthRange(key);
  const out = sales.filter((s) => s.created_at >= from && s.created_at <= to).reduce((a, s) => a + (s.vat ?? 0), 0);
  const inp = purchases.filter((p) => p.bought_on >= from && p.bought_on <= to).reduce((a, p) => a + (p.vat ?? 0), 0);
  return { out, inp, due: out - inp };
}

export function Vat() {
  const session = loadSession()!;
  const [mode, setMode] = useState<VatMode>(session.business.vat_mode ?? 'off');
  const [rate, setRate] = useState(String(session.business.vat_rate ?? 7.5));
  const [msg, setMsg] = useState('');
  const [month, setMonth] = useState(monthKey(Date.now()));
  const data = useLiveQuery(async () => ({
    sales: liveSales(await db.sales.toArray()),
    purchases: (await db.purchases.toArray()).filter((p) => !p.deleted),
  }));
  const owner = can('settings');

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    const r = Number(rate);
    if (!(r >= 0 && r <= 50)) return setMsg(t('The rate must be between 0 and 50 percent.'));
    try {
      const { business } = await api<{ business: Business }>('/business', { method: 'PATCH', body: { vat_mode: mode, vat_rate: r }, token: session.token });
      const current = loadSession();
      if (current) saveSession({ ...current, business: { ...current.business, ...business } });
      setMsg(t('Saved.'));
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  if (!data) return null;
  const sum = vatForMonth(data.sales, data.purchases, month);
  const months = Array.from({ length: 6 }, (_, i) => monthKey(monthRange(month)[0] - i * 28 * DAY - 1)).filter((k, i, a) => a.indexOf(k) === i);

  return (
    <Page title="VAT" back>
      {owner && (
        <form className="card form" onSubmit={saveSettings}>
          <h2>{t('How you charge VAT')}</h2>
          <Choice value={mode} onChange={setMode} options={[['off', 'No VAT'], ['inclusive', 'Inside my prices'], ['exclusive', 'Added on top']]} />
          <p className="muted">{mode === 'off' ? t('Sales are saved without VAT.') : mode === 'inclusive' ? t('Your prices stay the same. Kirgasolve works out the VAT inside each sale.') : t('VAT is added to each sale at the counter.')}</p>
          {mode !== 'off' && <Field label="Rate (%)" hint={t('Nigeria’s VAT rate is 7.5% unless your tax adviser tells you otherwise.')}><input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>}
          {msg && <p className="muted">{msg}</p>}
          <button className="btn primary">{t('Save')}</button>
        </form>
      )}
      <div className="daybar">
        <button className="btn small" onClick={() => setMonth(monthKey(monthRange(month)[0] - 1))}>‹</button>
        <strong>{monthName(month)}</strong>
        <button className="btn small" disabled={month >= monthKey(Date.now())} onClick={() => setMonth(monthKey(monthRange(month)[1] + 1))}>›</button>
      </div>
      <div className="stats">
        <Stat label="VAT on sales" value={naira(sum.out)} />
        <Stat label="VAT on goods bought" value={naira(sum.inp)} />
        <Stat label={sum.due >= 0 ? 'VAT to pay' : 'VAT to claim back'} value={naira(Math.abs(sum.due))} tone={sum.due > 0 ? 'warn' : undefined} />
      </div>
      <p className="muted">{t('VAT returns are usually filed with FIRS by the 21st of the next month. Check the figures with your accountant before you file.')}</p>
      <section className="card">
        <h2>{t('Last six months')}</h2>
        <ul className="list">
          {months.map((k) => {
            const m = vatForMonth(data.sales, data.purchases, k);
            return <li key={k} className="line"><span>{monthName(k)}</span><strong>{naira(m.due)}</strong></li>;
          })}
        </ul>
      </section>
    </Page>
  );
}

const KINDS: [DocKind, string][] = [['cac', 'CAC certificate'], ['tin', 'Tax ID (TIN)'], ['permit', 'Permit or licence'], ['lease', 'Shop lease'], ['insurance', 'Insurance'], ['contract', 'Contract'], ['other', 'Other']];
const kindLabel = (k: DocKind) => KINDS.find(([v]) => v === k)?.[1] ?? 'Other';

/** Days until a document runs out: negative once it has. */
export function daysLeft(expires: number | null, now = Date.now()): number | null {
  return expires === null ? null : Math.ceil((expires - now) / DAY);
}

export function Documents() {
  const docs = useLiveQuery(async () => (await db.documents.toArray()).filter((d) => !d.deleted).sort((a, b) => (a.expires_on ?? Infinity) - (b.expires_on ?? Infinity)));
  const [open, setOpen] = useState<BizDocument | 'new' | null>(null);
  const [viewing, setViewing] = useState<BizDocument | null>(null);
  if (!docs) return null;
  const soon = docs.filter((d) => { const n = daysLeft(d.expires_on); return n !== null && n <= 30; });

  return (
    <Page title="Documents" back action={can('documents') ? <button className="btn small primary" onClick={() => setOpen('new')}>{t('+ Document')}</button> : undefined}>
      {open && <DocForm doc={open === 'new' ? undefined : open} onDone={() => setOpen(null)} />}
      {soon.length > 0 && <p className="notice">{t('{n} documents run out within 30 days.', { n: soon.length })}</p>}
      {docs.length === 0 && !open && <Empty icon="shield">{t('Keep your CAC certificate, permits, lease and insurance here, with a reminder before each one runs out.')}</Empty>}
      {docs.length > 0 && (
        <section className="card">
          {docs.map((d) => {
            const n = daysLeft(d.expires_on);
            return (
              <div key={d.id} className="list-row">
                <button type="button" className="grow link-like" onClick={() => setViewing(viewing?.id === d.id ? null : d)}>
                  {d.name}<small>{t(kindLabel(d.kind))}{d.expires_on ? ` · ${t('runs out {date}', { date: shortDate(d.expires_on) })}` : ''}</small>
                </button>
                {n !== null && <span className={`badge ${n < 0 ? 'bad' : n <= 30 ? 'warn' : ''}`}>{n < 0 ? t('Expired') : t('{n} days', { n })}</span>}
                {can('documents') && <button className="btn small" onClick={() => setOpen(d)}>{t('Change')}</button>}
              </div>
            );
          })}
        </section>
      )}
      {viewing && (
        <section className="card">
          <h2>{viewing.name}</h2>
          {viewing.photo ? <img className="proof-img" src={viewing.photo} alt={viewing.name} /> : <p className="muted">{t('No photo saved.')}</p>}
          {viewing.note && <p>{viewing.note}</p>}
          {viewing.expires_on && <p className="muted">{t('Runs out on {date}', { date: longDate(viewing.expires_on) })}</p>}
        </section>
      )}
    </Page>
  );
}

function DocForm({ doc, onDone }: { doc?: BizDocument; onDone: () => void }) {
  const [f, setF] = useState({ name: doc?.name ?? '', kind: doc?.kind ?? ('cac' as DocKind), expires: doc?.expires_on ? toDateInput(doc.expires_on) : '', note: doc?.note ?? '', photo: doc?.photo ?? null as string | null });
  const [error, setError] = useState('');

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setF({ ...f, photo: await shrinkImage(file, { sizes: [1400, 1000, 700], maxChars: 400_000, photo: true }) });
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setError(t('Enter a name.'));
    await save({ documents: [{ ...(doc ?? {}), id: doc?.id ?? newId(), name: f.name.trim(), kind: f.kind, expires_on: f.expires ? fromDateInput(f.expires) : null, photo: f.photo, note: f.note.trim() }] });
    onDone();
  }

  return (
    <form className="card form" onSubmit={submit}>
      <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('Shop permit 2027')} /></Field>
      <div className="grid2">
        <Field label="Kind"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as DocKind })}>{KINDS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></Field>
        <Field label="Runs out on"><input type="date" value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })} /></Field>
      </div>
      <Field label="Photo"><input type="file" accept="image/*" capture="environment" onChange={(e) => void pick(e)} /></Field>
      {f.photo && <img className="proof-img" src={f.photo} alt="" />}
      <Field label="Note"><textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      {error && <p className="error">{error}</p>}
      <div className="row">
        {doc && <button type="button" className="btn danger" onClick={() => void remove('documents', doc.id).then(onDone)}>{t('Remove')}</button>}
        <button type="button" className="btn" onClick={onDone}>{t('Back')}</button>
        <button className="btn primary">{t('Save')}</button>
      </div>
    </form>
  );
}
