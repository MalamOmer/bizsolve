import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Icon, Page, type IconName } from '../components';
import { db } from '../lib/db';
import { dateTime } from '../lib/dates';
import { usePendingCount } from '../lib/queries';
import { can, has, loadSession, planId, ROLE_LABEL, roleOf } from '../lib/session';
import { planFor, planOf, type Feature } from '../lib/plans';
import { syncNow } from '../lib/sync';
import { downloadCsv, exportRows, EXPORTS } from '../lib/export';
import { getLang, LANGS, t } from '../lib/i18n';
import { bioAvailable, bioEnroll, bioForget, bioOn } from '../lib/biometric';

/** Turns fingerprint unlock on or off for this person on this phone. Hidden where the phone has no sensor. */
function FingerprintCard({ userId, name }: { userId: string; name: string }) {
  const [ok, setOk] = useState(false);
  const [on, setOn] = useState(() => bioOn(userId));
  const [msg, setMsg] = useState('');
  useEffect(() => { void bioAvailable().then(setOk); }, []);
  if (!ok) return null;
  async function toggle() {
    setMsg('');
    if (on) {
      bioForget(userId);
      setOn(false);
    } else if (await bioEnroll(userId, name)) setOn(true);
    else setMsg(t('Fingerprint was not set up. You can still use your PIN.'));
  }
  return (
    <section className="card">
      <div className="section-head"><h2>{t('Unlock with fingerprint')}</h2><span className={on ? 'good' : 'muted'}>{t(on ? 'On' : 'Off')}</span></div>
      <p className="muted">{t('Open Kirgasolve with your fingerprint or face on this phone. Your PIN still works.')}</p>
      <div className="row"><button className="btn" onClick={toggle}><Icon name="finger" size={18} />{t(on ? 'Turn off' : 'Turn on')}</button></div>
      {msg && <p className="warn">{msg}</p>}
    </section>
  );
}

export function More({ onLogout }: { onLogout: () => void }) {
  const session = loadSession();
  const pending = usePendingCount();
  const lastSync = useLiveQuery(async () => (await db.meta.get('lastSync'))?.value as number | undefined);
  const [msg, setMsg] = useState('');

  async function sync() {
    setMsg(t('Syncing…'));
    const r = await syncNow();
    setMsg(r.ok ? t('All saved to the cloud.') : t('Not synced: {error}', { error: r.error ?? '' }));
  }

  async function logout() {
    if (pending && !confirm(t('{n} changes are not yet saved to the cloud and will be lost. Log out anyway?', { n: pending }))) return;
    if (session) bioForget(session.user.id);
    await db.delete();
    onLogout();
  }

  const plan = planOf(planId(session));
  const lock = (f: Feature) => (has(f) ? null : planFor(f).name);
  const tools: [string, IconName, string, boolean, string | null][] = [
    ['/expenses', 'wallet', 'Expenses', can('expenses'), null],
    ['/money', 'bank', 'Money', can('money'), lock('money')],
    ['/reports', 'chart', 'Reports', can('reports'), lock('reports')],
    ['/invoices', 'file', 'Invoices', can('invoices'), lock('invoices')],
    ['/suppliers', 'truck', 'Suppliers', can('suppliers'), lock('suppliers')],
    ['/staff', 'users', 'Staff', can('staff'), null],
  ];
  const groups: [string, [string, IconName, string, boolean, string | null][]][] = [
    ['Selling', [
      ['/shift', 'cash', 'Till and shifts', can('shift'), lock('money')],
      ['/online-orders', 'whatsapp', 'Online orders', can('online'), lock('online_shop')],
      ['/discount-codes', 'tag', 'Discount codes', can('discount'), lock('online_shop')],
      ['/marketing', 'share', 'Card, flyer and QR', can('settings') || can('sell'), null],
    ]],
    ['Stock and branches', [
      ['/stock/expiry', 'calendar', 'Expiry dates', can('stock.edit'), lock('advanced_stock')],
      ['/branches', 'home', 'Branches', can('branches'), lock('branches')],
      ['/transfers', 'truck', 'Move stock', can('branches'), lock('branches')],
      ['/purchase-orders', 'file', 'Purchase orders', can('suppliers'), lock('suppliers')],
    ]],
    ['People', [
      ['/team', 'user', 'Staff records and pay', can('attendance'), lock('payroll')],
      ['/activity', 'book', 'Who did what', can('activity'), lock('staff_roles')],
    ]],
    ['Money and tax', [
      ['/insights', 'trend', 'Insights', can('reports'), lock('full_reports')],
      ['/cash-flow', 'bank', 'Cash flow', can('money'), lock('full_reports')],
      ['/loans', 'debts', 'Loans', can('loans'), lock('full_reports')],
      ['/loan-ready', 'download', 'Record for a loan', can('profit'), lock('full_reports')],
      ['/vat', 'receipt', 'VAT', can('reports'), lock('vat')],
      ['/documents', 'shield', 'Documents', can('documents'), lock('documents')],
    ]],
  ];
  const rows: [string, IconName, string, string][] = [
    ...(can('settings') ? [['/business', 'receipt', 'Business, receipt and logo', ''] as [string, IconName, string, string]] : []),
    ['/alerts', 'bell', 'Alerts and notifications', ''],
    ['/shops', 'home', 'Your shops', ''],
    ...(can('sell') ? [['/hardware', 'print', 'Printer and scanner', ''] as [string, IconName, string, string]] : []),
    ...(can('settings') ? [['/support-access', 'lock', 'Support access', ''] as [string, IconName, string, string]] : []),
    ['/learn', 'star', 'Learn and grow', ''],
    ['/plan', 'star', 'Your plan', plan.name],
    ['/language', 'globe', 'Language', LANGS.find(([l]) => l === getLang())![1]],
    ['/help', 'phone', 'Help', ''],
    ['/privacy', 'shield', 'Privacy and your records', ''],
  ];
  const initials = (session?.business.name ?? 'B').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

  return (
    <Page title="More">
      <section className="card me">
        <span className="shop-mark big">{initials}</span>
        <span className="stack grow">
          <strong>{session?.business.name}</strong>
          <small className="muted">{session?.user.name}, {t(ROLE_LABEL[roleOf(session)]).toLowerCase()}</small>
        </span>
        <Link to="/plan" className="plan-chip">{plan.name}</Link>
      </section>

      <section>
        <h2>{t('Business')}</h2>
        <div className="tool-grid">
          {tools.filter(([, , , ok]) => ok).map(([to, icon, label, , lock]) => (
            <Link key={to} to={to} className="tool">
              <span className="tint ok"><Icon name={icon} size={20} /></span>
              <span>{t(label)}</span>
              {lock && <small className="plan-pill">{lock}</small>}
            </Link>
          ))}
        </div>
      </section>

      {groups.map(([title, list]) => list.some(([, , , ok]) => ok) && (
        <section key={title}>
          <h2>{t(title)}</h2>
          <div className="tool-grid">
            {list.filter(([, , , ok]) => ok).map(([to, icon, label, , locked]) => (
              <Link key={to} to={to} className="tool">
                <span className="tint ok"><Icon name={icon} size={20} /></span>
                <span>{t(label)}</span>
                {locked && <small className="plan-pill">{locked}</small>}
              </Link>
            ))}
          </div>
        </section>
      ))}

      <section>
        <h2>{t('Settings')}</h2>
        <ul className="list card tight settings">
          {rows.map(([to, icon, label, value]) => (
            <li key={to}>
              <Link to={to}>
                <Icon name={icon} size={20} />
                <span className="grow">{t(label)}</span>
                {value && <span className="muted">{value}</span>}
                <Icon name="chev" size={18} />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {session && <FingerprintCard userId={session.user.id} name={session.user.name || session.business.name} />}

      <section className="card">
        <div className="section-head"><h2>{t('Backup and sync')}</h2><span className={pending ? 'warn' : 'good'}>{pending ? t('{n} waiting', { n: pending }) : t('Synced')}</span></div>
        <p className="muted">{t('Last sync: {when}. Your records are kept on this phone and copied to the cloud when there is network.', { when: lastSync ? dateTime(lastSync) : t('never') })}</p>
        <div className="row"><button className="btn" onClick={sync}><Icon name="sync" size={18} />{t('Sync now')}</button></div>
        {msg && <p>{msg}</p>}
      </section>

      {(can('reports') || can('settings')) && (
        <section className="card">
          <h2>{t('Download your records')}</h2>
          <p className="muted">{t('Spreadsheet files (CSV) that open in Excel and Google Sheets. Your records are yours to keep.')}</p>
          <div className="chips" style={{ marginTop: 10 }}>
            {EXPORTS.map(([kind, label]) => (
              <button key={kind} className="chip" onClick={async () => downloadCsv(kind.replace('_', '-'), await exportRows(kind, can('cost')))}>{label}</button>
            ))}
          </div>
        </section>
      )}
      <button className="btn block logout" onClick={logout}><Icon name="logout" size={18} />{t('Log out')}</button>
      <p className="muted center">Kirgasolve 0.1.0</p>
    </Page>
  );
}
