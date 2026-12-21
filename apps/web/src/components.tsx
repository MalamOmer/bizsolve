import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useMoneyAccounts, usePendingCount } from './lib/queries';
import { syncNow } from './lib/sync';
import { kindsFor } from './lib/ledger';
import { can, has, loadSession, planId, ROLE_LABEL, type Permission, type Role } from './lib/session';
import { FEATURE_LABEL, planFor, planOf, type Feature } from './lib/plans';
import { naira } from './lib/money';
import { t } from './lib/i18n';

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
      <section className="locked">
        <span className="locked-icon"><Icon name="lock" size={26} /></span>
        <h2>{t('{feature} is on {plan}', { feature: FEATURE_LABEL[feature], plan: plan.name })}</h2>
        <p className="muted">{t('Everything you have recorded stays safe. Move up when you are ready and this opens straight away.')}</p>
        <p className="locked-price"><strong>{t('{price} a month', { price: naira(plan.price) })}</strong></p>
        <Link to="/plan" className="btn primary block">{t('See plans')}</Link>
      </section>
    </Page>
  );
}

/** Line icons from the Kirgasolve design: 24px grid, 1.8 stroke, round ends. */
const paths = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  sell: 'M5 7h14l-1.2 13H6.2zM9 7V6a3 3 0 0 1 6 0v1',
  box: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  book: 'M5 4h11a3 3 0 0 1 3 3v14H8a3 3 0 0 1-3-3zM5 18a3 3 0 0 1 3-3h11M9 8h6',
  more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  wallet: 'M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2h11v3M16 14h.01',
  cash: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01',
  bank: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  chart: 'M5 20V11M12 20V5M19 20v-6M3 20h18',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M22 21a6 6 0 0 0-4-5.6',
  truck: 'M2 6h12v10H2zM14 10h4l3 3v3h-7M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  file: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6',
  tag: 'M3 12V3h9l9 9-9 9zM8 8h.01',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13a7.6 7.6 0 0 0 0-2l2-1.5-2-3.5-2.4 1a7 7 0 0 0-1.7-1L15 3h-4l-.3 2.9a7 7 0 0 0-1.7 1l-2.4-1-2 3.5 2 1.5a7.6 7.6 0 0 0 0 2l-2 1.5 2 3.5 2.4-1a7 7 0 0 0 1.7 1L11 21h4l.3-2.9a7 7 0 0 0 1.7-1l2.4 1 2-3.5z',
  share: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6',
  print: 'M7 8V3h10v5M6 17H4v-8h16v8h-2M7 14h10v7H7z',
  whatsapp: 'M4 20l1.4-4.2A8 8 0 1 1 8.4 18.7zM9 9.5c0 3 2.5 5.5 5.5 5.5',
  sync: 'M20 12a8 8 0 0 1-14.5 4.7M4 12a8 8 0 0 1 14.5-4.7M18.5 3v4.3h-4.3M5.5 21v-4.3h4.3',
  offline: 'M7 18a5 5 0 1 1 .8-9.9M11 6.2A6 6 0 0 1 19.5 10 4 4 0 0 1 20 17.6M3 3l18 18',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9M12 3c-2.5 2.6-3.8 5.6-3.8 9s1.3 6.4 3.8 9',
  alert: 'M12 4 2 20h20zM12 10v4M12 17v.01',
  check: 'M5 12.5l4.5 4.5L19 7',
  x: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  chev: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  up: 'M7 17 17 7M9 7h8v8',
  dn: 'M17 7 7 17M15 17H7V9',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  filter: 'M4 6h16M7 12h10M10 18h4',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  backspace: 'M8 5h12v14H8l-6-7zM12 9l5 6M17 9l-5 6',
  finger: 'M7 11a5 5 0 0 1 10 0v2M12 11v4c0 2.5-1 4.5-2.5 6M9.5 13.5c0 3-.8 5-2 6.5M14.5 13c0 3.5-.5 6-1.5 8M4.5 9a8 8 0 0 1 15 0M17 15.5c0 1.5-.2 3-.6 4.5',
  // Older names still used by some screens.
  stock: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  debts: 'M5 4h11a3 3 0 0 1 3 3v14H8a3 3 0 0 1-3-3zM5 18a3 3 0 0 1 3-3h11M9 8h6',
  cloud: 'M20 12a8 8 0 0 1-14.5 4.7M4 12a8 8 0 0 1 14.5-4.7M18.5 3v4.3h-4.3M5.5 21v-4.3h4.3',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="icon">
      <path d={paths[name]} />
    </svg>
  );
}

/** Shows whether every change has reached the cloud, and syncs now when tapped. */
export function SyncButton() {
  const pending = usePendingCount();
  const [busy, setBusy] = useState(false);
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const label = offline ? t('No network. Changes are saved on this phone.') : pending ? t('{n} changes waiting to sync. Tap to sync now.', { n: pending }) : t('All changes saved and synced');
  return (
    <button type="button" className={`head-btn ${pending ? 'pending' : ''} ${busy ? 'busy' : ''}`} aria-label={label} title={label}
      onClick={async () => { setBusy(true); await syncNow().catch(() => undefined); setBusy(false); }}>
      <Icon name={offline ? 'offline' : 'sync'} size={20} />
      {pending ? <span className="head-count">{pending}</span> : null}
    </button>
  );
}

/** Pages the side menu opens. On a computer their back button is hidden, because the menu is always there. */
const MENU_PAGES = ['/', '/sell', '/stock', '/debts', '/expenses', '/money', '/reports', '/invoices', '/suppliers', '/staff', '/more'];

/**
 * One page. Every page shares the same width and edges on a computer.
 * layout 'narrow' keeps a reading column (alerts, settings), 'columns' flows cards into two columns (reports).
 */
export function Page({ title, caption, back, action, children, wide, layout }: { title: string; caption?: string; back?: boolean; action?: ReactNode; children: ReactNode; wide?: boolean; layout?: 'narrow' | 'columns' }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const menuPage = MENU_PAGES.includes(pathname);
  return (
    <div className={['page', wide ? 'wide' : '', layout ?? ''].filter(Boolean).join(' ')}>
      <header className="pagehead">
        {back && (
          <button className={`head-btn${menuPage ? ' menu-back' : ''}`} onClick={() => navigate(-1)} aria-label={t('Back')}>
            <Icon name="back" size={20} />
          </button>
        )}
        {caption ? (
          <div className="titles"><small>{caption}</small><h1>{t(title)}</h1></div>
        ) : (
          <h1>{t(title)}</h1>
        )}
        <SyncButton />
        {action}
      </header>
      <main className="content">{children}</main>
    </div>
  );
}

type NavItem = [to: string, icon: IconName, label: string, permission?: Permission];

/** The five tabs at the bottom of the phone screen. */
export function BottomNav() {
  const all: NavItem[] = [
    ['/', 'home', 'Today'],
    ['/sell', 'sell', 'Sell', 'sell'],
    ['/stock', 'box', 'Stock'],
    ['/debts', 'book', 'Debts', 'debts'],
    ['/more', 'more', 'More'],
  ];
  const tabs = all.filter(([, , , p]) => !p || can(p));
  return (
    <nav className="bottomnav" aria-label="Main">
      {tabs.map(([to, icon, label]) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
          <span className="pill"><Icon name={icon} size={22} /></span>
          <span>{t(label)}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'B';
}

/** The left side menu on a computer or a wide tablet. Phones use the bottom tabs instead. */
export function Sidebar() {
  const session = loadSession();
  const pending = usePendingCount();
  const plan = planOf(planId(session));
  const daily: NavItem[] = [
    ['/', 'home', 'Today'],
    ['/sell', 'sell', 'Sell', 'sell'],
    ['/stock', 'box', 'Products and stock'],
    ['/debts', 'book', 'Customers and debts', 'debts'],
    ['/expenses', 'wallet', 'Expenses', 'expenses'],
  ];
  const business: NavItem[] = [
    ['/money', 'bank', 'Money', 'money'],
    ['/reports', 'chart', 'Reports', 'reports'],
    ['/invoices', 'file', 'Invoices', 'invoices'],
    ['/suppliers', 'truck', 'Suppliers', 'suppliers'],
    ['/staff', 'users', 'Staff', 'staff'],
    ['/more', 'gear', 'Settings'],
  ];
  const link = ([to, icon, label]: NavItem) => (
    <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
      <Icon name={icon} size={20} />
      {t(label)}
    </NavLink>
  );
  const allowed = (items: NavItem[]) => items.filter(([, , , p]) => !p || can(p));
  const role = session ? t(ROLE_LABEL[session.user.role as Role] ?? 'Staff') : '';
  return (
    <aside className="sidebar">
      <Link to="/" className="sidebar-logo"><img src="/logo.svg" alt="Kirgasolve" /></Link>
      <Link to={can('settings') ? '/business' : '/more'} className="shopcard">
        <span className="shop-mark">{initials(session?.business.name ?? '')}</span>
        <span className="grow">
          <strong>{session?.business.name}</strong>
          <small>{[session?.user.name, role].filter(Boolean).join(', ')}</small>
        </span>
      </Link>
      <nav aria-label="Main">
        {allowed(daily).map(link)}
        <span className="sidebar-group">{t('Business')}</span>
        {allowed(business).map(link)}
      </nav>
      <div className="sidebar-foot">
        <span className={`sync-line ${pending ? 'pending' : ''}`}>
          <span className="dot" />
          {pending ? t('{n} changes waiting to sync', { n: pending }) : t('All changes saved and synced')}
        </span>
        <Link to="/plan" className="plancard">
          <small>{t('Your plan')}</small>
          <strong>{plan.name}</strong>
          <small>{plan.price ? t('{price} a month', { price: naira(plan.price) }) : t('Free for every business')}</small>
        </Link>
      </div>
    </aside>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' | 'warn' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="stat-label">{t(label)}</span>
      <strong className="stat-value">{value}</strong>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{t(label)}</span>
      {children}
      {hint && <small>{t(hint)}</small>}
    </label>
  );
}

export function Choice<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="choice">
      {options.map(([v, label]) => (
        <button type="button" key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {t(label)}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children, icon }: { children: ReactNode; icon?: IconName }) {
  return (
    <div className="empty">
      {icon && <span className="empty-icon"><Icon name={icon} size={40} /></span>}
      <p>{children}</p>
    </div>
  );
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
    <Field label={t(method === 'pos' ? 'Which POS?' : method === 'cash' ? 'Which cash box?' : 'Which account?')}>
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
