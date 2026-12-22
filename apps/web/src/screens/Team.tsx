import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Page, Stat } from '../components';
import { db, newId, save, type AttendanceStatus, type PayMethod, type PayPeriod, type StaffMember } from '../lib/db';
import { fromDateInput, longDate, shortDate, startOf, toDateInput } from '../lib/dates';
import { fromKobo, naira, toKobo } from '../lib/money';
import { liveSales } from '../lib/ledger';
import { api } from '../lib/api';
import { can, loadSession } from '../lib/session';
import { t } from '../lib/i18n';

const METHODS: [PayMethod, string][] = [['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']];
const MARKS: [AttendanceStatus, string][] = [['present', 'Here'], ['late', 'Late'], ['absent', 'Absent'], ['leave', 'On leave']];
const PERIOD: Record<PayPeriod, string> = { month: 'a month', week: 'a week', day: 'a day' };
const wa = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '234');

/** "2026-12" for the month that ms falls in, and its first and last moments. */
export function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
export function monthRange(key: string): [number, number] {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime() - 1];
}
export function monthName(key: string): string {
  return new Date(monthRange(key)[0]).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' });
}

/** What a staff member earned in a month before advances: their pay, plus commission on what they sold. */
export function payFor(member: Pick<StaffMember, 'pay' | 'pay_period' | 'commission_pct'>, daysWorked: number, sold: number): { gross: number; commission: number } {
  const gross = member.pay_period === 'month' ? member.pay : member.pay_period === 'week' ? member.pay * 4 : member.pay * daysWorked;
  return { gross, commission: Math.round((sold * member.commission_pct) / 100) };
}

function useStaff() {
  return useLiveQuery(async () => (await db.staff_members.toArray()).filter((m) => !m.deleted).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)));
}

export function Team() {
  const staff = useStaff();
  const today = startOf('today');
  const marks = useLiveQuery(async () => new Map((await db.attendance.where('day').equals(today).toArray()).filter((a) => !a.deleted).map((a) => [a.staff_id, a])), [today]);
  const [adding, setAdding] = useState(false);
  if (!staff || !marks) return null;
  const active = staff.filter((m) => m.active);
  const payroll = can('payroll');
  const monthly = active.reduce((s, m) => s + payFor(m, 26, 0).gross, 0);

  async function mark(staffId: string, status: AttendanceStatus) {
    const old = marks!.get(staffId);
    await save({ attendance: [{ ...(old ?? {}), id: old?.id ?? newId(), staff_id: staffId, day: today, status, note: old?.note ?? '' }] });
  }

  return (
    <Page title="Staff records" back action={payroll ? <button className="btn small primary" onClick={() => setAdding(!adding)}>{t('+ Person')}</button> : undefined}>
      {payroll && (
        <div className="stats">
          <Stat label="People working" value={String(active.length)} />
          <Stat label="Pay a month, about" value={naira(monthly)} />
        </div>
      )}
      {adding && <MemberForm onDone={() => setAdding(false)} />}
      {staff.length === 0 && !adding && <Empty icon="users">{t('Keep a record of each person who works for you: their pay, days at work, advances and payslips.')}</Empty>}
      {active.length > 0 && (
        <section className="card">
          <div className="section-head"><h2>{t('Who is at work today?')}</h2><span className="muted">{shortDate(today)}</span></div>
          {active.map((m) => (
            <div key={m.id} className="list-row">
              <span className="grow">{payroll ? <Link to={`/staff-pay/${m.id}`}>{m.name}</Link> : m.name}<small>{m.job}</small></span>
              <span className="chips">
                {MARKS.map(([k, label]) => (
                  <button key={k} type="button" className={`chip ${marks.get(m.id)?.status === k ? 'on' : ''}`} onClick={() => void mark(m.id, k)}>{t(label)}</button>
                ))}
              </span>
            </div>
          ))}
        </section>
      )}
      {payroll && staff.some((m) => !m.active) && (
        <section className="card">
          <h2>{t('No longer working here')}</h2>
          <ul className="list">{staff.filter((m) => !m.active).map((m) => <li key={m.id}><Link to={`/staff-pay/${m.id}`}><span>{m.name}</span><span className="muted">{m.job}</span></Link></li>)}</ul>
        </section>
      )}
      <p className="muted">{t('Logins and PINs are on the Staff logins page.')} <Link to="/staff">{t('Staff logins')}</Link></p>
    </Page>
  );
}

function MemberForm({ member, onDone }: { member?: StaffMember; onDone: () => void }) {
  const [logins, setLogins] = useState<{ id: string; name: string }[]>([]);
  const [f, setF] = useState({
    name: member?.name ?? '', phone: member?.phone ?? '', job: member?.job ?? '', user: member?.user_id ?? '',
    pay: member ? fromKobo(member.pay) : '', period: member?.pay_period ?? ('month' as PayPeriod), pct: member ? String(member.commission_pct || '') : '',
    started: member?.started_on ? toDateInput(member.started_on) : '', note: member?.note ?? '', active: member?.active ?? true,
  });
  const [error, setError] = useState('');
  useEffect(() => {
    const token = loadSession()?.token;
    if (token) api<{ team: { id: string; name: string }[] }>('/team', { token }).then((r) => setLogins(r.team)).catch(() => undefined);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const pay = toKobo(f.pay || '0');
    const pct = Number(f.pct || 0);
    if (!f.name.trim()) return setError(t('Enter a name.'));
    if (pay === null) return setError(t('Check the pay.'));
    if (!(pct >= 0 && pct <= 50)) return setError(t('Commission must be between 0 and 50 percent.'));
    await save({ staff_members: [{
      ...(member ?? {}), id: member?.id ?? newId(), name: f.name.trim(), phone: f.phone.trim(), job: f.job.trim(), user_id: f.user || null, pay, pay_period: f.period,
      commission_pct: pct, started_on: f.started ? fromDateInput(f.started) : null, active: f.active, note: f.note.trim(),
    }] });
    onDone();
  }

  return (
    <form className="card form" onSubmit={submit}>
      <div className="grid2">
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <Field label="Job"><input value={f.job} onChange={(e) => setF({ ...f, job: e.target.value })} placeholder={t('Sales girl, driver, tailor')} /></Field>
      <div className="grid2">
        <Field label="Pay (₦)"><input inputMode="decimal" value={f.pay} onChange={(e) => setF({ ...f, pay: e.target.value })} /></Field>
        <Field label="Paid by"><select value={f.period} onChange={(e) => setF({ ...f, period: e.target.value as PayPeriod })}><option value="month">{t('The month')}</option><option value="week">{t('The week')}</option><option value="day">{t('The day worked')}</option></select></Field>
      </div>
      <div className="grid2">
        <Field label="Commission on sales (%)" hint={t('Leave empty for none.')}><input inputMode="decimal" value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} /></Field>
        <Field label="Started on"><input type="date" value={f.started} onChange={(e) => setF({ ...f, started: e.target.value })} /></Field>
      </div>
      <Field label="Their login" hint={t('Link a login so their sales count for commission.')}>
        <select value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })}>
          <option value="">{t('No login')}</option>
          {logins.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      <Field label="Note"><textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t('Next of kin, guarantor, account number')} /></Field>
      {member && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Still working here')}</label>}
      {error && <p className="error">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>{t('Back')}</button><button className="btn primary">{t('Save')}</button></div>
    </form>
  );
}

export function StaffPay() {
  const { id = '' } = useParams();
  const business = loadSession()!.business;
  const [month, setMonth] = useState(monthKey(Date.now()));
  const data = useLiveQuery(async () => {
    const member = await db.staff_members.get(id);
    if (!member) return null;
    const [from, to] = monthRange(month);
    const days = (await db.attendance.where('staff_id').equals(id).toArray()).filter((a) => !a.deleted && a.day >= from && a.day <= to);
    const sold = member.user_id ? liveSales(await db.sales.toArray()).filter((s) => s.created_by === member.user_id && s.created_at >= from && s.created_at <= to).reduce((s, x) => s + x.total, 0) : 0;
    const slips = (await db.payslips.where('staff_id').equals(id).toArray()).filter((p) => !p.deleted).sort((a, b) => b.paid_on - a.paid_on);
    const advances = (await db.salary_advances.where('staff_id').equals(id).toArray()).filter((a) => !a.deleted).sort((a, b) => b.given_on - a.given_on);
    return { member, days, sold, slips, advances };
  }, [id, month]);
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<'' | 'pay' | 'advance'>('');
  const [form, setForm] = useState({ gross: '', commission: '', advance: '', amount: '', note: '' });
  const [method, setMethod] = useState<PayMethod>('transfer');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [error, setError] = useState('');
  if (data === undefined) return null;
  if (data === null) return <Page title="Staff" back><p>{t('Not found.')}</p></Page>;
  const { member, days, sold, slips, advances } = data;
  const count = (s: AttendanceStatus) => days.filter((d) => d.status === s).length;
  const worked = count('present') + count('late');
  const owedBack = advances.reduce((s, a) => s + a.amount, 0) - slips.reduce((s, p) => s + p.advance, 0);
  const paidThisMonth = slips.find((p) => p.period === month);
  const due = payFor(member, worked, sold);

  function openPay() {
    setForm({ gross: fromKobo(due.gross), commission: fromKobo(due.commission), advance: fromKobo(Math.max(owedBack, 0)), amount: '', note: '' });
    setMode('pay');
    setError('');
  }
  const k = (v: string) => toKobo(v || '0');
  const net = (k(form.gross) ?? 0) + (k(form.commission) ?? 0) - (k(form.advance) ?? 0);

  async function pay(e: FormEvent) {
    e.preventDefault();
    if ([form.gross, form.commission, form.advance].some((v) => k(v) === null)) return setError(t('Check the amounts.'));
    if (net < 0) return setError(t('The advance taken back is more than the pay.'));
    await save({ payslips: [{ id: newId(), staff_id: id, period: month, gross: k(form.gross)!, commission: k(form.commission)!, advance: k(form.advance)!, net, method, account_id: accountId, paid_on: Date.now(), note: form.note.trim() }] });
    setMode('');
  }
  async function advance(e: FormEvent) {
    e.preventDefault();
    const a = k(form.amount);
    if (!a || a <= 0) return setError(t('Enter the amount.'));
    await save({ salary_advances: [{ id: newId(), staff_id: id, amount: a, method, account_id: accountId, given_on: Date.now(), note: form.note.trim() }] });
    setMode('');
  }
  const slipText = (p: (typeof slips)[number]) => [
    `${business.name}: payslip for ${monthName(p.period)}`, `${member.name}${member.job ? `, ${member.job}` : ''}`,
    `Pay: ${naira(p.gross)}`, p.commission ? `Commission: ${naira(p.commission)}` : '', p.advance ? `Advance taken back: ${naira(p.advance)}` : '',
    `Paid: ${naira(p.net)} on ${longDate(p.paid_on)}`,
  ].filter(Boolean).join('\n');

  return (
    <Page title={member.name} back>
      <p className="muted">{[member.job, member.pay ? t('{pay} {period}', { pay: naira(member.pay), period: t(PERIOD[member.pay_period]) }) : '', member.commission_pct ? t('{pct}% commission', { pct: member.commission_pct }) : '', member.started_on ? t('since {date}', { date: shortDate(member.started_on) }) : ''].filter(Boolean).join(' · ')}</p>
      {editing ? <MemberForm member={member} onDone={() => setEditing(false)} /> : <button className="btn" onClick={() => setEditing(true)}>{t('Change details')}</button>}
      <div className="daybar">
        <button className="btn small" onClick={() => setMonth(monthKey(monthRange(month)[0] - 1))}>‹</button>
        <strong>{monthName(month)}</strong>
        <button className="btn small" disabled={month >= monthKey(Date.now())} onClick={() => setMonth(monthKey(monthRange(month)[1] + 1))}>›</button>
      </div>
      <div className="stats">
        <Stat label="Days at work" value={String(worked)} />
        <Stat label="Late" value={String(count('late'))} tone={count('late') ? 'warn' : undefined} />
        <Stat label="Absent" value={String(count('absent'))} tone={count('absent') ? 'bad' : undefined} />
        {member.user_id && <Stat label="Sold" value={naira(sold)} />}
      </div>
      {owedBack > 0 && <p className="notice">{t('{amount} of advances not yet taken back from pay.', { amount: naira(owedBack) })}</p>}
      {!mode && (
        <div className="row">
          <button className="btn primary" onClick={openPay}>{paidThisMonth ? t('Pay again for {month}', { month: monthName(month) }) : t('Pay for {month}', { month: monthName(month) })}</button>
          <button className="btn" onClick={() => { setForm({ gross: '', commission: '', advance: '', amount: '', note: '' }); setMode('advance'); setError(''); }}>{t('Give an advance')}</button>
        </div>
      )}
      {mode === 'pay' && (
        <form className="card form" onSubmit={pay}>
          <h2>{t('Pay for {month}', { month: monthName(month) })}</h2>
          <div className="grid2">
            <Field label="Pay (₦)" hint={member.pay_period === 'day' ? t('{n} days at work', { n: worked }) : undefined}><input inputMode="decimal" value={form.gross} onChange={(e) => setForm({ ...form, gross: e.target.value })} /></Field>
            <Field label="Commission (₦)" hint={member.commission_pct ? t('{pct}% of {amount}', { pct: member.commission_pct, amount: naira(sold) }) : undefined}><input inputMode="decimal" value={form.commission} onChange={(e) => setForm({ ...form, commission: e.target.value })} /></Field>
          </div>
          <Field label="Advance to take back (₦)"><input inputMode="decimal" value={form.advance} onChange={(e) => setForm({ ...form, advance: e.target.value })} /></Field>
          <p className="line big"><span>{t('To pay')}</span><strong>{naira(net)}</strong></p>
          <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} />
          <AccountPicker method={method} value={accountId} onChange={setAccountId} />
          {error && <p className="error">{error}</p>}
          <div className="row"><button type="button" className="btn" onClick={() => setMode('')}>{t('Back')}</button><button className="btn primary">{t('Save payslip')}</button></div>
        </form>
      )}
      {mode === 'advance' && (
        <form className="card form" onSubmit={advance}>
          <h2>{t('Give an advance')}</h2>
          <Field label="Amount (₦)"><input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={METHODS} />
          <AccountPicker method={method} value={accountId} onChange={setAccountId} />
          <p className="muted">{t('It is taken back from their next pay, unless you change that when you pay them.')}</p>
          {error && <p className="error">{error}</p>}
          <div className="row"><button type="button" className="btn" onClick={() => setMode('')}>{t('Back')}</button><button className="btn primary">{t('Save advance')}</button></div>
        </form>
      )}
      {slips.length > 0 && (
        <section className="card">
          <h2>{t('Payslips')}</h2>
          {slips.map((p) => (
            <div key={p.id} className="list-row">
              <span className="grow">{monthName(p.period)}<small>{longDate(p.paid_on)}{p.advance ? ` · ${t('less {amount} advance', { amount: naira(p.advance) })}` : ''}</small></span>
              <strong>{naira(p.net)}</strong>
              {member.phone && <a className="btn small" href={`https://wa.me/${wa(member.phone)}?text=${encodeURIComponent(slipText(p))}`} target="_blank" rel="noreferrer">{t('Send')}</a>}
            </div>
          ))}
        </section>
      )}
      {advances.length > 0 && (
        <section className="card">
          <h2>{t('Advances')}</h2>
          <ul className="list">{advances.map((a) => <li key={a.id} className="line"><span>{shortDate(a.given_on)}{a.note ? ` · ${a.note}` : ''}</span><strong>{naira(a.amount)}</strong></li>)}</ul>
        </section>
      )}
    </Page>
  );
}
