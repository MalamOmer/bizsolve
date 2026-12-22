import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Field, Icon, Page } from '../components';
import { api } from '../lib/api';
import { announceSwitch, currentPhone, enterBusiness, loginTo, sendBeforeSwitch, type ShopChoice } from '../lib/device';
import { loadSession, ROLE_LABEL, type Role, type Session } from '../lib/session';
import { t } from '../lib/i18n';

/** The shops on this phone number: move between them, or open another one with the same PIN. */
export function Shops() {
  const navigate = useNavigate();
  const session = loadSession();
  const [shops, setShops] = useState<ShopChoice[] | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<ShopChoice | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ shops: ShopChoice[] }>('/auth/shops', { token: session?.token })
      .then((r) => setShops(r.shops))
      .catch((e) => setError(t((e as Error).message)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function go() {
    setError('');
    if (pin.length !== 4) return setError(t('Enter your 4 digit PIN.'));
    setBusy(true);
    try {
      const waiting = await sendBeforeSwitch();
      if (waiting) return setError(t(waiting));
      if (adding) {
        if (!name.trim()) return setError(t('Enter the shop name.'));
        // Check the PIN first, so the new shop opens with the same PIN.
        await loginTo(currentPhone(), pin, session!.business.id);
        const res = await api<Omit<Session, 'pinCheck'>>('/auth/shops', { body: { businessName: name.trim(), businessType: session?.business.business_type ?? 'shop' }, token: loadSession()?.token });
        await enterBusiness(res, pin);
      } else if (picked) {
        await loginTo(currentPhone(), pin, picked.business_id);
      }
      announceSwitch();
      navigate('/', { replace: true });
    } catch (e) {
      setError(t((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  const asking = adding || picked;
  return (
    <Page title="Your shops" back layout="narrow">
      <p className="muted">{t('One phone number and PIN can own several shops. Each shop keeps its own records, staff and plan.')}</p>
      {shops === null && !error && <p className="muted">{t('Loading…')}</p>}
      {shops && (
        <ul className="list card tight settings">
          {shops.map((s) => (
            <li key={s.business_id}>
              <button type="button" className="row-btn" disabled={s.current} onClick={() => { setPicked(s); setAdding(false); setPin(''); }}>
                <span className="shop-mark">{s.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')}</span>
                <span className="grow stack">
                  <strong>{s.name}</strong>
                  <small className="muted">{t(ROLE_LABEL[s.role as Role] ?? 'Staff')}</small>
                </span>
                {s.current ? <span className="good">{t('Open now')}</span> : <Icon name="chev" size={18} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {session?.user.role === 'owner' && !adding && (
        <button className="btn block" onClick={() => { setAdding(true); setPicked(null); setPin(''); }}><Icon name="plus" size={18} />{t('Open another shop')}</button>
      )}
      {asking && (
        <section className="card">
          <h2>{adding ? t('New shop') : t('Move to {name}', { name: picked!.name })}</h2>
          {adding && (
            <Field label="Shop name">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Aisha Provisions, Kofar Kaura" />
            </Field>
          )}
          <Field label="Your PIN" hint="Everything not yet sent from this shop is sent first.">
            <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" placeholder="••••" />
          </Field>
          {error && <p className="error">{error}</p>}
          <button className="btn primary block" onClick={go} disabled={busy}>{t(busy ? 'Please wait…' : adding ? 'Open the new shop' : 'Move to this shop')}</button>
        </section>
      )}
      {!asking && error && <p className="error">{error}</p>}
    </Page>
  );
}

/** Another person on the same shared phone or tablet logs in with their own phone number and PIN. */
export function SwitchPerson({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setError('');
    setBusy(true);
    try {
      const waiting = await sendBeforeSwitch();
      if (waiting) return setError(t(waiting));
      const r = await loginTo(phone, pin, loadSession()?.business.id);
      if (!r.session) return setError(t('That person is not part of this shop.'));
      onDone();
    } catch (e) {
      setError(t((e as Error).message));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card form">
      <h2>{t('Switch person')}</h2>
      <Field label="Phone number">
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0803 123 4567" />
      </Field>
      <Field label="4 digit PIN">
        <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" placeholder="••••" />
      </Field>
      {error && <p className="error">{error}</p>}
      <button className="btn primary block" onClick={go} disabled={busy}>{t(busy ? 'Please wait…' : 'Log in')}</button>
      <button className="link center" onClick={onCancel}>{t('Back')}</button>
    </div>
  );
}
