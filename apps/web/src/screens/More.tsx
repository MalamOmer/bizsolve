import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Page } from '../components';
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

  return (
    <Page title="More">
      <ul className="list card">
        {can('money') && <li><Link to="/money"><span>Money and cash book</span><span>{has('money') ? '›' : <small className="lock">BizBasic</small>}</span></Link></li>}
        {can('reports') && <li><Link to="/reports"><span>Reports</span><span>{has('reports') ? '›' : <small className="lock">BizBasic</small>}</span></Link></li>}
        {can('expenses') && <li><Link to="/expenses"><span>Expenses</span><span>›</span></Link></li>}
        {can('invoices') && <li><Link to="/invoices"><span>Invoices and quotes</span><span>{has('invoices') ? '›' : <small className="lock">BizSuper</small>}</span></Link></li>}
        <li><Link to="/stock"><span>Stock</span><span>›</span></Link></li>
        {can('suppliers') && <li><Link to="/suppliers"><span>Suppliers and goods bought</span><span>{has('suppliers') ? '›' : <small className="lock">BizSuper</small>}</span></Link></li>}
        {can('settings') && <li><Link to="/business"><span>Business details</span><span>›</span></Link></li>}
        {can('staff') && <li><Link to="/staff"><span>Staff and roles</span><span>›</span></Link></li>}
        <li><Link to="/help"><span>Help</span><span>›</span></Link></li>
        <li><Link to="/privacy"><span>Privacy and your records</span><span>›</span></Link></li>
      </ul>
      <section className="card">
        <h2>{session?.business.name}</h2>
        <p className="muted">{session?.user.name} · {ROLE_LABEL[roleOf(session)]} · {session?.user.phone}</p>
        <Link to="/plan" className="line wide"><span>Plan: <strong>{planOf(planId(session)).name}</strong></span><span>See plans ›</span></Link>
      </section>
      <section className="card">
        <h2>Backup</h2>
        <p>{pending ? `${pending} changes waiting to sync.` : 'Everything is saved to the cloud.'}</p>
        <p className="muted">Last sync: {lastSync ? dateTime(lastSync) : 'never'}</p>
        <button className="btn primary" onClick={sync}>Sync now</button>
        {msg && <p>{msg}</p>}
      </section>
      {(can('reports') || can('settings')) && (
        <section className="card">
          <h2>Download your records</h2>
          <p className="muted">Spreadsheet files (CSV) that open in Excel and Google Sheets. Your records are yours to keep.</p>
          <div className="chips">
            {EXPORTS.map(([kind, label]) => (
              <button key={kind} className="chip" onClick={async () => downloadCsv(kind.replace('_', '-'), await exportRows(kind, can('cost')))}>{label}</button>
            ))}
          </div>
        </section>
      )}
      <button className="link danger" onClick={logout}>Log out</button>
      <p className="muted center">Bizsolve 0.1.0</p>
    </Page>
  );
}
