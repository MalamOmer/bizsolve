import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageTotals, change, dailySummaryText, debtAges, rangeFor, salesByStaff, salesOverTime, sellers } from '../src/lib/reports';

const day = 86_400_000;
// Wednesday 17 December 2025, mid afternoon.
const now = new Date(2025, 11, 17, 15, 30);

test('reports: periods and the period before', () => {
  const today = rangeFor('today', now);
  assert.equal(today.from, new Date(2025, 11, 17).getTime());
  assert.equal(today.to - today.from, day);
  assert.equal(today.prevTo, today.from);
  assert.equal(today.buckets.length, 24);
  assert.equal(today.buckets[13]!.label, '1pm');

  const week = rangeFor('week', now);
  assert.equal(new Date(week.from).getDay(), 1, 'weeks start on Monday');
  assert.deepEqual(week.buckets.map((b) => b.label), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

  const month = rangeFor('month', now);
  assert.equal(month.buckets.length, 31);
  assert.equal(month.prevFrom, new Date(2025, 10, 1).getTime());

  const year = rangeFor('year', now);
  assert.equal(year.buckets.length, 12);
  assert.equal(year.buckets[11]!.label, 'Dec');
  assert.equal(year.prevFrom, new Date(2024, 0, 1).getTime());

  const picked = rangeFor('day', now, { day: new Date(2025, 2, 3, 9).getTime() });
  assert.equal(picked.from, new Date(2025, 2, 3).getTime());
  assert.equal(picked.label, '3 Mar 2025');

  // Dates the wrong way round are swapped; both days count.
  const custom = rangeFor('custom', now, { from: new Date(2025, 11, 10).getTime(), to: new Date(2025, 11, 1).getTime() });
  assert.equal(custom.from, new Date(2025, 11, 1).getTime());
  assert.equal(custom.to, new Date(2025, 11, 11).getTime());
  assert.equal(custom.buckets.length, 10);
  assert.equal(custom.prevTo - custom.prevFrom, custom.to - custom.from);
  assert.equal(rangeFor('custom', now, { from: new Date(2025, 0, 1).getTime(), to: new Date(2025, 11, 31).getTime() }).buckets.length, 12);
});

test('reports: change from the period before', () => {
  assert.equal(change(150, 100), 50);
  assert.equal(change(50, 100), -50);
  assert.equal(change(100, 0), null);
  assert.equal(change(-50, -100), 50);
});

test('reports: sales over time, less returns', () => {
  const r = rangeFor('week', now);
  const mon = r.buckets[0]!.from;
  const v = salesOverTime(r.buckets, [{ created_at: mon + 3600_000, total: 1000 }, { created_at: mon + day + 10, total: 500 }, { created_at: r.to + 5, total: 999 }], [{ returned_on: mon + day + 20, refund: 200 }]);
  assert.deepEqual(v, [1000, 300, 0, 0, 0, 0, 0]);
});

test('reports: best and worst sellers', () => {
  const items = [{ id: 'rice', name: 'Rice' }, { id: 'sugar', name: 'Sugar' }, { id: 'salt', name: 'Salt' }, { id: 'oil', name: 'Oil' }];
  const stock = new Map([['rice', 10], ['sugar', 4], ['salt', 20], ['oil', 0]]);
  const lines = [
    { item_id: 'rice', name: 'Rice', qty: 2, unit_price: 5000, unit_cost: 4000 },
    { item_id: 'rice', name: 'Rice', qty: 1, unit_price: 5000, unit_cost: 4000 },
    { item_id: 'sugar', name: 'Sugar', qty: 1, unit_price: 800, unit_cost: 600 },
    { item_id: null, name: 'Delivery', qty: 1, unit_price: 300, unit_cost: 0 },
  ];
  const { best, worst } = sellers(lines, items, stock, 2);
  assert.deepEqual(best.map((s) => [s.name, s.qty, s.amount, s.profit]), [['Rice', 3, 15000, 3000], ['Sugar', 1, 800, 200]]);
  // Salt has stock and sold nothing; oil has no stock so it is not "slow", just out.
  assert.deepEqual(worst.map((s) => [s.name, s.qty, s.inStock]), [['Salt', 0, 20]]);
});

test('reports: sales by staff', () => {
  const rows = salesByStaff(
    [{ id: 'a', total: 1000, created_by: 'u1' }, { id: 'b', total: 3000, created_by: 'u2' }, { id: 'c', total: 500, created_by: 'u1' }, { id: 'd', total: 100, created_by: null }, { id: 'e', total: 50, created_by: 'gone' }],
    [{ sale_id: 'a', qty: 2, unit_cost: 300 }, { sale_id: 'b', qty: 1, unit_cost: 2000 }],
    new Map([['u1', 'Aisha'], ['u2', 'Musa']]),
  );
  assert.deepEqual(rows.map((r) => [r.name, r.count, r.amount, r.profit]), [
    ['Musa', 1, 3000, 1000], ['Aisha', 2, 1500, 900], ['Not recorded', 1, 100, 100], ['Someone no longer on staff', 1, 50, 50],
  ]);
});

test('reports: debts are aged from the oldest unpaid sale', () => {
  const t = now.getTime();
  const ages = debtAges(
    [
      { id: 's1', customer_id: 'c1', created_at: t - 100 * day, total: 5000, paid: 0 },
      { id: 's2', customer_id: 'c1', created_at: t - 20 * day, total: 3000, paid: 1000 },
      { id: 's3', customer_id: 'c2', created_at: t - 45 * day, total: 2000, paid: 0 },
      { id: 's4', customer_id: 'c3', created_at: t - 5 * day, total: 1000, paid: 0 },
      { id: 's5', customer_id: null, created_at: t - 5 * day, total: 1000, paid: 0 },
    ],
    // c1 paid off the oldest sale, so the debt counts from the second one.
    [{ customer_id: 'c1', amount: 5000 }, { customer_id: 'c3', amount: 600 }],
    [{ sale_id: 's4', refund: 400 }],
    t,
  );
  assert.deepEqual(ages.map((a) => [a.customerId, a.balance, a.days, a.band]), [
    ['c2', 2000, 45, '31 to 60 days'],
    ['c1', 2000, 20, 'Up to 30 days'],
  ]);
  assert.deepEqual(ageTotals(ages).map((b) => [b.amount, b.people]), [[2000, 1], [2000, 1], [0, 0], [0, 0]]);
});

test('reports: daily WhatsApp summary', () => {
  const text = dailySummaryText({
    business: 'Malam Ali Stores', day: now.getTime(), sales: 1_250_000, count: 14, profit: 210_000,
    cash: 500_000, transfer: 600_000, pos: 100_000, credit: 50_000, expenses: 20_000, debtPaid: 30_000, owedToYou: 400_000,
    lowStock: ['Rice', 'Sugar', 'Salt', 'Oil', 'Milo', 'Peak'], best: 'Rice',
  });
  assert.match(text, /^Malam Ali Stores: summary for Wednesday, 17 December|^Malam Ali Stores: summary for Wednesday 17 December/);
  assert.match(text, /Sales: ₦12,500(\.00)? \(14 sales\)/);
  assert.match(text, /Profit: ₦2,100/);
  assert.match(text, /Running low: Rice, Sugar, Salt, Oil, Milo and 1 more/);
});
