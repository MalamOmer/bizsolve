import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useNavigate } from 'react-router-dom';
import { useMoneyAccounts, usePendingCount } from './lib/queries';
import { kindsFor } from './lib/ledger';
import { can, has, type Permission } from './lib/session';
import { FEATURE_LABEL, planFor, type Feature } from './lib/plans';
import { naira } from './lib/money';

/**
 * Shows a screen only to roles that may use it, and sends everyone else home.
 * With a feature, a plan without it shows which plan opens the screen.
 */
export function Need({ permission, feature, children }: { permission: Permission; feature?: Feature; children: ReactNode }) {
  if (!can(permission)) return <Navigate to="/" replace />;
  if (feature && !has(feature)) return <Locked feature={feature} />;
  return <>{children}</>;
}

/** A screen the business's plan does not include yet. */
export function Locked({ feature }: { feature: Feature }) {
  const plan = planFor(feature);
  return (
    <Page title={FEATURE_LABEL[feature]} back>
      <section className="card center">
        <h2>This is part of {plan.name}</h2>
        <p>{plan.name} is {naira(plan.price)} a month and keeps everything you have recorded.</p>
        <Link to="/plan" className="btn primary block">See the plans</Link>
      </section>
    </Page>
  );
}

const paths: Record<string, string> = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  sell: 'M4 5h2l2 10h10l2-7H7M10 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  stock: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10',
  debts: 'M16 11a4 4 0 1 0-8 0M4 21a8 8 0 0 1 16 0M12 7V3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  back: 'M15 18l-6-6 6-6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14',
  print: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z',
  cloud: 'M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
};

export function Icon({ name, size = 24 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  );
}

export function Page({ title, back, action, children }: { title: string; back?: boolean; action?: ReactNode; children: ReactNode }) {
  const navigate = useNavigate();
  const pending = usePendingCount();
  return (
    <div className="page">
      <header className="topbar">
        {back && (
          <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Back">
            <Icon name="back" />
          </button>
        )}
        <h1>{title}</h1>
        <span className={`sync-dot ${pending ? 'pending' : ''}`} title={pending ? `${pending} changes waiting to sync` : 'All saved to cloud'}>
          <Icon name="cloud" size={18} />
          {pending ? pending : ''}
        </span>
        {action}
      </header>
      <main className="content">{children}</main>
    </div>
  );
}

export function BottomNav() {
  const all: [string, keyof typeof paths, string, Permission?][] = [
    ['/', 'home', 'Home'],
    ['/sell', 'sell', 'Sell', 'sell'],
    ['/stock', 'stock', 'Stock'],
    ['/debts', 'debts', 'Debts', 'debts'],
    ['/more', 'more', 'More'],
  ];
  const tabs = all.filter(([, , , p]) => !p || can(p));
  return (
    <nav className="bottomnav">
      {tabs.map(([to, icon, label]) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
          <Icon name={icon} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' | 'warn' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Choice<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="choice">
      {options.map(([v, label]) => (
        <button type="button" key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/**
 * Asks which account money went into or out of, only when the business has more than one
 * account for that payment method (for example two banks). Otherwise it shows nothing.
 */
export function AccountPicker({ method, value, onChange }: { method: string; value: string | null; onChange: (id: string | null) => void }) {
  const accounts = useMoneyAccounts();
  const options = (accounts ?? []).filter((a) => kindsFor(method).includes(a.kind));
  if (options.length < 2) return null;
  const current = value ?? options[0]!.id;
  return (
    <Field label={method === 'pos' ? 'Which POS?' : method === 'cash' ? 'Which cash box?' : 'Which account?'}>
      <div className="chips">
        {options.map((a) => (
          <button type="button" key={a.id} className={a.id === current ? 'chip on' : 'chip'} onClick={() => onChange(a.id)}>
            {a.name}
          </button>
        ))}
      </div>
    </Field>
  );
}

/**
 * Scans a barcode with the phone camera and returns its number.
 * Uses the browser's own barcode reader (Chrome on Android has one). Where there is none, it says so,
 * and the code can still be typed.
 */
export function ScanButton({ onCode, label = 'Scan' }: { onCode: (code: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | undefined;
    let stopped = false;
    let timer: number | undefined;
    const Detector = (window as any).BarcodeDetector;
    (async () => {
      if (!Detector || !navigator.mediaDevices?.getUserMedia) {
        setNote("This phone's browser cannot scan barcodes. Type the code instead.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      } catch {
        setNote('Allow the camera to scan, or type the code instead.');
        return;
      }
      if (stopped || !video.current) return;
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      const detector = new Detector();
      const look = async () => {
        if (stopped || !video.current) return;
        try {
          const found = await detector.detect(video.current);
          if (found[0]?.rawValue) {
            onCode(String(found[0].rawValue));
            setOpen(false);
            return;
          }
        } catch { /* try again on the next frame */ }
        timer = window.setTimeout(look, 250);
      };
      look();
    })();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  return (
    <>
      <button type="button" className="btn small" onClick={() => { setNote(''); setOpen(true); }}>{label}</button>
      {open && (
        <div className="scanner" role="dialog" aria-label="Scan a barcode">
          {note ? <p>{note}</p> : <video ref={video} playsInline muted />}
          {!note && <p>Point the camera at the barcode.</p>}
          <button type="button" className="btn" onClick={() => setOpen(false)}>Close</button>
        </div>
      )}
    </>
  );
}

/**
 * A simple bar chart for money over time. Bars only, with the highest value written above the chart
 * and a few labels along the bottom so they do not crowd on a small phone.
 */
export function BarChart({ values, labels, format }: { values: number[]; labels: string[]; format: (v: number) => string }) {
  const max = Math.max(0, ...values);
  if (values.length === 0) return null;
  const every = Math.ceil(values.length / 8);
  const peak = values.indexOf(max);
  return (
    <figure className="chart" aria-label={`Sales over time. Highest: ${format(max)} at ${labels[peak] ?? ''}.`}>
      <div className="chart-bars">
        {values.map((v, i) => (
          <div key={i} className="chart-col" title={`${labels[i]}: ${format(v)}`}>
            <span className={`chart-bar ${v < 0 ? 'neg' : ''} ${i === peak && max > 0 ? 'peak' : ''}`} style={{ height: max > 0 ? `${Math.max(v > 0 ? 3 : 0, (Math.max(v, 0) / max) * 100)}%` : '0%' }} />
          </div>
        ))}
      </div>
      <div className="chart-axis" aria-hidden>
        {labels.map((l, i) => (
          <span key={i}>{i % every === 0 ? l : ''}</span>
        ))}
      </div>
      <figcaption className="muted">{max > 0 ? `Best: ${labels[peak]}, ${format(max)}` : 'No sales in this period yet.'}</figcaption>
    </figure>
  );
}
