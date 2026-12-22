import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAlerts } from '../src/lib/alerts';
import { nextRepeat } from '../src/lib/recurring';

const DAY = 86_400_000;

test('v2 alerts: expiring batches and documents are raised once per stage', () => {
  const now = new Date(2027, 0, 10, 12).getTime();
  const alerts = buildAlerts({
    now,
    batches: [
      { id: 'b1', item: 'Milk', batch: 'A', qty: 4, expires: now + 5 * DAY },
      { id: 'b2', item: 'Bread', batch: 'B', qty: 2, expires: now - DAY },
      { id: 'b3', item: 'Rice', batch: 'C', qty: 9, expires: now + 60 * DAY },
      { id: 'b4', item: 'Juice', batch: 'D', qty: 0, expires: now - DAY },
    ],
    documents: [
      { id: 'd1', name: 'Shop permit', expires: now + 20 * DAY },
      { id: 'd2', name: 'Insurance', expires: now + 3 * DAY },
      { id: 'd3', name: 'Lease', expires: now + 200 * DAY },
    ],
    newOrders: 2,
  });
  const titles = alerts.map((a) => a.title);
  assert.ok(titles.includes('1 batch has expired'));
  assert.ok(titles.includes('1 batch expires within two weeks'));
  assert.ok(titles.includes('Shop permit runs out in 20 days'));
  assert.ok(titles.includes('Insurance runs out in 3 days'));
  assert.ok(!titles.some((t) => t.includes('Lease') || t.includes('Rice') || t.includes('Juice')));
  assert.ok(titles.includes('2 new online orders'));
  assert.equal(alerts[0]!.tone, 'bad');
});

test('v2 repeats: weekly adds 7 days, monthly keeps the date and stops at month end', () => {
  const jan31 = new Date(2027, 0, 31).getTime();
  assert.equal(new Date(nextRepeat(jan31, 'weekly')).getDate(), 7);
  const feb = new Date(nextRepeat(jan31, 'monthly'));
  assert.equal(feb.getMonth(), 1);
  assert.equal(feb.getDate(), 28);
});
