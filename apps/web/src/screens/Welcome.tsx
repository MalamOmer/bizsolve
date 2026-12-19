import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { db, getMeta, setMeta } from '../lib/db';
import { hashPin, saveSession, type Session } from '../lib/session';
import { Choice, Field } from '../components';

const TYPES: [string, string][] = [
  ['provisions', 'Provisions'],
  ['pharmacy', 'Chemist'],
  ['fashion', 'Fashion'],
  ['phones', 'Phones'],
  ['food', 'Food'],
  ['salon', 'Salon'],
  ['building', 'Building'],
  ['other', 'Other'],
];

export function Welcome({ onReady }: { onReady: (s: Session) => void }) {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('provisions');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = mode === 'register' ? { phone, email, pin, ownerName, businessName, businessType } : { phone, pin };
      const res = await api<Omit<Session, 'pinCheck'>>(`/auth/${mode}`, { body });
      // One phone, one workspace: if this phone held another business's records, clear them first.
      const previous = await getMeta<string | null>('business_id', null);
      if (previous && previous !== res.business.id) await Promise.all(db.tables.map((t) => t.clear()));
      await setMeta('business_id', res.business.id);
      const session = { ...res, pinCheck: await hashPin(pin, res.user.id) };
      saveSession(session);
      onReady(session);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="welcome">
      <img src="/logo.svg" alt="Bizsolve" className="welcome-logo" />
      <p className="tagline">Your shop, sorted.</p>
      <Choice value={mode} options={[['register', 'New account'], ['login', 'I have an account']]} onChange={setMode} />
      <form onSubmit={submit} className="card form">
        {mode === 'register' && (
          <>
            <Field label="Business name">
              <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Aisha Provisions" required />
            </Field>
            <Field label="Your name">
              <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Aisha Bello" required />
            </Field>
            <Field label="What do you sell?">
              <div className="chips">
                {TYPES.map(([v, label]) => (
                  <button type="button" key={v} className={v === businessType ? 'chip on' : 'chip'} onClick={() => setBusinessType(v)}>
                    {label}
                  </button>
                ))}
              </div>
            </Field>
          </>
        )}
        <Field label="Phone number">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0803 123 4567" required />
        </Field>
        {mode === 'register' && (
          <Field label="Email" hint="For receipts, reports and account help. You still log in with your phone number.">
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" autoComplete="email" placeholder="aisha@gmail.com" required />
          </Field>
        )}
        <Field label="4 digit PIN" hint={mode === 'register' ? 'You will use this PIN to open Bizsolve.' : 'Staff: use the phone number and PIN the owner gave you.'}>
          <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" placeholder="••••" required minLength={4} />
        </Field>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'register' ? 'Start using Bizsolve' : 'Log in'}
        </button>
        <small className="muted">You need network once to set up. After that Bizsolve works without network.</small>
      </form>
    </div>
  );
}
