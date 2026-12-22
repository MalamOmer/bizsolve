import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Choice, Empty, Field, Page, Stat } from '../components';
import { db, getMeta, newId, save, setMeta, type DrawerMove, type Shift } from '../lib/db';
import { dateTime } from '../lib/dates';
import { naira, toKobo } from '../lib/money';
import { loadSession } from '../lib/session';
import { deviceBranch } from '../lib/device';
import { t } from '../lib/i18n';

const live = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);

/** Cash the drawer should hold now: the float, cash taken, cash in and out, and cash paid back. */
export async function expectedCash(shift: Shift): Promise<{ sales: number; debts: number; moved: number; refunds: number; spent: number; expected: number }> {
  const from = shift.opened_at;
  const to = shift.closed_at ?? Date.now();
  const by = shift.created_by ?? loadSession()?.user.id ?? null;
  const mine = <T extends { created_by?: string | null }>(r: T) => !by || !r.created_by || r.created_by === by;
  let sales = 0;
  for (const s of live(await db.sales.where('created_at').between(from, to, true, true).toArray())) {
    if (s.cancelled_at || s.shift_id !== shift.id) continue;
    if (s.payment_method === 'split') sales += (s.parts ?? []).filter((p) => p.method === 'cash').reduce((a, p) => a + p.amount, 0);
    else if (s.payment_method === 'cash' || s.payment_method === 'credit') sales += s.paid;
  }
  const debts = live(await db.payments.where('created_at').between(from, to, true, true).toArray()).filter((p) => p.method === 'cash' && mine(p as { created_by?: string | null })).reduce((a, p) => a + p.amount, 0);
  const moves = live(await db.drawer_moves.where('shift_id').equals(shift.id).toArray());
  const moved = moves.reduce((a, m) => a + (m.kind === 'in' ? m.amount : -m.amount), 0);
  const refunds = live(await db.sale_returns.where('returned_on').between(from, to, true, true).toArray()).filter((r) => r.method === 'cash' && mine(r)).reduce((a, r) => a + r.refund, 0);
  const spent = live(await db.expenses.where('spent_on').between(from, to, true, true).toArray()).filter((e) => e.method === 'cash' && mine(e as { created_by?: string | null })).reduce((a, e) => a + e.amount, 0);
  return { sales, debts, moved, refunds, spent, expected: shift.opening_cash + sales + debts + moved - refunds - spent };
}

/** Open a shift with a cash float, record cash taken from or put in the drawer, and close with a count. */
export function ShiftScreen() {
  const data = useLiveQuery(async () => {
    const id = await getMeta<string | null>('shift_id', null);
    const shift = id ? await db.shifts.get(id) : undefined;
    const open = shift && !shift.closed_at && !shift.deleted ? shift : undefined;
    const moves = open ? live(await db.drawer_moves.where('shift_id').equals(open.id).toArray()).sort((a, b) => b.happened_on - a.happened_on) : [];
    const sums = open ? await expectedCash(open) : null;
    const past = live(await db.shifts.orderBy('opened_at').reverse().limit(30).toArray()).filter((s) => s.closed_at);
    return { open, moves, sums, past };
  });
  const [float, setFloat] = useState('');
  const [move, setMove] = useState<{ kind: DrawerMove['kind']; amount: string; reason: string }>({ kind: 'out', amount: '', reason: '' });
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  if (!data) return null;
  const { open, moves, sums, past } = data;

  async function start() {
    setError('');
    const k = toKobo(float || '0');
    if (k === null) return setError(t('The cash amount is not correct.'));
    const id = newId();
    await save({ shifts: [{ id, account_id: null, branch_id: await deviceBranch(), opened_at: Date.now(), closed_at: null, opening_cash: k, counted_cash: null, expected_cash: null, note: '' }] });
    await setMeta('shift_id', id);
    setFloat('');
  }

  async function addMove() {
    setError('');
    const k = toKobo(move.amount);
    if (!k) return setError(t('Enter the amount.'));
    if (!move.reason.trim()) return setError(t('Say what the cash was for.'));
    await save({ drawer_moves: [{ shift_id: open!.id, account_id: null, kind: move.kind, amount: k, reason: move.reason.trim(), happened_on: Date.now() }] });
    setMove({ kind: move.kind, amount: '', reason: '' });
  }

  async function close() {
    setError('');
    const k = toKobo(counted);
    if (k === null || counted.trim() === '') return setError(t('Count the cash in the drawer and enter it.'));
    await save({ shifts: [{ ...open!, closed_at: Date.now(), counted_cash: k, expected_cash: sums!.expected, note: note.trim() }] });
    await setMeta('shift_id', null);
    setCounted('');
    setNote('');
  }

  const gap = (s: Shift) => (s.counted_cash ?? 0) - (s.expected_cash ?? 0);

  return (
    <Page title="Shift and cash drawer" back layout="narrow">
      {!open && (
        <section className="card">
          <h2>{t('Open a shift')}</h2>
          <p className="muted">{t('Count the cash in the drawer before you start selling. At the end, count again and Kirgasolve shows any shortage.')}</p>
          <Field label="Cash in the drawer now">
            <input inputMode="decimal" placeholder="₦0" value={float} onChange={(e) => setFloat(e.target.value)} />
          </Field>
          {error && <p className="error">{error}</p>}
          <button className="btn primary block" onClick={start}>{t('Open shift')}</button>
        </section>
      )}

      {open && sums && (
        <>
          <section className="card">
            <div className="section-head"><h2>{t('Shift open since {when}', { when: dateTime(open.opened_at) })}</h2></div>
            <div className="stats">
              <Stat label="Cash at the start" value={naira(open.opening_cash)} />
              <Stat label="Cash sales" value={naira(sums.sales)} />
              <Stat label="Debts paid in cash" value={naira(sums.debts)} />
              <Stat label="Should be in the drawer" value={naira(sums.expected)} tone="good" />
            </div>
            {(sums.refunds > 0 || sums.spent > 0 || sums.moved !== 0) && (
              <p className="muted">{t('Includes cash in and out {moved}, cash paid back {refunds} and cash expenses {spent}.', { moved: naira(sums.moved), refunds: naira(sums.refunds), spent: naira(sums.spent) })}</p>
            )}
          </section>

          <section className="card">
            <h2>{t('Cash in or out of the drawer')}</h2>
            <Choice value={move.kind} onChange={(kind) => setMove({ ...move, kind })} options={[['out', 'Taken out'], ['in', 'Put in']]} />
            <div className="row">
              <input inputMode="decimal" placeholder={t('₦ Amount')} value={move.amount} onChange={(e) => setMove({ ...move, amount: e.target.value })} />
              <input className="grow" placeholder={t('What for, e.g. change from bank')} value={move.reason} onChange={(e) => setMove({ ...move, reason: e.target.value })} />
            </div>
            <button className="btn block" onClick={addMove}>{t('Record')}</button>
            {moves.length > 0 && (
              <ul className="list">
                {moves.map((m) => (
                  <li key={m.id} className="line">
                    <span>{m.reason} <small className="muted">{dateTime(m.happened_on)}</small></span>
                    <span className={m.kind === 'in' ? 'good' : 'bad'}>{m.kind === 'in' ? '+' : '-'} {naira(m.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h2>{t('Close the shift')}</h2>
            <Field label="Cash you counted in the drawer">
              <input inputMode="decimal" placeholder="₦0" value={counted} onChange={(e) => setCounted(e.target.value)} />
            </Field>
            {counted.trim() !== '' && toKobo(counted) !== null && (
              <p className={toKobo(counted)! < sums.expected ? 'bad' : 'good'}>
                {toKobo(counted)! === sums.expected ? t('The drawer is exactly right.')
                  : toKobo(counted)! < sums.expected ? t('Short by {amount}.', { amount: naira(sums.expected - toKobo(counted)!) })
                  : t('Over by {amount}.', { amount: naira(toKobo(counted)! - sums.expected) })}
              </p>
            )}
            <Field label="Note (optional)">
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('For example: gave change from my pocket')} />
            </Field>
            {error && <p className="error">{error}</p>}
            <button className="btn primary block" onClick={close}>{t('Close shift')}</button>
          </section>
        </>
      )}

      <section className="card">
        <h2>{t('Past shifts')}</h2>
        {past.length === 0 ? <Empty>{t('Closed shifts show here with any shortage.')}</Empty> : (
          <ul className="list">
            {past.map((s) => (
              <li key={s.id} className="line">
                <span>{dateTime(s.opened_at)} <small className="muted">{t('to {when}', { when: dateTime(s.closed_at!) })}</small>{s.note && <small className="muted"> {s.note}</small>}</span>
                <span className={gap(s) < 0 ? 'bad' : gap(s) > 0 ? 'warn' : 'good'}>
                  {gap(s) === 0 ? t('Right') : gap(s) < 0 ? t('Short {amount}', { amount: naira(-gap(s)) }) : t('Over {amount}', { amount: naira(gap(s)) })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Page>
  );
}
