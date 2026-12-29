import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { type Session } from '../lib/session';
import { enterBusiness, type ShopChoice } from '../lib/device';
import { Choice, Field, Icon } from '../components';
import { PrivacyNotice } from './Privacy';
import { getLang, LANGS, setLang, t } from '../lib/i18n';
import { COMPANY } from '../lib/company';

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
  const [mode, setMode] = useState<'register' | 'login' | 'reset'>('register');
  // With texts switched on, the server checks the phone number with a code, and a forgotten PIN can be reset.
  const [codes, setCodes] = useState(false);
  const [code, setCode] = useState('');
  const [codeNote, setCodeNote] = useState('');
  const [sending, setSending] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('provisions');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  // One phone number can own or work in several shops: the server asks which one.
  const [choices, setChoices] = useState<ShopChoice[] | null>(null);

  useEffect(() => {
    api<{ codes: boolean }>('/auth/options').then((o) => setCodes(o.codes)).catch(() => setCodes(false));
  }, []);

  async function sendCode() {
    setError('');
    setCodeNote('');
    if (!phone.trim()) return setError(t('Enter your phone number first.'));
    setSending(true);
    try {
      await api('/auth/code', { body: { phone, purpose: mode === 'reset' ? 'pin' : 'signup' } });
      setCodeNote(t('We texted a 6 digit code to {phone}. It works for 10 minutes.', { phone }));
    } catch (err) {
      setError(t((err as Error).message));
    } finally {
      setSending(false);
    }
  }

  function switchMode(m: 'register' | 'login' | 'reset') {
    setMode(m);
    setError('');
    setCode('');
    setCodeNote('');
  }

  async function submit(e: FormEvent | null, businessId?: string) {
    e?.preventDefault();
    setError('');
    if (mode === 'register' && !agreed) return setError(t('Tick the box to agree to the terms and privacy notice.'));
    setBusy(true);
    try {
      const body =
        mode === 'register' ? { phone, email, pin, ownerName, businessName, businessType, agreed, ...(codes ? { code } : {}) }
        : mode === 'reset' ? { phone, pin, code }
        : { phone, pin, ...(businessId ? { business_id: businessId } : {}) };
      const res = await api<Omit<Session, 'pinCheck'> & { choose?: ShopChoice[] }>(mode === 'reset' ? '/auth/pin/reset' : `/auth/${mode}`, { body });
      if (res.choose) {
        setChoices(res.choose);
        return;
      }
      // One phone, one workspace: if this phone held another business's records, they are cleared first.
      onReady(await enterBusiness(res, pin));
    } catch (err) {
      setError(t((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="welcome">
      <div className="welcome-side">
        <img src="/logo.svg" alt="Kirgasolve" className="welcome-logo" />
        <h1 className="welcome-head">{t('Run your shop from one simple app')}</h1>
        <p className="tagline">{t('Sales, stock, debts and profit in one simple app. Works without network.')}</p>
        <ul className="welcome-points">
          <li><Icon name="check" size={18} />{t('Record a sale in seconds and share the receipt.')}</li>
          <li><Icon name="check" size={18} />{t('Know what is on your shelf and what is running low.')}</li>
          <li><Icon name="check" size={18} />{t('Keep your debt book and remind customers to pay.')}</li>
          <li><Icon name="check" size={18} />{t('See your profit every day, on your phone or computer.')}</li>
        </ul>
      </div>
      <div className="welcome-main">
      <div className="lang-pick" role="group" aria-label={t('Language')}>
        {LANGS.map(([l, name]) => (
          <button type="button" key={l} className={l === getLang() ? 'on' : ''} onClick={() => l !== getLang() && setLang(l)}>{name}</button>
        ))}
      </div>
      <Choice value={mode === 'reset' ? 'login' : mode} options={[['register', 'New account'], ['login', 'I have an account']]} onChange={switchMode} />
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
                    {t(label)}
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
        {codes && mode !== 'login' && (
          <Field label="Code from the text message">
            <div className="row">
              <input className="grow" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" required minLength={6} />
              <button type="button" className="btn" onClick={sendCode} disabled={sending}>{t(sending ? 'Sending…' : codeNote ? 'Send again' : 'Send code')}</button>
            </div>
          </Field>
        )}
        {codeNote && <p className="muted">{codeNote}</p>}
        <Field
          label={mode === 'reset' ? 'New 4 digit PIN' : '4 digit PIN'}
          hint={mode === 'register' ? 'You will use this PIN to open Kirgasolve.' : mode === 'reset' ? 'Your old PIN stops working.' : 'Staff: use the phone number and PIN the owner gave you.'}
        >
          <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" placeholder="••••" required minLength={4} />
        </Field>
        {mode === 'login' && codes && (
          <button type="button" className="link" onClick={() => switchMode('reset')}>{t('Forgot your PIN?')}</button>
        )}
        {mode === 'reset' && (
          <button type="button" className="link" onClick={() => switchMode('login')}>{t('Back to log in')}</button>
        )}
        {mode === 'register' && (
          <>
            <label className="check">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>{t('I agree to the Kirgasolve terms and privacy notice.')} <button type="button" className="link" onClick={() => setShowTerms(!showTerms)}>{t(showTerms ? 'Hide' : 'Read them')}</button></span>
            </label>
            {showTerms && <PrivacyNotice />}
          </>
        )}
        {choices && (
          <div className="stack">
            <p>{t('Which shop do you want to open?')}</p>
            {choices.map((c) => (
              <button type="button" key={c.business_id} className="btn block" disabled={busy} onClick={() => submit(null, c.business_id)}>{c.name}</button>
            ))}
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn primary big" disabled={busy}>
          {t(busy ? 'Please wait…' : mode === 'register' ? 'Start using Kirgasolve' : mode === 'reset' ? 'Set PIN and log in' : 'Log in')}
        </button>
        <small className="muted">{t('You need network once to set up. After that Kirgasolve works without network.')}</small>
      </form>
      </div>
      <footer className="welcome-foot">
        {COMPANY.legalName && <p>{t('Kirgasolve is a product of {name}.', { name: COMPANY.legalName })}</p>}
        {COMPANY.address && <p>{COMPANY.address}</p>}
        {(COMPANY.email || COMPANY.phone) && (
          <p>
            {t('Contact us:')}{' '}
            {COMPANY.email && <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>}
            {COMPANY.email && COMPANY.phone && ', '}
            {COMPANY.phone && <a href={`tel:${COMPANY.phone.replace(/\s/g, '')}`}>{COMPANY.phone}</a>}
          </p>
        )}
        <p>© {new Date().getFullYear()} Kirgasolve</p>
      </footer>
    </div>
  );
}
