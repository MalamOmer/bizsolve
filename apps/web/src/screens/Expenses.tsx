import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountPicker, Choice, Empty, Field, Page, Stat } from '../components';
import { db, remove, save, type PayMethod } from '../lib/db';
import { shortDate, startOf } from '../lib/dates';
import { naira, toKobo } from '../lib/money';
import { MAX_RECEIPT_PHOTO, shrinkImage } from '../lib/images';
import { t } from '../lib/i18n';

export const CATEGORIES = ['Rent', 'Transport', 'Fuel / generator', 'Electricity', 'Salary', 'Levies and tax', 'Repairs', 'Data and airtime', 'Food', 'Other'];

export function ExpenseList() {
  const from = startOf('month');
  const expenses = useLiveQuery(() => db.expenses.where('spent_on').aboveOrEqual(from).filter((x) => !x.deleted).reverse().sortBy('spent_on'), [from]);
  const total = (expenses ?? []).reduce((a, x) => a + x.amount, 0);
  const [viewing, setViewing] = useState<string | null>(null);
  return (
    <Page title="Expenses" back action={<Link to="/expenses/new" className="btn small primary">+ Expense</Link>}>
      <Stat label="Spent this month" value={naira(total)} />
      {expenses?.length === 0 && <Empty>{t('Record what you spend so your profit is true.')}</Empty>}
      <ul className="list card">
        {expenses?.map((x) => (
          <li key={x.id} className="line">
            <span>
              {shortDate(x.spent_on)} {x.category}
              {x.note && <small className="muted"> {x.note}</small>}
            </span>
            <span>
              {x.photo && (
                <button className="thumb" onClick={() => setViewing(x.photo!)} aria-label="See the receipt photo">
                  <img src={x.photo} alt="" />
                </button>
              )}
              <strong>{naira(x.amount)}</strong>{' '}
              <button className="link danger" onClick={() => remove('expenses', x.id)}>{t('Delete')}</button>
            </span>
          </li>
        ))}
      </ul>
      {viewing && (
        <div className="viewer" role="dialog" aria-label="Receipt photo" onClick={() => setViewing(null)}>
          <img src={viewing} alt="Receipt" />
          <button className="btn">{t('Close')}</button>
        </div>
      )}
    </Page>
  );
}

export function ExpenseForm() {
  const navigate = useNavigate();
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      setPhoto(await shrinkImage(file, { sizes: [1000, 800, 600], maxChars: MAX_RECEIPT_PHOTO, photo: true }));
      setError('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const k = toKobo(amount);
    if (!k) return setError('Enter the amount.');
    const [y, m, d] = date.split('-').map(Number);
    await save({ expenses: [{ category, amount: k, method, account_id: accountId, note: note.trim(), spent_on: new Date(y, m - 1, d, 12).getTime(), photo }] });
    navigate('/expenses', { replace: true });
  }

  return (
    <Page title="New expense" back>
      <form className="card form" onSubmit={submit}>
        <Field label="What for?">
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button type="button" key={c} className={c === category ? 'chip on' : 'chip'} onClick={() => setCategory(c)}>{c}</button>
            ))}
          </div>
        </Field>
        <Field label="Amount (₦)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
        <Choice value={method} onChange={(m) => { setMethod(m); setAccountId(null); }} options={[['cash', 'Cash'], ['transfer', 'Transfer'], ['pos', 'POS']]} />
        <AccountPicker method={method} value={accountId} onChange={setAccountId} />
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="photo-pick">
          {photo && <img src={photo} alt="Receipt" />}
          <label className="btn">
            {busy ? 'Getting the photo…' : photo ? 'Change photo' : 'Add photo of receipt'}
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
          {photo && <button type="button" className="link danger" onClick={() => setPhoto(null)}>{t('Remove')}</button>}
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big">{t('Save expense')}</button>
      </form>
    </Page>
  );
}
