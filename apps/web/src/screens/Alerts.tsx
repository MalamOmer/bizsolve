import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Empty, Icon, Page } from '../components';
import { buildAlerts, toNotify, type Alert } from '../lib/alerts';
import { db, getMeta, setMeta } from '../lib/db';
import { startOf } from '../lib/dates';
import { liveSales } from '../lib/ledger';
import { debtAges } from '../lib/reports';
import { useBalances, useItems, useStock, useSummary } from '../lib/queries';
import { can, has } from '../lib/session';
import { useInvoices } from './Invoices';
import { t } from '../lib/i18n';
import { getsServerNotes, subscribeToServer, unsubscribeFromServer } from '../lib/push';

const KEEP = 300;

/** Everything worth raising now, for what this login may see and this plan includes. */
export function useAlerts(): Alert[] | undefined {
  const items = useItems();
  const stock = useStock();
  const balances = useBalances();
  const invoices = useInvoices();
  const today = useSummary(startOf('today'));
  const summaryHour = useLiveQuery(() => getMeta<number | null>('summary_hour', 20));
  const pending = useLiveQuery(async () => {
    const all = await db.outbox.toArray();
    return { count: all.length, oldest: all.length ? Math.min(...all.map((e) => e.v)) : null };
  });
  const debts = useLiveQuery(async () => {
    if (!can('debts')) return [];
    const sales = liveSales(await db.sales.toArray());
    const ids = new Set(sales.map((x) => x.id));
    const returns = (await db.sale_returns.toArray()).filter((r) => !r.deleted && r.method === 'credit' && ids.has(r.sale_id));
    const names = new Map((await db.customers.toArray()).map((c) => [c.id, c.name]));
    return debtAges(sales, (await db.payments.toArray()).filter((p) => !p.deleted), returns).map((a) => ({
      customerId: a.customerId, name: names.get(a.customerId) ?? 'A customer', days: a.days, balance: a.balance,
    }));
  });
  const extra = useLiveQuery(async () => {
    const names = new Map((await db.items.toArray()).map((i) => [i.id, i.name]));
    const batches = can('stock.edit') && has('advanced_stock')
      ? (await db.batches.toArray()).filter((b) => !b.deleted && !b.cleared && b.expires_on != null).map((b) => ({ id: b.id, item: names.get(b.item_id) ?? 'An item', batch: b.batch_no, qty: b.qty, expires: b.expires_on! }))
      : [];
    const documents = can('documents') && has('documents')
      ? (await db.documents.toArray()).filter((d) => !d.deleted && d.expires_on != null).map((d) => ({ id: d.id, name: d.name, expires: d.expires_on! }))
      : [];
    const newOrders = can('online') && has('online_shop') ? (await db.online_orders.toArray()).filter((o) => !o.deleted && o.status === 'new').length : 0;
    return { batches, documents, newOrders };
  });
  if (!items || !stock || !balances || !invoices || !pending || !debts || !extra || summaryHour === undefined) return undefined;
  return buildAlerts({
    now: Date.now(),
    lowStock: has('low_stock_alerts')
      ? items.filter((i) => (stock.get(i.id) ?? 0) <= i.low_stock_at).map((i) => ({ id: i.id, name: i.name, qty: stock.get(i.id) ?? 0 }))
      : [],
    invoices: can('invoices') && has('invoices')
      ? invoices.map((x) => ({ id: x.inv.id, number: x.inv.number, customer: x.customer?.name ?? 'Customer', state: x.state, balance: x.balance, remind: x.remind }))
      : [],
    debts: debts.filter((d) => (balances.get(d.customerId) ?? 0) > 0),
    pending,
    summaryHour: can('reports') && has('daily_summary') ? summaryHour : null,
    todaySales: today?.sales ?? 0,
    ...extra,
  });
}

/** How many alerts this person has not opened yet, for the bell on Home. */
export function AlertBell() {
  const alerts = useAlerts();
  const seen = useLiveQuery(() => getMeta<string[]>('alerts_seen', []));
  const unseen = alerts && seen ? alerts.filter((a) => !seen.includes(a.id)).length : 0;
  return (
    <Link to="/alerts" className="head-btn bell" aria-label={unseen ? `${unseen} new alerts` : 'Alerts'}>
      <Icon name="bell" size={20} />
      {unseen > 0 && <span className="bell-count">{unseen}</span>}
    </Link>
  );
}

export function Alerts() {
  const alerts = useAlerts();
  const seen = useLiveQuery(() => getMeta<string[]>('alerts_seen', []));
  const [firstSeen, setFirstSeen] = useState<string[] | null>(null);

  // Opening the screen marks everything as seen; what was new keeps its mark until the person leaves.
  useEffect(() => {
    if (!alerts || !seen) return;
    if (firstSeen === null) setFirstSeen(seen);
    const ids = alerts.map((a) => a.id);
    if (ids.some((id) => !seen.includes(id))) void setMeta('alerts_seen', [...new Set([...ids, ...seen])].slice(0, KEEP));
  }, [alerts, seen]);

  return (
    <Page title="Alerts" back layout="narrow">
      {!alerts ? null : alerts.length === 0 ? (
        <Empty>{t('Nothing needs you right now. Low stock, unpaid invoices and old debts show here.')}</Empty>
      ) : (
        <ul className="alerts">
          {alerts.map((a) => (
            <li key={a.id} className={`alert ${a.tone}`}>
              <Link to={a.link}>
                <strong>{a.title}</strong>
                {firstSeen && !firstSeen.includes(a.id) && <span className="badge">{t('New')}</span>}
                <span className="muted">{a.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NotificationSettings />
    </Page>
  );
}

function NotificationSettings() {
  const supported = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
  const [permission, setPermission] = useState(supported ? Notification.permission : 'denied');
  const on = useLiveQuery(() => getMeta<boolean>('notify_on', false));
  const hour = useLiveQuery(() => getMeta<number | null>('summary_hour', 20));

  async function turnOn() {
    const result = await Notification.requestPermission();
    setPermission(result);
    await setMeta('notify_on', result === 'granted');
    if (result === 'granted') await subscribeToServer();
  }

  async function turnOff() {
    await setMeta('notify_on', false);
    await unsubscribeFromServer();
  }

  return (
    <section className="card">
      <h2>{t('Phone notifications')}</h2>
      {!supported ? (
        <p className="muted">{t('This browser cannot show notifications. Add Kirgasolve to your home screen and open it from there.')}</p>
      ) : permission === 'denied' ? (
        <p className="muted">{t('Notifications are blocked for Kirgasolve. Allow them in your browser\'s site settings, then come back here.')}</p>
      ) : on && permission === 'granted' ? (
        <div className="row">
          <p className="muted grow">
            {getsServerNotes()
              ? t('On. You get a morning note and the day\'s summary at 8 PM on this phone, even when Kirgasolve is closed, and each alert once while it is open.')
              : t('On. Each alert shows once on this phone while Kirgasolve is open or running in the background.')}
          </p>
          <button className="btn" onClick={turnOff}>{t('Turn off')}</button>
        </div>
      ) : (
        <>
          <p className="muted">{t('Get each alert on this phone, even when you are on another screen.')}</p>
          <button className="btn primary" onClick={turnOn}>{t('Turn on notifications')}</button>
        </>
      )}
      {can('reports') && has('daily_summary') && hour !== undefined && (
        <label className="field">
          <span>{t('Remind me to send the day\'s summary')}</span>
          <select value={hour ?? 'off'} onChange={(e) => setMeta('summary_hour', e.target.value === 'off' ? null : Number(e.target.value))}>
            <option value="off">{t('Do not remind me')}</option>
            {[17, 18, 19, 20, 21, 22].map((h) => <option key={h} value={h}>From {h - 12} PM</option>)}
          </select>
        </label>
      )}
    </section>
  );
}

/** Shows new alerts as phone notifications. Mounted once while the app is unlocked. */
export function AlertNotifier() {
  const alerts = useAlerts();
  // Each time the app opens, make sure the server can still reach this phone.
  useEffect(() => {
    void getMeta<boolean>('notify_on', false).then((on) => { if (on) void subscribeToServer(); });
  }, []);
  useEffect(() => {
    if (!alerts?.length || !('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
    void (async () => {
      if (!(await getMeta<boolean>('notify_on', false))) return;
      const notified = await getMeta<string[]>('alerts_notified', []);
      const fresh = toNotify(alerts, notified);
      if (!fresh.length) return;
      await setMeta('alerts_notified', [...fresh.map((a) => a.id), ...notified].slice(0, KEEP));
      const reg = await navigator.serviceWorker.ready;
      for (const a of fresh.slice(0, 3)) {
        await reg.showNotification(a.title, { body: a.body, tag: a.id, icon: '/icon-192.png', badge: '/icon-192.png', data: { url: a.link } });
      }
      if (fresh.length > 3) {
        await reg.showNotification(`${fresh.length - 3} more alerts in Kirgasolve`, { body: 'Open Alerts to see them all.', tag: 'more', icon: '/icon-192.png', data: { url: '/alerts' } });
      }
    })();
  }, [alerts]);
  return null;
}
