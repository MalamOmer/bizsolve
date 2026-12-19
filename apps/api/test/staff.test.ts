import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

async function setup() {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const reg = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { phone: '08031110000', email: 'owner@example.com', pin: '1234', ownerName: 'Aisha', businessName: 'Aisha Provisions' },
  });
  assert.equal(reg.statusCode, 201, reg.body);
  await db.query("UPDATE businesses SET plan = 'super'");
  return { app, db, owner: reg.json().token as string };
}

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

async function addStaff(app: any, owner: string, phone: string, role: string) {
  const res = await app.inject({ method: 'POST', url: '/staff', headers: auth(owner), payload: { name: `Staff ${role}`, phone, role, pin: '5555' } });
  assert.equal(res.statusCode, 201, res.body);
  const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone, pin: '5555' } });
  assert.equal(login.statusCode, 200, login.body);
  assert.equal(login.json().user.role, role);
  return { id: res.json().staff.id as string, token: login.json().token as string };
}

test('owner adds staff, staff cannot manage staff', async () => {
  const { app, db, owner } = await setup();
  const cashier = await addStaff(app, owner, '08031110001', 'cashier');

  const list = await app.inject({ method: 'GET', url: '/staff', headers: auth(owner) });
  assert.equal(list.json().staff.length, 2);
  assert.equal(list.json().staff[0].role, 'owner');

  const dup = await app.inject({ method: 'POST', url: '/staff', headers: auth(owner), payload: { name: 'X', phone: '08031110001', role: 'cashier', pin: '1111' } });
  assert.equal(dup.statusCode, 409);

  const denied = await app.inject({ method: 'GET', url: '/staff', headers: auth(cashier.token) });
  assert.equal(denied.statusCode, 403);

  const ownerRow = list.json().staff[0];
  const demote = await app.inject({ method: 'PATCH', url: `/staff/${ownerRow.id}`, headers: auth(owner), payload: { role: 'cashier' } });
  assert.equal(demote.statusCode, 400);
  await app.close();
  await db.close();
});

test('switching staff off locks them out at once, and a new PIN works', async () => {
  const { app, db, owner } = await setup();
  const staff = await addStaff(app, owner, '08031110002', 'manager');

  let res = await app.inject({ method: 'PATCH', url: `/staff/${staff.id}`, headers: auth(owner), payload: { active: false } });
  assert.equal(res.json().staff.active, false);
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(staff.token) });
  assert.equal(res.statusCode, 401);
  res = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08031110002', pin: '5555' } });
  assert.equal(res.statusCode, 403);

  await app.inject({ method: 'PATCH', url: `/staff/${staff.id}`, headers: auth(owner), payload: { active: true, pin: '7777' } });
  res = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08031110002', pin: '7777' } });
  assert.equal(res.statusCode, 200);
  await app.close();
  await db.close();
});

test('each role can only change what its job needs', async () => {
  const { app, db, owner } = await setup();
  const cashier = await addStaff(app, owner, '08031110003', 'cashier');
  const keeper = await addStaff(app, owner, '08031110004', 'storekeeper');

  const itemId = randomUUID();
  const item = { id: itemId, name: 'Peak Milk', unit: 'tin', cost_price: 50000, sell_price: 70000, created_at: 1, updated_at: 1 };
  const push = (token: string, changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(token), payload: { changes } });

  // Storekeeper adds the item and restocks, but cannot record a sale or an expense.
  let res = await push(keeper.token, [
    { table: 'items', row: item },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: 10, reason: 'restock', created_at: 1, updated_at: 1 } },
    { table: 'expenses', row: { id: randomUUID(), category: 'Fuel', amount: 100, method: 'cash', spent_on: 1, created_at: 1, updated_at: 1 } },
  ]);
  assert.equal(res.json().applied, 2, res.body);
  assert.equal(res.json().rejected.length, 1);

  // Cashier sells, but cannot change prices or restock.
  const saleId = randomUUID();
  res = await push(cashier.token, [
    { table: 'sales', row: { id: saleId, receipt_no: 'R1', total: 70000, paid: 70000, payment_method: 'cash', created_at: 2, updated_at: 2 } },
    { table: 'sale_items', row: { id: randomUUID(), sale_id: saleId, item_id: itemId, name: 'Peak Milk', qty: 1, unit_price: 70000, unit_cost: 0, created_at: 2, updated_at: 2 } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: -1, reason: 'sale', sale_id: saleId, created_at: 2, updated_at: 2 } },
    { table: 'items', row: { ...item, sell_price: 1, updated_at: 9 } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: 100, reason: 'restock', created_at: 2, updated_at: 2 } },
  ]);
  assert.equal(res.json().applied, 3, res.body);
  assert.equal(res.json().rejected.length, 2);

  // The cashier never sees buying prices or expenses.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(cashier.token) });
  const cashierView = res.json().changes;
  assert.equal(cashierView.items[0].cost_price, 0);
  assert.equal(cashierView.items[0].sell_price, 70000);
  assert.equal(cashierView.sale_items[0].unit_cost, 0);
  assert.equal(cashierView.expenses, undefined);

  // The owner sees the real cost, filled in by the server, and who made the sale.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) });
  const ownerView = res.json().changes;
  assert.equal(ownerView.items[0].cost_price, 50000);
  assert.equal(ownerView.sale_items[0].unit_cost, 50000);
  assert.equal(ownerView.sales[0].created_by, cashier.id);
  assert.equal(ownerView.expenses, undefined);

  // The storekeeper sees stock, not sales.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(keeper.token) });
  assert.deepEqual(Object.keys(res.json().changes).sort(), ['items', 'stock_moves']);
  await app.close();
  await db.close();
});

test('owner and manager can read staff names for reports; others cannot, and no phone numbers show', async () => {
  const { app, owner } = await setup();
  const manager = await addStaff(app, owner, '08031110011', 'manager');
  const cashier = await addStaff(app, owner, '08031110012', 'cashier');
  for (const token of [owner, manager.token]) {
    const res = await app.inject({ method: 'GET', url: '/team', headers: auth(token) });
    assert.equal(res.statusCode, 200);
    const team = res.json().team as { id: string; name: string; phone?: string }[];
    assert.equal(team.length, 3);
    assert.ok(team.every((m) => m.name && !('phone' in m)));
  }
  const denied = await app.inject({ method: 'GET', url: '/team', headers: auth(cashier.token) });
  assert.equal(denied.statusCode, 403);
});

test('an expense can carry a small receipt photo, and a big or wrong one is refused', async () => {
  const { app, owner } = await setup();
  const id = () => crypto.randomUUID();
  const row = (photo: unknown) => ({ id: id(), category: 'Fuel / generator', amount: 500000, method: 'cash', note: '', spent_on: Date.now(), created_at: Date.now(), updated_at: Date.now(), deleted: false, photo });
  const good = 'data:image/jpeg;base64,' + 'A'.repeat(1000);
  let res = await app.inject({ method: 'POST', url: '/sync/push', headers: auth(owner), payload: { changes: [{ table: 'expenses', row: row(good) }, { table: 'expenses', row: row(null) }] } });
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(res.json().applied, 2);
  for (const bad of ['data:text/html;base64,AAAA', 'data:image/jpeg;base64,' + 'A'.repeat(170_000)]) {
    res = await app.inject({ method: 'POST', url: '/sync/push', headers: auth(owner), payload: { changes: [{ table: 'expenses', row: row(bad) }] } });
    assert.ok(res.statusCode === 400 || res.json().applied === 0, `refused: ${res.body.slice(0, 200)}`);
  }
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) });
  const photos = (res.json().changes.expenses as { photo: string | null }[]).map((e) => e.photo);
  assert.ok(photos.includes(good));
});
