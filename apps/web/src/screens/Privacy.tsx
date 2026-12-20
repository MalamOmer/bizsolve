import { useState, type FormEvent } from 'react';
import { Field, Page } from '../components';
import { api } from '../lib/api';
import { db, SYNC_TABLES } from '../lib/db';
import { can, loadSession } from '../lib/session';
import { syncNow } from '../lib/sync';

/**
 * The terms and privacy notice, in plain words. Shown at sign up and in the app.
 * The business owner should have a lawyer check it before the public launch.
 */
export function PrivacyNotice() {
  return (
    <div className="notice">
      <h3>What Kirgasolve keeps</h3>
      <p>Your phone number, email, name and business details, and the records you enter: sales, stock, customers, debts, expenses, money and staff.</p>
      <h3>Why</h3>
      <p>To run the app for you, back up your records, keep your phones in step and send you account messages. We do not sell your records or your customers' details, and we do not show you adverts.</p>
      <h3>Where</h3>
      <p>Your records are kept on your phone and on secure cloud servers. Each business can only see its own records.</p>
      <h3>Your customers</h3>
      <p>You are responsible for the customer details you enter. Only add people who know you keep their details, and remove them when they ask.</p>
      <h3>Your rights</h3>
      <p>Under the Nigeria Data Protection Act 2023 you can see, download, correct and delete your records at any time from the Privacy screen in the app. Deleting your business removes everything for good.</p>
      <h3>Terms</h3>
      <p>Kirgasolve helps you keep records; you remain responsible for your business, your taxes and the figures you enter. Paid plans are charged monthly and can be stopped at any time. Records stay yours if you stop paying.</p>
    </div>
  );
}

/** Every record on this phone, as one file the owner can keep. */
async function downloadEverything() {
  await syncNow().catch(() => undefined);
  const out: Record<string, unknown> = { exported_at: new Date().toISOString(), business: loadSession()?.business };
  for (const t of SYNC_TABLES) out[t] = await db[t].toArray();
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kirgasolve-all-records-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Privacy({ onDeleted }: { onDeleted: () => void }) {
  const session = loadSession();
  const owner = can('settings');
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove(e: FormEvent) {
    e.preventDefault();
    if (name.trim().toLowerCase() !== (session?.business.name ?? '').trim().toLowerCase()) return setError('Type the business name exactly as it is shown.');
    setBusy(true);
    setError('');
    try {
      await api('/business', { method: 'DELETE', body: { pin }, token: session?.token });
      await db.delete();
      onDeleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="Privacy and your records" back>
      <section className="card">
        <h2>Your records are yours</h2>
        <p className="muted">Download everything Kirgasolve keeps for your business as one file. Spreadsheet files of each list are on the More screen.</p>
        <button className="btn block" onClick={downloadEverything}>Download all my records</button>
      </section>

      <section className="card">
        <PrivacyNotice />
      </section>

      {owner && (
        <section className="card">
          <h2 className="danger">Delete my business</h2>
          <p className="muted">This deletes every sale, item, customer, expense and staff login for {session?.business.name}, on every phone, for good. Download your records first if you may need them.</p>
          {!confirming ? (
            <button className="btn danger-btn block" onClick={() => setConfirming(true)}>Delete my business</button>
          ) : (
            <form className="form" onSubmit={remove}>
              <Field label={`Type "${session?.business.name}" to confirm`}>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
              </Field>
              <Field label="Your PIN">
                <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" autoComplete="off" required minLength={4} />
              </Field>
              {error && <p className="error">{error}</p>}
              <button className="btn danger-btn" disabled={busy}>{busy ? 'Deleting…' : 'Delete everything for good'}</button>
              <button type="button" className="link" onClick={() => setConfirming(false)}>Keep my business</button>
            </form>
          )}
        </section>
      )}
    </Page>
  );
}
