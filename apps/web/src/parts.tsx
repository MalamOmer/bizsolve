import { useEffect, useState, type ReactNode } from 'react';
import { api } from './lib/api';
import { loadSession } from './lib/session';
import { Icon } from './components';
import { t } from './lib/i18n';

/** A sheet that slides over the screen, for a short question. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t(title)} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t(title)}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}><Icon name="x" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface Approval { approval: string; by: { id: string; name: string } }

/**
 * A manager or the owner types their PIN on this phone to allow a cashier's discount, cancel or return.
 * Needs network: the server signs the yes so it cannot be faked on the phone.
 */
export function ApprovalSheet({ reason, onApproved, onClose }: { reason: string; onApproved: (a: Approval) => void; onClose: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function check() {
    setError('');
    if (pin.length !== 4) return setError(t('Enter the 4 digit PIN.'));
    setBusy(true);
    try {
      const a = await api<Approval>('/approve', { body: { pin, reason }, token: loadSession()?.token });
      onApproved(a);
    } catch (e) {
      setError(t((e as Error).message));
      setPin('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title="A manager needs to allow this" onClose={onClose}>
      <p className="muted">{t(reason)}</p>
      <p className="muted">{t('Hand the phone to the owner or a manager to type their PIN.')}</p>
      <input className="pin-input" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} onKeyDown={(e) => { if (e.key === 'Enter') void check(); }}
        inputMode="numeric" type="password" placeholder="••••" autoFocus aria-label={t('Manager PIN')} />
      {error && <p className="error">{error}</p>}
      <button className="btn primary block" onClick={check} disabled={busy}>{t(busy ? 'Checking…' : 'Allow')}</button>
    </Sheet>
  );
}

/** A simple yes for a cashier's action: asks for approval only when the role needs it. */
export function useApproval() {
  const [ask, setAsk] = useState<{ reason: string; resolve: (a: Approval | null) => void } | null>(null);
  const request = (reason: string) => new Promise<Approval | null>((resolve) => setAsk({ reason, resolve }));
  const sheet = ask ? (
    <ApprovalSheet reason={ask.reason} onApproved={(a) => { ask.resolve(a); setAsk(null); }} onClose={() => { ask.resolve(null); setAsk(null); }} />
  ) : null;
  return { request, sheet };
}

/** A small Code 128 barcode as SVG, for labels on items that have no barcode. */
export function Barcode({ value, height = 48 }: { value: string; height?: number }) {
  const bars = code128(value);
  const width = bars.reduce((a, b) => a + b, 0);
  let x = 0;
  const rects: ReactNode[] = [];
  bars.forEach((w, i) => {
    if (i % 2 === 0) rects.push(<rect key={i} x={x} y={0} width={w} height={height} />);
    x += w;
  });
  return (
    <svg className="barcode" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={value}>
      <g fill="#000">{rects}</g>
    </svg>
  );
}

/** Code 128 set B widths, with quiet zones. Each symbol is 6 alternating bar and space widths (stop has 7). */
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
export function code128(text: string): number[] {
  const codes = [104];
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    codes.push(c >= 32 && c <= 126 ? c - 32 : 0);
  }
  let sum = codes[0]!;
  for (let i = 1; i < codes.length; i++) sum += codes[i]! * i;
  codes.push(sum % 103, 106);
  const widths: number[] = [10];
  for (const c of codes) for (const d of PATTERNS[c]!) widths.push(Number(d));
  widths.push(10);
  // Quiet zones are spaces: start with a zero-width bar so the pattern starts on a space.
  return [0, ...widths];
}
