import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Choice, Empty, Field, Page, Stat } from '../components';
import { db, save, type AccountKind, type MoneyMoveKind } from '../lib/db';
import { startOf } from '../lib/dates';
import { balances, cashBook } from '../lib/ledger';
import { fromKobo, naira, toKobo } from '../lib/money';
import { useJournal, useMoneyAccounts } from '../lib/queries';
import { t } from '../lib/i18n';

export const KIND_LABEL: Record<AccountKind, string> = { cash: 'Cash', bank: 'Bank', pos: 'POS', mobile: 'Mobile wallet' };
const KIND_OPTIONS: [AccountKind, string][] = [['cash', 'Cash'], ['bank', 'Bank'], ['pos', 'POS'], ['mobile', 'Wallet']];
const DAY = 24 * 60 * 60 * 1000;

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function midday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}
function time(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });
}
function dayName(ms: number): string {
  return new Date(ms).toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Every place the business keeps money, with what is in each one now. */
export function MoneyHome() {
  const accounts = useMoneyAccounts();
  const journal = useJournal();
  const bal = useMemo(() => (journal ? balances(journal) : new Map<string, number>()), [journal]);
  const total = (accounts ?? []).reduce((a, x) => a + (bal.get(`money:${x.id}`) ?? 0), 0);

  return (
    <Page title="Money" back action={<Link to="/money/account/new" className="btn small primary">+ Account</Link>}>
      <section className="card">
        <Stat label="All your money" value={naira(total)} tone={total < 0 ? 'bad' : undefined} />
        <ul className="list">
          {accounts?.map((a) => {
            const b = bal.get(`money:${a.id}`) ?? 0;
            return (
              <li key={a.id}>
                <Link to={`/money/book/${a.id}`}>
                  <span>
                    {a.name}
                    {a.name.trim().toLowerCase() !== String(KIND_LABEL[a.kind]).toLowerCase() && <small className="muted"> {KIND_LABEL[a.kind]}</small>}
                  </span>
                  <strong className={b < 0 ? 'bad' : ''}>{naira(b)}</strong>
                </Link>
              </li>
            );
          })}
        </ul>
        <Link to="/money/book/all" className="link">{t('Open the cash book')}</Link>
      </section>
      <div className="grid2">
        <Link to="/money/move/transfer" className="btn">{t('Move money')}</Link>
        <Link to="/money/move/owner" className="btn">{t('Owner money')}</Link>
        <Link to="/money/move/other_income" className="btn">{t('Other income')}</Link>
        <Link to="/expenses/new" className="btn">{t('Add expense')}</Link>
      </div>
      {accounts?.some((a) => (bal.get(`money:${a.id}`) ?? 0) < 0) && <p className="muted">{t('A negative balance means more went out than came in. Check for a sale or expense put in the wrong account, or set the opening balance.')}</p>}
    </Page>
  );
}

/** Day by day money in and out, with the balance carried from one day to the next. */
export function CashBookScreen() {
  const { id = 'all' } = useParams();
  const accounts = useMoneyAccounts();
  const journal = useJournal();
  const [day, setDay] = useState(() => startOf('today'));
  const account = accounts?.find((a) => a.id === id);
  const keys = useMemo(
    () => new Set(id === 'all' ? (accounts ?? []).map((a) => `money:${a.id}`) : [`money:${id}`]),
    [accounts, id],
  );
  if (!journal || !accounts) return null;
  const book = cashBook(journal, keys, day, day + DAY);
  // Days are counted from local midnight; adding 36 hours then rounding down handles clock changes.
  const shift = (n: number) => setDay(startOf('today', new Date(day + n * DAY + (n > 0 ? 12 : -12) * 3600_000)));

  return (
    <Page title={account ? account.name : 'Cash book'} back action={account && <Link to={`/money/account/${account.id}`} className="btn small">{t('Edit')}</Link>}>
      <div className="daybar">
        <button className="btn small" onClick={() => shift(-1)} aria-label="Day before">‹</button>
        <strong>{day === startOf('today') ? 'Today' : dayName(day)}</strong>
        <button className="btn small" onClick={() => shift(1)} disabled={day >= startOf('today')} aria-label="Day after">›</button>
      </div>
      <div className="stats">
        <Stat label="Start of day" value={naira(book.opening)} />
        <Stat label="End of day" value={naira(book.closing)} tone={book.closing < 0 ? 'bad' : undefined} />
        <Stat label="Money in" value={naira(book.moneyIn)} tone="good" />
        <Stat label="Money out" value={naira(book.moneyOut)} tone={book.moneyOut ? 'bad' : undefined} />
      </div>
      {book.rows.length === 0 ? (
        <Empty>{t('No money came in or went out on this day.')}</Empty>
      ) : (
        <ul className="list card">
          {book.rows.map((r) => {
            const body = (
              <>
                <span>
                  {r.memo}
                  <small className="muted"> {time(r.at)} · balance {naira(r.balance)}</small>
                </span>
                <strong className={r.moneyIn ? 'good' : 'bad'}>{r.moneyIn ? `+${naira(r.moneyIn)}` : `-${naira(r.moneyOut)}`}</strong>
              </>
            );
            return <li key={r.entryId}>{r.link ? <Link to={r.link}>{body}</Link> : <div className="line">{body}</div>}</li>;
          })}
        </ul>
      )}
    </Page>
  );
}

/** Moving money between accounts, owner money in or out, and income that is not a sale. */
export function MoneyMoveForm() {
  const { kind: route = 'transfer' } = useParams();
  const navigate = useNavigate();
  const accounts = useMoneyAccounts();
  const [ownerWay, setOwnerWay] = useState<'owner_out' | 'owner_in'>('owner_out');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today());
  const [error, setError] = useState('');

  const kind: MoneyMoveKind = route === 'owner' ? ownerWay : route === 'other_income' ? 'other_income' : 'transfer';
  const title = route === 'owner' ? 'Owner money' : route === 'other_income' ? 'Other income' : 'Move money';
  const fromId = from || accounts?.[0]?.id || '';
  const toId = to || accounts?.find((a) => a.id !== fromId)?.id || '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const k = toKobo(amount);
    if (!k) return setError('Enter the amount.');
    if (!fromId) return setError('Add a money account first.');
    if (kind === 'transfer' && (!toId || toId === fromId)) return setError('Choose two different accounts.');
    await save({
      money_moves: [{
        kind, account_id: fromId, to_account_id: kind === 'transfer' ? toId : null, amount: k,
        category: kind === 'other_income' ? category.trim() || 'Other income' : '', note: note.trim(), happened_on: midday(date),
      }],
    });
    navigate('/money', { replace: true });
  }

  const pick = (value: string, set: (v: string) => void, skip?: string) => (
    <div className="chips">
      {accounts?.filter((a) => a.id !== skip).map((a) => (
        <button type="button" key={a.id} className={a.id === value ? 'chip on' : 'chip'} onClick={() => set(a.id)}>{a.name}</button>
      ))}
    </div>
  );

  return (
    <Page title={title} back>
      <form className="card form" onSubmit={submit}>
        {route === 'owner' && (
          <Choice value={ownerWay} onChange={setOwnerWay} options={[['owner_out', 'I took money out'], ['owner_in', 'I put money in']]} />
        )}
        {route === 'other_income' && (
          <Field label="What was it for?" hint="Money that is not from selling, like phone charging, rent from a tenant or a grant.">
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Phone charging" />
          </Field>
        )}
        <Field label={kind === 'transfer' ? 'From' : kind === 'owner_out' ? 'Taken from' : 'Into'}>{pick(fromId, setFrom)}</Field>
        {kind === 'transfer' && <Field label="To">{pick(toId, setTo, fromId)}</Field>}
        <Field label="Amount (₦)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'transfer' ? 'Paid cash into the bank' : ''} /></Field>
        <Field label="Date"><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
        {kind === 'owner_out' && <p className="role-note">{t('Money you take for yourself is not an expense, so it does not lower your profit. It lowers what the business holds.')}</p>}
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save')}</button>
      </form>
    </Page>
  );
}

/** Adds or changes a money account, such as a second bank account or an OPay wallet. */
export function AccountForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = useLiveQuery(() => (id ? db.money_accounts.get(id) : undefined), [id]);
  const [name, setName] = useState<string | null>(null);
  const [kind, setKind] = useState<AccountKind | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState('');
  if (id && !existing) return null;

  const nameV = name ?? existing?.name ?? '';
  const kindV = kind ?? existing?.kind ?? 'bank';
  const openingV = opening ?? (existing ? fromKobo(existing.opening_balance) : '');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ob = openingV.trim() === '' ? 0 : toKobo(openingV.replace(/^-/, ''));
    if (ob === null) return setError('Opening balance is not a correct amount.');
    const signed = openingV.trim().startsWith('-') ? -ob : ob;
    await save({ money_accounts: [{ ...(existing ?? {}), id: existing?.id, name: nameV.trim(), kind: kindV, opening_balance: signed, archived: false }] });
    navigate(id ? `/money/book/${id}` : '/money', { replace: true });
  }

  async function archive() {
    if (!existing || !confirm(`Stop using ${existing.name}? Its past records stay in your books.`)) return;
    await save({ money_accounts: [{ ...existing, archived: true }] });
    navigate('/money', { replace: true });
  }

  return (
    <Page title={id ? 'Edit account' : 'New account'} back>
      <form className="card form" onSubmit={submit}>
        <Field label="Name"><input value={nameV} onChange={(e) => setName(e.target.value)} placeholder="Moniepoint, GTBank, OPay…" required /></Field>
        <Field label="Type"><Choice value={kindV} onChange={setKind} options={KIND_OPTIONS} /></Field>
        <Field label="Opening balance (₦)" hint="What was in this account when you started using Kirgasolve.">
          <input inputMode="decimal" value={openingV} onChange={(e) => setOpening(e.target.value)} placeholder="0" />
        </Field>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save account')}</button>
      </form>
      {existing && <button className="link danger" onClick={archive}>{t('Stop using this account')}</button>}
    </Page>
  );
}

