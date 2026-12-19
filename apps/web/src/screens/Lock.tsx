import { useState } from 'react';
import { hashPin, type Session } from '../lib/session';

/** PIN pad shown when the app opens. Works offline. */
export function Lock({ session, onUnlock, onLogout }: { session: Session; onUnlock: () => void; onLogout: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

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

  return (
    <div className="lock">
      <img src="/logo.svg" alt="Bizsolve" className="welcome-logo" />
      <p>{session.business.name}</p>
      <div className={`pin-dots ${error ? 'shake' : ''}`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={i < pin.length ? 'filled' : ''} />
        ))}
      </div>
      {error && <p className="error">Wrong PIN. Try again.</p>}
      <div className="pinpad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k === '' ? (
            <span key={i} />
          ) : (
            <button key={i} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}>
              {k}
            </button>
          ),
        )}
      </div>
      <button className="link" onClick={onLogout}>
        Not you? Log out
      </button>
    </div>
  );
}
