import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { naira } from '../lib/money';
import { shortDate, toDateInput, fromDateInput } from '../lib/dates';

/** The Kirgasolve team's console. The key is kept for this browser tab only and is never stored on the device. */
const KEY = 'bizsolve-admin-key';
const PLAN_NAMES: Record<string, string> = { free: 'Free', basic: 'BizBasic', super: 'BizSuper', premium: 'BizPremium' };

interface Overview {
  businesses: number;
  paused: number;
  logins: number;
  newThisWeek: number;
  newThisMonth: number;
  activeThisWeek: number;
  salesThisWeek: number;
  plans: Record<string, number>;
  monthlyValue: number;
}
interface Row {
  id: string;
  name: string;
  business_type: string;
  phone: string;
  plan: string;
  paid_plan: string;
  plan_until: number | null;
  created_at: number;
  suspended_at: number | null;
  suspend_reason: string | null;
  owner_name: string | null;
  owner_email: string | null;
  logins: number;
  items: number;
  sales: number;
  last_sale_at: number | null;
}

export function Admin() {
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY) ?? '');
  const [entry, setEntry] = useState('');
  const [error, setError] = useState('');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState<string | null>(null);

  const call = <T,>(path: string, body?: unknown, method?: string) => api<T>(`${path}`, { body, method, headers: { 'x-admin-key': key } });

  async function load(k = key) {
    if (!k) return;
    setError('');
    try {
      const params = new URLSearchParams({ q, plan: filter });
      const [o, list] = await Promise.all([
        api<Overview>('/admin/overview', { headers: { 'x-admin-key': k } }),
        api<{ businesses: Row[] }>(`/admin/businesses?${params}`, { headers: { 'x-admin-key': k } }),
      ]);
      setOverview(o);
      setRows(list.businesses);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        sessionStorage.removeItem(KEY);
        setKey('');
        setError('That key is not right, or the console is switched off on this server.');
      } else setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  useEffect(() => { void load(); }, [key, filter]);

  function signIn(e: FormEvent) {
    e.preventDefault();
    sessionStorage.setItem(KEY, entry);
    setKey(entry);
    setEntry('');
  }

  if (!key) {
    return (
      <main className="admin">
        <h1>Kirgasolve team console</h1>
        <form className="card" onSubmit={signIn}>
          <label className="field">
            <span>Team key</span>
            <input type="password" autoComplete="off" value={entry} onChange={(e) => setEntry(e.target.value)} required />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn primary" type="submit">Open console</button>
        </form>
        <p className="muted">For the Kirgasolve team only. Businesses log in at the home page.</p>
      </main>
    );
  }

  return (
    <main className="admin">
      <header className="admin-head">
        <h1>Kirgasolve team console</h1>
        <button className="btn" onClick={() => { sessionStorage.removeItem(KEY); setKey(''); }}>Close console</button>
      </header>
      {error && <p className="error">{error}</p>}
      {overview && (
        <section className="admin-stats">
          <Figure label="Businesses" value={overview.businesses} note={`${overview.newThisWeek} new this week, ${overview.newThisMonth} this month`} />
          <Figure label="Selling this week" value={overview.activeThisWeek} note={`${overview.salesThisWeek} sales recorded`} />
          <Figure label="Paid plans a month" value={naira(overview.monthlyValue)} note={Object.entries(overview.plans).map(([p, n]) => `${PLAN_NAMES[p] ?? p} ${n}`).join(', ')} />
          <Figure label="Logins" value={overview.logins} note={overview.paused ? `${overview.paused} business paused` : 'None paused'} />
        </section>
      )}
      <form className="admin-search" onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <input placeholder="Business, owner, phone or email" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All plans</option>
          {Object.entries(PLAN_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          <option value="paused">Paused</option>
        </select>
        <button className="btn primary" type="submit">Search</button>
      </form>
      <table className="admin-table">
        <thead>
          <tr><th>Business</th><th>Owner</th><th>Plan</th><th className="right">Items</th><th className="right">Sales</th><th>Last sale</th><th>Joined</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <BusinessRow key={r.id} row={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} call={call} onChanged={() => void load()} />
          ))}
          {!rows.length && <tr><td colSpan={7} className="muted">No business matches.</td></tr>}
        </tbody>
      </table>
    </main>
  );
}

function Figure({ label, value, note }: { label: string; value: string | number; note: string }) {
  return (
    <div className="card admin-figure">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      <small className="muted">{note}</small>
    </div>
  );
}

function BusinessRow({ row, open, onToggle, call, onChanged }: {
  row: Row;
  open: boolean;
  onToggle: () => void;
  call: <T>(path: string, body?: unknown, method?: string) => Promise<T>;
  onChanged: () => void;
}) {
  const [plan, setPlan] = useState(row.paid_plan);
  const [until, setUntil] = useState(row.plan_until ? toDateInput(row.plan_until) : '');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');

  async function savePlan() {
    setMsg('');
    try {
      await call(`/admin/businesses/${row.id}/plan`, { plan, until: until ? fromDateInput(until) : null }, 'PUT');
      setMsg('Plan saved.');
      onChanged();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save'); }
  }
  async function pause(paused: boolean) {
    if (paused && !reason.trim()) { setMsg('Write why this business is being paused.'); return; }
    if (paused && !confirm(`Pause ${row.name}? Everyone on it is signed out until you turn it back on.`)) return;
    try {
      await call(`/admin/businesses/${row.id}/pause`, { paused, reason }, 'PUT');
      setMsg(paused ? 'Paused.' : 'Turned back on.');
      onChanged();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not change'); }
  }

  return (
    <>
      <tr className={row.suspended_at ? 'paused' : ''} onClick={onToggle}>
        <td><strong>{row.name}</strong><br /><small className="muted">{row.business_type}, {row.phone}</small></td>
        <td>{row.owner_name}<br /><small className="muted">{row.owner_email}</small></td>
        <td>{row.suspended_at ? 'Paused' : PLAN_NAMES[row.plan] ?? row.plan}{row.plan_until ? <><br /><small className="muted">to {shortDate(row.plan_until)}</small></> : null}</td>
        <td className="right">{row.items}</td>
        <td className="right">{row.sales}</td>
        <td>{row.last_sale_at ? shortDate(row.last_sale_at) : 'None'}</td>
        <td>{shortDate(row.created_at)}</td>
      </tr>
      {open && (
        <tr className="admin-detail">
          <td colSpan={7}>
            <div className="admin-actions">
              <div>
                <h3>Plan</h3>
                <p className="muted">Set this after the business has paid. Leave the end date empty for no end.</p>
                <div className="row">
                  <select value={plan} onChange={(e) => setPlan(e.target.value)}>
                    {Object.entries(PLAN_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                  <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
                  <button className="btn primary" onClick={savePlan}>Save plan</button>
                </div>
              </div>
              <div>
                <h3>{row.suspended_at ? 'Paused' : 'Pause this business'}</h3>
                {row.suspended_at ? (
                  <>
                    <p className="muted">Since {shortDate(row.suspended_at)}. {row.suspend_reason}</p>
                    <button className="btn" onClick={() => pause(false)}>Turn back on</button>
                  </>
                ) : (
                  <>
                    <p className="muted">For fraud or abuse. Their records stay; nobody on the business can sign in until you turn it back on.</p>
                    <div className="row">
                      <input placeholder="Why" value={reason} onChange={(e) => setReason(e.target.value)} />
                      <button className="btn danger-btn" onClick={() => pause(true)}>Pause</button>
                    </div>
                  </>
                )}
              </div>
            </div>
            {msg && <p className="muted">{msg}</p>}
            <p className="muted">{row.logins} login{row.logins === 1 ? '' : 's'}. Business id {row.id}.</p>
          </td>
        </tr>
      )}
    </>
  );
}
