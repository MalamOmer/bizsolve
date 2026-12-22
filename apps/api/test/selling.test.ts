import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('selling: split payment, discount, channel, cancel and returns follow the role rules', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const reg = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { phone: '08033330000', email: 'sell@example.com', pin: '1234', ownerName: 'Zainab', businessName: 'Zainab Fabrics' },
  });
  const owner = reg.json().token as string;
  await db.query("UPDATE businesses SET plan = 'super'");
  await app.inject({ method: 'POST', url: '/staff', headers: auth(owner), payload: { name: 'Sani', phone: '08033330001', role: 'cashier', pin: '5555' } });
  const cashier = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08033330001', pin: '5555' } })).json().token as string;
  const push = (token: string, changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(token), payload: { changes } });
  const sale = (extra: Record<string, unknown>) => ({
    table: 'sales',
    row: { id: randomUUID(), receipt_no: 'S1', total: 500000, paid: 500000, payment_method: 'cash', created_at: 1, updated_at: 1, ...extra },
  });

  // A cashier records a split payment from WhatsApp, but cannot give a discount or cancel a sale.
  const split = sale({ payment_method: 'split', channel: 'whatsapp', parts: [{ method: 'cash', amount: 200000 }, { method: 'transfer', amount: 300000 }] });
  let res = await push(cashier, [split, sale({ discount: 50000 }), sale({ cancelled_at: 9 })]);
  assert.equal(res.json().applied, 1, res.body);
  assert.equal(res.json().rejected.length, 2);

  // USSD is a way to pay, alone or as part of a split.
  res = await push(cashier, [sale({ payment_method: 'ussd' }), sale({ payment_method: 'split', parts: [{ method: 'ussd', amount: 100000 }, { method: 'cash', amount: 400000 }] })]);
  assert.equal(res.json().applied, 2, res.body);

  // A split needs at least two parts; an unknown channel is refused.
  res = await push(owner, [sale({ payment_method: 'split', parts: [{ method: 'cash', amount: 500000 }] }), sale({ channel: 'radio' })]);
  assert.equal(res.json().rejected.length, 2);

  // The owner gives a discount, cancels the split sale and records a return with a refund.
  const discounted = sale({ discount: 50000, total: 450000, paid: 450000 });
  const returnId = randomUUID();
  const itemId = randomUUID();
  res = await push(owner, [
    discounted,
    { table: 'sales', row: { ...split.row, cancelled_at: 7, updated_at: 7 } },
    { table: 'sale_returns', row: { id: returnId, sale_id: discounted.row.id, refund: 150000, method: 'cash', returned_on: 8, created_at: 8, updated_at: 8 } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: 1, reason: 'return', sale_id: discounted.row.id, return_id: returnId, created_at: 8, updated_at: 8 } },
  ]);
  assert.equal(res.json().applied, 4, res.body);

  // A cashier cannot record a return, nor put stock back, without a manager's yes.
  res = await push(cashier, [
    { table: 'sale_returns', row: { id: randomUUID(), sale_id: discounted.row.id, refund: 1, method: 'cash', returned_on: 9, created_at: 9, updated_at: 9 } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: 1, reason: 'return', created_at: 9, updated_at: 9 } },
  ]);
  assert.equal(res.json().applied, 0, res.body);

  // Everything comes back on pull, with the split parts as a list.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) });
  const view = res.json().changes;
  const back = view.sales.find((s: any) => s.id === split.row.id);
  assert.equal(back.channel, 'whatsapp');
  assert.equal(back.cancelled_at, 7);
  assert.deepEqual(back.parts.map((p: any) => p.amount), [200000, 300000]);
  assert.equal(view.sales.find((s: any) => s.id === discounted.row.id).discount, 50000);
  assert.equal(view.sale_returns.length, 1);
  assert.equal(view.stock_moves[0].return_id, returnId);
  await app.close();
});
