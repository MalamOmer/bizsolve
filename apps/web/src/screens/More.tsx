import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Icon, Page, type IconName } from '../components';
import { db } from '../lib/db';
import { dateTime } from '../lib/dates';
import { usePendingCount } from '../lib/queries';
import { can, has, loadSession, planId, ROLE_LABEL, roleOf } from '../lib/session';
import { planOf } from '../lib/plans';
import { syncNow } from '../lib/sync';
import { downloadCsv, exportRows, EXPORTS } from '../lib/export';

export function More({ onLogout }: { onLogout: () => void }) {
  const session = loadSession();
  const pending = usePendingCount();
  const lastSync = useLiveQuery(async () => (await db.meta.get('lastSync'))?.value as number | undefined);
  const [msg, setMsg] = useState('');

  async function sync() {
    setMsg('Syncing…');
    const r = await syncNow();
    setMsg(r.ok ? 'All saved to the cloud.' : `Not synced: ${r.error}`);
  }

  async function logout() {
    if (pending && !confirm(`${pending} changes are not yet saved to the cloud and will be lost. Log out anyway?`)) return;
    await db.delete();
    onLogout();
  }

  const plan = planOf(planId(session));
  const tools: [string, IconName, string, boolean, string | null][] = [
    ['/expenses', 'wallet', 'Expenses', can('expenses'), null],
    ['/money', 'bank', 'Money', can('money'), has('money') ? null : 'BizBasic'],
    ['/reports', 'chart', 'Reports', can('reports'), has('reports') ? null : 'BizBasic'],
    ['/invoices', 'file', 'Invoices', can('invoices'), has('invoices') ? null : 'BizSuper'],
    ['/suppliers', 'truck', 'Suppliers', can('suppliers'), has('suppliers') ? null : 'BizSuper'],
    ['/staff', 'users', 'Staff', can('staff'), null],
  ];
  const rows: [string, IconName, string, string][] = [
    ...(can('settings') ? [['/business', 'receipt', 'Business, receipt and logo', ''] as [string, IconName, string, string]] : []),
    ['/alerts', 'bell', 'Alerts and notifications', ''],
    ['/plan', 'star', 'Your plan', plan.name],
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
          <small className="muted">{session?.user.name}, {ROLE_LABEL[roleOf(session)].toLowerCase()}</small>
        </span>
        <Link to="/plan" className="plan-chip">{plan.name}</Link>
      </section>

      <section>
        <h2>Business</h2>
        <div className="tool-grid">
          {tools.filter(([, , , ok]) => ok).map(([to, icon, label, , lock]) => (
            <Link key={to} to={to} className="tool">
              <span className="tint ok"><Icon name={icon} size={20} /></span>
              <span>{label}</span>
              {lock && <small className="plan-pill">{lock}</small>}
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2>Settings</h2>
        <ul className="list card tight settings">
          {rows.map(([to, icon, label, value]) => (
            <li key={to}>
              <Link to={to}>
                <Icon name={icon} size={20} />
                <span className="grow">{label}</span>
                {value && <span className="muted">{value}</span>}
                <Icon name="chev" size={18} />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <div className="section-head"><h2>Backup and sync</h2><span className={pending ? 'warn' : 'good'}>{pending ? `${pending} waiting` : 'Synced'}</span></div>
        <p className="muted">Last sync: {lastSync ? dateTime(lastSync) : 'never'}. Your records are kept on this phone and copied to the cloud when there is network.</p>
        <div className="row"><button className="btn" onClick={sync}><Icon name="sync" size={18} />Sync now</button></div>
        {msg && <p>{msg}</p>}
      </section>

      {(can('reports') || can('settings')) && (
        <section className="card">
          <h2>Download your records</h2>
          <p className="muted">Spreadsheet files (CSV) that open in Excel and Google Sheets. Your records are yours to keep.</p>
          <div className="chips" style={{ marginTop: 10 }}>
            {EXPORTS.map(([kind, label]) => (
              <button key={kind} className="chip" onClick={async () => downloadCsv(kind.replace('_', '-'), await exportRows(kind, can('cost')))}>{label}</button>
            ))}
          </div>
        </section>
      )}
      <button className="btn block logout" onClick={logout}><Icon name="logout" size={18} />Log out</button>
      <p className="muted center">Bizsolve 0.1.0</p>
    </Page>
  );
}
