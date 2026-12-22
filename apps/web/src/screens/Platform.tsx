import { useEffect, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Empty, Field, Page } from '../components';
import { db, getMeta, newId, save, setMeta, type Branch } from '../lib/db';
import { dateTime, longDate, shortDate } from '../lib/dates';
import { api } from '../lib/api';
import { deviceBranch, setDeviceBranch } from '../lib/device';
import { canBluetooth, printBluetooth } from '../lib/printer';
import { can, loadSession, saveSession, type Business } from '../lib/session';
import { t } from '../lib/i18n';

/* ---------- Branches ---------- */

export function Branches() {
  const branches = useLiveQuery(async () => (await db.branches.toArray()).filter((b) => !b.deleted).sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name)));
  const [here, setHere] = useState<string | null | undefined>(undefined);
  const [open, setOpen] = useState<Branch | 'new' | null>(null);
  useEffect(() => { void deviceBranch().then(setHere); }, []);
  if (!branches || here === undefined) return null;
  const active = branches.filter((b) => !b.archived);
  const editable = can('branches') && can('settings');

  async function pick(id: string | null) {
    await setDeviceBranch(id);
    setHere(id);
  }

  return (
    <Page title="Branches" back action={editable ? <button className="btn small primary" onClick={() => setOpen('new')}>{t('+ Branch')}</button> : undefined}>
      {open && <BranchForm branch={open === 'new' ? undefined : open} onDone={() => setOpen(null)} />}
      <section className="card form">
        <h2>{t('This phone sells from')}</h2>
        <select value={here ?? ''} onChange={(e) => void pick(e.target.value || null)}>
          <option value="">{t('Main shop')}</option>
          {active.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <p className="muted">{t('Sales, stock counts and shifts on this phone are saved for this branch. Set it once on each phone.')}</p>
      </section>
      {branches.length === 0 && !open && <Empty icon="stock">{t('Add a branch for each other shop or store you run. Stock moves between them, and reports show each branch apart.')}</Empty>}
      {branches.length > 0 && (
        <section className="card">
          {branches.map((b) => (
            <div key={b.id} className="list-row">
              <span className="grow">{b.name}{b.archived ? ` (${t('closed')})` : ''}<small>{[b.address, b.phone].filter(Boolean).join(' · ')}</small></span>
              {editable && <button className="btn small" onClick={() => setOpen(b)}>{t('Change')}</button>}
            </div>
          ))}
        </section>
      )}
    </Page>
  );
}

function BranchForm({ branch, onDone }: { branch?: Branch; onDone: () => void }) {
  const [f, setF] = useState({ name: branch?.name ?? '', address: branch?.address ?? '', phone: branch?.phone ?? '', archived: branch?.archived ?? false });
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setError(t('Enter a name.'));
    await save({ branches: [{ ...(branch ?? {}), id: branch?.id ?? newId(), name: f.name.trim(), address: f.address.trim(), phone: f.phone.trim(), archived: f.archived }] });
    onDone();
  }
  return (
    <form className="card form" onSubmit={submit}>
      <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('Kofar Kaura branch')} /></Field>
      <Field label="Address"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      {branch && <label className="check"><input type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} /> {t('This branch is closed')}</label>}
      {error && <p className="error">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>{t('Back')}</button><button className="btn primary">{t('Save')}</button></div>
    </form>
  );
}

/* ---------- Support access ---------- */

export function SupportAccess() {
  const session = loadSession()!;
  const [until, setUntil] = useState<number | null>(session.business.support_until ?? null);
  const [msg, setMsg] = useState('');
  const on = !!until && until > Date.now();

  async function set(next: number | null) {
    setMsg('');
    try {
      const { business } = await api<{ business: Business }>('/business', { method: 'PATCH', body: { support_until: next }, token: session.token });
      const current = loadSession();
      if (current) saveSession({ ...current, business: { ...current.business, ...business } });
      setUntil(business.support_until ?? null);
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  return (
    <Page title="Support access" back>
      <section className="card form">
        <p>{t('When you ask Kirgasolve support for help, you can let them look at your records for a few days. They can see, but not change anything, and it ends by itself.')}</p>
        {on ? (
          <>
            <p className="notice good">{t('Support can look until {time}.', { time: dateTime(until!) })}</p>
            <button className="btn" onClick={() => void set(null)}>{t('End it now')}</button>
          </>
        ) : (
          <div className="row">
            <button className="btn" onClick={() => void set(Date.now() + 86_400_000)}>{t('Allow for 1 day')}</button>
            <button className="btn" onClick={() => void set(Date.now() + 3 * 86_400_000)}>{t('Allow for 3 days')}</button>
          </div>
        )}
        {msg && <p className="error">{msg}</p>}
      </section>
    </Page>
  );
}

/* ---------- Printer, drawer and scanner ---------- */

export function Hardware() {
  const business = loadSession()!.business;
  const [drawer, setDrawer] = useState<boolean | undefined>(undefined);
  const [msg, setMsg] = useState('');
  useEffect(() => { void getMeta<boolean>('cash_drawer', false).then(setDrawer); }, []);
  if (drawer === undefined) return null;

  async function toggle() {
    await setMeta('cash_drawer', !drawer);
    setDrawer(!drawer);
  }
  async function test(open: boolean) {
    setMsg('');
    try {
      await printBluetooth({ head: [business.name], meta: [shortDate(Date.now())], lines: [{ left: t('Test print'), right: 'OK' }], totals: [], foot: ['Kirgasolve'] }, { drawer: open });
      setMsg(t('Sent to the printer.'));
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  return (
    <Page title="Printer and scanner" back>
      <section className="card form">
        <h2>{t('Receipt printer')}</h2>
        {canBluetooth() ? (
          <>
            <p className="muted">{t('Most 58 mm Bluetooth receipt printers work. Turn the printer on, then print a test.')}</p>
            <button className="btn" onClick={() => void test(false)}>{t('Print a test receipt')}</button>
          </>
        ) : <p className="muted">{t('Bluetooth printing works in Chrome on Android phones. On this device, use Print on the receipt instead.')}</p>}
      </section>
      <section className="card form">
        <h2>{t('Cash drawer')}</h2>
        <label className="check"><input type="checkbox" checked={drawer} onChange={() => void toggle()} /> {t('Open the drawer when a cash receipt prints')}</label>
        <p className="muted">{t('The drawer plugs into the printer’s drawer port. This setting is for this phone only.')}</p>
        {drawer && canBluetooth() && <button className="btn" onClick={() => void test(true)}>{t('Test the drawer')}</button>}
      </section>
      <section className="card">
        <h2>{t('Barcode scanner')}</h2>
        <p className="muted">{t('A USB or Bluetooth desk scanner works on the New sale screen with nothing to set up: scan and the item goes in the basket. On a phone, tap the scan button to use the camera.')}</p>
      </section>
      {msg && <p className="muted">{msg}</p>}
    </Page>
  );
}

/* ---------- Learn ---------- */

interface Announcement { id: string; title: string; body: string; link: string; kind: 'news' | 'grant' | 'lesson'; created_at: number }
const KIND: Record<Announcement['kind'], string> = { news: 'News', grant: 'Grants and loans', lesson: 'Lesson' };

export function Learn() {
  const session = loadSession()!;
  const [list, setList] = useState<Announcement[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<{ announcements: Announcement[] }>('/announcements', { token: session.token }).then((r) => setList(r.announcements)).catch((e) => setError((e as Error).message));
  }, [session.token]);

  return (
    <Page title="Learn and grow" back>
      {error && <p className="error">{error}</p>}
      {list && list.length === 0 && <Empty icon="star">{t('Tips for running your business, and news of grants and loans for small businesses, will show here.')}</Empty>}
      {list?.map((a) => (
        <article key={a.id} className="card">
          <p className="muted">{t(KIND[a.kind])} · {longDate(a.created_at)}</p>
          <h2>{a.title}</h2>
          {a.body && <p className="pre">{a.body}</p>}
          {a.link && <a className="btn small" href={a.link} target="_blank" rel="noreferrer">{t('Read more')}</a>}
        </article>
      ))}
    </Page>
  );
}
