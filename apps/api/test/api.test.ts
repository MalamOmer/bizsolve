import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';
import { normalisePhone } from '../src/routes/auth.js';
import { withTenant } from '../src/tenant.js';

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
    payload: { phone, email: `owner${phone.slice(-4)}@example.com`, pin: '1234', ownerName: 'Aisha', businessName: 'Aisha Provisions', businessType: 'provisions' },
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
  const dup = await app.inject({ method: 'POST', url: '/auth/register', payload: { phone: '08031234567', email: 'new@example.com', pin: '1111', ownerName: 'X', businessName: 'Y' } });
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
  assert.equal(res.json().rejected.length, 1);

  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(tokenA) });
  const pulled = res.json();
  assert.equal(pulled.changes.items.length, 1);
  assert.equal(pulled.changes.items[0].name, 'Indomie (carton)');
  assert.equal(pulled.changes.items[0].sell_price, 1000000);
  assert.equal(pulled.changes.stock_moves[0].qty_change, 5);
  assert.ok(pulled.cursor > 0);

  res = await app.inject({ method: 'GET', url: `/sync/pull?since=${pulled.cursor}`, headers: auth(tokenA) });
  assert.deepEqual(res.json().changes, {});

  // Business B sees only its own three starting money accounts, none of A's records.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(tokenB) });
  assert.deepEqual(Object.keys(res.json().changes), ['money_accounts']);
  assert.deepEqual(res.json().changes.money_accounts.map((a: any) => a.kind).sort(), ['bank', 'cash', 'pos']);

  const unauth = await app.inject({ method: 'GET', url: '/sync/pull' });
  assert.equal(unauth.statusCode, 401);
  await app.close();
  await db.close();
});

test('each business is its own workspace, enforced by the database too', async () => {
  const { app, db } = await setup();
  const tokenA = await register(app, '08031000001');
  const tokenB = await register(app, '08031000002');
  const bizOf = async (t: string) => (await app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${t}` } })).json().business.id as string;
  const [bizA, bizB] = [await bizOf(tokenA), await bizOf(tokenB)];
  assert.notEqual(bizA, bizB);

  // Business A records a sale; business B records an expense.
  const saleId = randomUUID();
  await app.inject({ method: 'POST', url: '/sync/push', headers: { authorization: `Bearer ${tokenA}` }, payload: { changes: [
    { table: 'sales', row: { id: saleId, receipt_no: 'A-1', total: 500000, paid: 500000, payment_method: 'cash', created_at: 1, updated_at: 1 } },
  ] } });
  await app.inject({ method: 'POST', url: '/sync/push', headers: { authorization: `Bearer ${tokenB}` }, payload: { changes: [
    { table: 'expenses', row: { id: randomUUID(), category: 'Rent', amount: 100000, method: 'cash', spent_on: 1, created_at: 1, updated_at: 1 } },
  ] } });

  // Even a query with no business filter only sees the current business's rows.
  const count = (bid: string, table: string) =>
    withTenant(db, bid, async (tx) => Number((await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n));
  assert.equal(await count(bizA, 'sales'), 1);
  assert.equal(await count(bizB, 'sales'), 0);
  assert.equal(await count(bizA, 'expenses'), 0);
  assert.equal(await count(bizB, 'expenses'), 1);

  // The database refuses to write a row into another business.
  await assert.rejects(
    withTenant(db, bizB, (tx) =>
      tx.query(`INSERT INTO customers (id, business_id, name, created_at, updated_at, server_seq) VALUES ($1, $2, 'x', 1, 1, nextval('sync_seq'))`, [randomUUID(), bizA]),
    ),
  );
  // Business B cannot change business A's sale, even by id.
  const changed = await withTenant(db, bizB, (tx) => tx.query(`UPDATE sales SET total = 1 WHERE id = $1 RETURNING id`, [saleId]));
  assert.equal(changed.rows.length, 0);

  await app.close();
  await db.close();
});

test('email is collected at sign up, checked and kept unique', async () => {
  const { app, db } = await setup();
  const reg = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/auth/register', payload: { pin: '1234', ownerName: 'Musa', businessName: 'Musa Pharmacy', ...payload } });

  assert.equal((await reg({ phone: '08032000001' })).statusCode, 400); // no email
  assert.equal((await reg({ phone: '08032000001', email: 'not-an-email' })).statusCode, 400);

  const ok = await reg({ phone: '08032000001', email: '  Musa@Example.COM ' });
  assert.equal(ok.statusCode, 201, ok.body);
  assert.equal(ok.json().user.email, 'musa@example.com');

  const taken = await reg({ phone: '08032000002', email: 'MUSA@example.com' });
  assert.equal(taken.statusCode, 409);
  assert.match(taken.json().error, /email/);

  // Phone number and PIN are still how you log in, and the email comes back with the account.
  const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08032000001', pin: '1234' } });
  assert.equal(login.statusCode, 200);
  assert.equal(login.json().user.email, 'musa@example.com');
  const me = await app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${login.json().token}` } });
  assert.equal(me.json().user.email, 'musa@example.com');

  await app.close();
  await db.close();
});

test('Vercel paths map to API routes', async () => {
  const { apiPath } = await import('../src/vercel.js');
  assert.equal(apiPath('/api/health'), '/health');
  assert.equal(apiPath('/api/sync/pull?since=5'), '/sync/pull?since=5');
  assert.equal(apiPath('/api/index?__path=sync/pull&path=sync/pull&since=5'), '/sync/pull?since=5');
  assert.equal(apiPath('/api/index?__path=auth%2Flogin&path=auth%2Flogin'), '/auth/login');
});

test('demo shop is added once, with stock that never goes below zero', async () => {
  const { seedDemo, DEMO_LOGIN } = await import('../src/demo.js');
  const { app, db } = await setup();
  await seedDemo(app, db);
  await seedDemo(app, db); // second run does nothing
  const login = await app.inject({ method: 'POST', url: '/auth/login', payload: DEMO_LOGIN });
  assert.equal(login.statusCode, 200);
  const { rows } = await db.query<{ n: string }>('SELECT count(*) AS n FROM businesses');
  assert.equal(Number(rows[0].n), 1);
  const stock = await db.query<{ left: number }>('SELECT sum(qty_change)::float8 AS left FROM stock_moves GROUP BY item_id');
  assert.equal(stock.rows.length, 8);
  assert.ok(stock.rows.every((r) => r.left >= 0));
  const sales = await db.query<{ n: string }>('SELECT count(*) AS n FROM sales');
  assert.ok(Number(sales.rows[0].n) > 20);
  const cashier = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08000000002', pin: DEMO_LOGIN.pin } });
  assert.equal(cashier.json().user.role, 'cashier');
  const users = await db.query<{ n: string }>('SELECT count(*) AS n FROM users');
  assert.equal(Number(users.rows[0].n), 3);
});
