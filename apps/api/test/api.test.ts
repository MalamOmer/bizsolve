import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';
import { normalisePhone } from '../src/routes/auth.js';

async function setup() {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  return { app, db };
}

async function register(app: any, phone: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { phone, pin: '1234', ownerName: 'Aisha', businessName: 'Aisha Provisions', businessType: 'provisions' },
  });
  assert.equal(res.statusCode, 201, res.body);
  return res.json().token as string;
}

test('normalises Nigerian phone numbers', () => {
  assert.equal(normalisePhone('08031234567'), '+2348031234567');
  assert.equal(normalisePhone('+234 803 123 4567'), '+2348031234567');
  assert.equal(normalisePhone('12345'), null);
});

test('register, login and wrong PIN', async () => {
  const { app, db } = await setup();
  await register(app, '08031234567');
  const dup = await app.inject({ method: 'POST', url: '/auth/register', payload: { phone: '08031234567', pin: '1111', ownerName: 'X', businessName: 'Y' } });
  assert.equal(dup.statusCode, 409);
  const ok = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '+2348031234567', pin: '1234' } });
  assert.equal(ok.statusCode, 200);
  const bad = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08031234567', pin: '9999' } });
  assert.equal(bad.statusCode, 401);
  await app.close();
  await db.close();
});

test('sync push and pull, newer wins, businesses are isolated', async () => {
  const { app, db } = await setup();
  const tokenA = await register(app, '08030000001');
  const tokenB = await register(app, '08030000002');
  const auth = (t: string) => ({ authorization: `Bearer ${t}` });

  const itemId = randomUUID();
  const item = { id: itemId, name: 'Indomie (carton)', unit: 'carton', cost_price: 900000, sell_price: 1000000, low_stock_at: 2, created_at: 1, updated_at: 10 };
  const move = { id: randomUUID(), item_id: itemId, qty_change: 5, reason: 'restock', created_at: 1, updated_at: 1 };

  let res = await app.inject({ method: 'POST', url: '/sync/push', headers: auth(tokenA), payload: { changes: [{ table: 'items', row: item }, { table: 'stock_moves', row: move }] } });
  assert.equal(res.json().applied, 2, res.body);

  // Older edit loses.
  res = await app.inject({ method: 'POST', url: '/sync/push', headers: auth(tokenA), payload: { changes: [{ table: 'items', row: { ...item, sell_price: 1, updated_at: 5 } }] } });
  assert.equal(res.json().applied, 0);

  // Business B cannot overwrite business A's record.
  res = await app.inject({ method: 'POST', url: '/sync/push', headers: auth(tokenB), payload: { changes: [{ table: 'items', row: { ...item, name: 'hacked', updated_at: 99 } }] } });
  assert.equal(res.json().applied, 0);

  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(tokenA) });
  const pulled = res.json();
  assert.equal(pulled.changes.items.length, 1);
  assert.equal(pulled.changes.items[0].name, 'Indomie (carton)');
  assert.equal(pulled.changes.items[0].sell_price, 1000000);
  assert.equal(pulled.changes.stock_moves[0].qty_change, 5);
  assert.ok(pulled.cursor > 0);

  res = await app.inject({ method: 'GET', url: `/sync/pull?since=${pulled.cursor}`, headers: auth(tokenA) });
  assert.deepEqual(res.json().changes, {});

  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(tokenB) });
  assert.deepEqual(res.json().changes, {});

  const unauth = await app.inject({ method: 'GET', url: '/sync/pull' });
  assert.equal(unauth.statusCode, 401);
  await app.close();
  await db.close();
});
