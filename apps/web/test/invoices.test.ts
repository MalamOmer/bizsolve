import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextNumber, paidOn, reminderDue, reminderText, shareText, stateOf, statement, totals } from '../src/lib/invoices';

const base = { created_at: 1, updated_at: 1, deleted: false };
const day = 86_400_000;

test('invoices: numbering follows the prefix and skips other prefixes', () => {
  assert.equal(nextNumber('INV', []), 'INV-0001');
  assert.equal(nextNumber('inv', ['INV-0009', 'INV-0010', 'QT-0099', 'HF-0500']), 'INV-0011');
  assert.equal(nextNumber('', ['INV-0002']), 'INV-0003');
});

test('invoices: totals never let the discount go past the subtotal', () => {
  assert.deepEqual(totals([{ qty: 3, unit_price: 300000 }, { qty: 0.5, unit_price: 101 }], 1000), { subtotal: 900051, discount: 1000, total: 899051 });
  assert.deepEqual(totals([{ qty: 1, unit_price: 500 }], 9999), { subtotal: 500, discount: 500, total: 0 });
});

test('invoices: state follows payments and the due date', () => {
  const now = Date.UTC(2027, 0, 20, 12);
  const inv = { kind: 'invoice' as const, status: 'sent' as const, due_on: now + day, total: 900000 };
  assert.deepEqual(stateOf(inv, 0, now), { state: 'sent', balance: 900000 });
  assert.deepEqual(stateOf({ ...inv, viewed_at: now - 1 }, 0, now), { state: 'viewed', balance: 900000 });
  assert.equal(stateOf({ ...inv, viewed_at: now - 1 }, 400000, now).state, 'part_paid');
  assert.deepEqual(stateOf(inv, 400000, now), { state: 'part_paid', balance: 500000 });
  assert.deepEqual(stateOf(inv, 900000, now), { state: 'paid', balance: 0 });
  assert.equal(stateOf({ ...inv, due_on: now - 2 * day }, 400000, now).state, 'overdue');
  assert.equal(stateOf({ ...inv, status: 'draft' }, 0, now).state, 'draft');
  assert.equal(stateOf({ ...inv, status: 'cancelled' }, 0, now).state, 'cancelled');
  assert.equal(stateOf({ ...inv, kind: 'quote', due_on: now - 2 * day }, 0, now).state, 'expired');
  assert.equal(stateOf({ ...inv, kind: 'quote', status: 'accepted' }, 0, now).state, 'accepted');

  const sale = { ...base, id: 's1', receipt_no: 'INV-1', customer_id: 'c', total: 900000, paid: 100000, payment_method: 'credit' as const, note: '' };
  const payments = [
    { ...base, id: 'p1', customer_id: 'c', sale_id: 's1', amount: 200000, method: 'cash' as const, note: '' },
    { ...base, id: 'p2', customer_id: 'c', sale_id: null, amount: 50000, method: 'cash' as const, note: '' },
    { ...base, id: 'p3', customer_id: 'c', sale_id: 's1', amount: 1, method: 'cash' as const, note: '', deleted: true },
  ];
  const returns = [{ ...base, id: 'r1', sale_id: 's1', refund: 30000, method: 'credit' as const, account_id: null, note: '', returned_on: 2 }];
  assert.equal(paidOn(sale, payments, returns), 330000);
  assert.equal(paidOn(undefined, payments), 0);
});

test('invoices: reminders come once on the set day, and only while money is owed', () => {
  const inv = { kind: 'invoice' as const, status: 'sent' as const, remind_on: 1000, reminded_at: null };
  assert.equal(reminderDue(inv, 500, 999), false);
  assert.equal(reminderDue(inv, 500, 1000), true);
  assert.equal(reminderDue({ ...inv, reminded_at: 1500 }, 500, 2000), false);
  assert.equal(reminderDue({ ...inv, reminded_at: 500 }, 500, 2000), true);
  assert.equal(reminderDue(inv, 0, 2000), false);
  assert.equal(reminderDue({ ...inv, kind: 'quote' }, 500, 2000), false);
});

test('invoices: share and reminder text carry the bank details', () => {
  const b = { id: 'b', name: 'Hauwa Fabrics', business_type: 'shop', phone: '', bank_name: 'GTBank', bank_account_no: '0123456789', bank_account_name: 'Hauwa Fabrics' };
  const inv = {
    ...base, id: 'i', kind: 'invoice' as const, number: 'INV-0001', customer_id: 'c', issued_on: Date.UTC(2027, 0, 5), due_on: Date.UTC(2027, 0, 12),
    discount: 0, total: 900000, note: '', terms: '', status: 'sent' as const, sent_at: 1, sale_id: 's', quote_id: null, remind_on: null, reminded_at: null,
  };
  const text = shareText(inv, [{ ...base, id: 'x', invoice_id: 'i', item_id: null, name: 'Ankara', qty: 3, unit_price: 300000 }], b, 'Bello', 500000);
  assert.match(text, /Invoice INV-0001 from Hauwa Fabrics/);
  assert.match(text, /Ankara × 3 = ₦9,000/);
  assert.match(text, /Still to pay: ₦5,000/);
  assert.match(text, /GTBank 0123456789, Hauwa Fabrics/);
  assert.match(reminderText(inv, b, 'Bello', 500000, Date.UTC(2027, 0, 20)), /₦5,000 is still to be paid\. It was due on/);
});

test('invoices: a customer statement carries the opening balance into the period', () => {
  const sale = (id: string, at: number, total: number, paid: number, extra = {}) =>
    ({ ...base, id, receipt_no: id, customer_id: 'c', total, paid, payment_method: 'credit' as const, note: '', created_at: at, ...extra });
  const s = statement(
    {
      sales: [sale('a', 10, 5000, 0), sale('b', 20, 3000, 1000, { invoice_id: 'inv1' }), sale('x', 25, 9999, 0, { cancelled_at: 26 })],
      payments: [{ ...base, id: 'p', customer_id: 'c', sale_id: null, amount: 2000, method: 'transfer', note: '', created_at: 30 }],
      returns: [{ ...base, id: 'r', sale_id: 'a', refund: 500, method: 'credit', account_id: null, note: '', returned_on: 40 }],
      invoiceNo: new Map([['inv1', 'INV-0001']]),
    },
    15,
    100,
  );
  assert.equal(s.opening, 5000);
  assert.deepEqual(s.rows.map((r) => [r.label, r.balance]), [
    ['Invoice INV-0001', 8000],
    ['Invoice INV-0001: paid at the time', 7000],
    ['Payment by transfer', 5000],
    ['Goods returned (receipt a)', 4500],
  ]);
  assert.equal(s.closing, 4500);
  assert.equal(s.charged, 3000);
  assert.equal(s.paid, 3500);
});
