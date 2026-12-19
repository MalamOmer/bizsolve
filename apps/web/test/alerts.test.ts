import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAlerts, toNotify } from '../src/lib/alerts';

const NOW = new Date('2027-01-10T19:30:00').getTime();
const DAY = 86_400_000;

test('alerts: stock, invoices, old debts, unsynced changes and the evening summary', () => {
  const alerts = buildAlerts({
    now: NOW,
    lowStock: [{ id: 'a', name: 'Rice', qty: 0 }, { id: 'b', name: 'Sugar', qty: 2 }],
    invoices: [
      { id: 'i1', number: 'INV-0001', customer: 'Bala', state: 'overdue', balance: 50_000, remind: false },
      { id: 'i2', number: 'INV-0002', customer: 'Zainab', state: 'sent', balance: 20_000, remind: true },
      { id: 'i3', number: 'INV-0003', customer: 'Ada', state: 'paid', balance: 0, remind: false },
    ],
    debts: [
      { customerId: 'c1', name: 'Musa', days: 45, balance: 10_000 },
      { customerId: 'c2', name: 'Ngozi', days: 12, balance: 5_000 },
      { customerId: 'c3', name: 'Tunde', days: 120, balance: 8_000 },
    ],
    pending: { count: 3, oldest: NOW - 2 * DAY },
    summaryHour: 19,
    todaySales: 150_000,
  });
  const ids = alerts.map((a) => a.id.split(':')[0]);
  assert.deepEqual(ids.sort(), ['debt', 'debt', 'inv-overdue', 'inv-remind', 'low', 'out', 'summary', 'sync'].sort());
  assert.equal(alerts[0]!.tone, 'bad');
  assert.equal(alerts.at(-1)!.id.startsWith('summary'), true);
  assert.match(alerts.find((a) => a.id.startsWith('out'))!.title, /1 item is finished/);
  assert.ok(alerts.some((a) => a.id === 'debt:c1:30'));
  assert.ok(alerts.some((a) => a.id === 'debt:c3:90' && a.tone === 'bad'));
});

test('alerts: quiet when there is nothing to say, and each one notifies once', () => {
  assert.deepEqual(buildAlerts({ now: NOW, pending: { count: 2, oldest: NOW - 1000 }, summaryHour: 21, todaySales: 100 }), []);
  assert.deepEqual(buildAlerts({ now: NOW, summaryHour: 19, todaySales: 0 }), []);
  const all = buildAlerts({ now: NOW, lowStock: [{ id: 'a', name: 'Rice', qty: 1 }] });
  assert.equal(toNotify(all, []).length, 1);
  assert.equal(toNotify(all, [all[0]!.id]).length, 0);
});
