import { useEffect, useState } from 'react';
import { hashPin, type Session } from '../lib/session';
import { Icon } from '../components';
import { t } from '../lib/i18n';
import { bioOn, bioUnlock } from '../lib/biometric';
import { SwitchPerson } from './Shops';

/** PIN pad shown when the app opens. Works offline. */
export function Lock({ session, onUnlock, onLogout, onSwitched }: { session: Session; onUnlock: () => void; onLogout: () => void; onSwitched: () => void }) {
  const [pin, setPin] = useState('');
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState(false);
  const bio = bioOn(session.user.id);

  async function finger() {
    if (await bioUnlock(session.user.id)) onUnlock();
  }
  // Offer the fingerprint straight away where the browser allows it; the button stays as a fallback.
  useEffect(() => { if (bio) void finger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // On a computer the PIN can be typed on the keyboard as well as tapped.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (switching) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) void press(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  async function press(d: string) {
    const next = (pin + d).slice(0, 4);
    setPin(next);
    setError(false);
    if (next.length === 4) {
      if ((await hashPin(next, session.user.id)) === session.pinCheck) onUnlock();
      else {
        setError(true);
        setPin('');
      }
    }
  }

  if (switching) {
    return (
      <div className="lock">
        <img src="/logo.svg" alt="Kirgasolve" className="welcome-logo" />
        <SwitchPerson onDone={onSwitched} onCancel={() => setSwitching(false)} />
      </div>
    );
  }

  return (
    <div className="lock">
      <img src="/logo.svg" alt="Kirgasolve" className="welcome-logo" />
      <h1>{session.user.name ? t('Welcome back, {name}', { name: session.user.name.split(' ')[0]! }) : t('Welcome back')}</h1>
      <p className="muted center">{t('Enter your PIN to open {name}', { name: session.business.name })}</p>
      <div className={`pin-dots ${error ? 'shake' : ''}`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={i < pin.length ? 'filled' : ''} />
        ))}
      </div>
      {error && <p className="error">{t('Wrong PIN. Try again.')}</p>}
      <div className="pinpad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k === '' ? (
            bio ? <button key={i} className="key-back" aria-label={t('Use fingerprint')} onClick={finger}><Icon name="finger" size={28} /></button> : <span key={i} />
          ) : (
            <button key={i} className={k === '⌫' ? 'key-back' : ''} aria-label={k === '⌫' ? t('Delete') : k} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}>
              {k === '⌫' ? <Icon name="backspace" size={26} /> : k}
            </button>
          ),
        )}
      </div>
      <button className="link center" onClick={() => setSwitching(true)}>
        {t('Someone else on this phone? Switch person')}
      </button>
      <button className="link center" onClick={onLogout}>
        {t('Not you? Log out')}
      </button>
    </div>
  );
}
