import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';
import { effectivePlan, featuresOf, PLANS } from '../src/plans.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('plan table: Free has exactly 5 features and each plan has everything below it', () => {
  assert.equal(featuresOf('free').length, 5);
  assert.deepEqual(PLANS.map((p) => p.price / 100), [0, 3000, 5000, 10000]);
  assert.deepEqual(PLANS.map((p) => p.logins), [1, 2, 5, 10]);
  for (let i = 1; i < PLANS.length; i++) {
    for (const f of featuresOf(PLANS[i - 1]!.id)) assert.ok(featuresOf(PLANS[i]!.id).includes(f));
  }
  assert.equal(effectivePlan({ plan: 'super', plan_until: 10 }, 5), 'super');
  assert.equal(effectivePlan({ plan: 'super', plan_until: 10 }, 20), 'free');
  assert.equal(effectivePlan({ plan: 'nonsense' }), 'free');
});

test('plans: limits on logins, roles, products and money accounts; the admin key sets a plan', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret', adminKey: 'team-key' });
  const reg = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { phone: '08034440000', email: 'plan@example.com', pin: '1234', ownerName: 'Hadiza', businessName: 'Hadiza Stores' },
  });
  const owner = reg.json().token as string;
  const businessId = reg.json().business.id as string;
  assert.equal(reg.json().business.plan, 'free');
  const addStaff = (phone: string, role: string) =>
    app.inject({ method: 'POST', url: '/staff', headers: auth(owner), payload: { name: 'Staff', phone, role, pin: '5555' } });
  const push = (changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(owner), payload: { changes } });
  const setPlan = (plan: string, until: number | null = null, key = 'team-key') =>
    app.inject({ method: 'PUT', url: `/admin/businesses/${businessId}/plan`, headers: { 'x-admin-key': key }, payload: { plan, until } });

  // Free: the owner's login only, no money accounts, 50 products.
  let res = await addStaff('08034440001', 'cashier');
  assert.equal(res.statusCode, 403);
  assert.match(res.json().error, /BizBasic/);
  const accounts = (await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) })).json().changes.money_accounts;
  res = await push([{ table: 'money_accounts', row: { ...accounts[0], opening_balance: 100, updated_at: accounts[0].updated_at + 1 } }]);
  assert.equal(res.json().applied, 0);
  const item = (i: number) => ({ table: 'items', row: { id: randomUUID(), name: `Item ${i}`, cost_price: 100, sell_price: 200, created_at: i, updated_at: i } });
  res = await push(Array.from({ length: 51 }, (_, i) => item(i)));
  assert.equal(res.json().applied, 50);
  assert.match(res.json().rejected[0].error, /50 products/);

  // Only the Kirgasolve team can set a plan.
  assert.equal((await setPlan('basic', null, 'wrong')).statusCode, 404);
  assert.equal((await setPlan('basic')).statusCode, 200);

  // BizBasic: one cashier, no manager role, money accounts on.
  assert.equal((await addStaff('08034440002', 'manager')).statusCode, 403);
  assert.equal((await addStaff('08034440001', 'cashier')).statusCode, 201);
  res = await addStaff('08034440003', 'cashier');
  assert.equal(res.statusCode, 403);
  assert.match(res.json().error, /BizSuper/);
  res = await push([{ table: 'money_accounts', row: { ...accounts[0], opening_balance: 100, updated_at: accounts[0].updated_at + 2 } }]);
  assert.equal(res.json().applied, 1);
  const cashierLogin = () => app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08034440001', pin: '5555' } });
  const cashier = (await cashierLogin()).json().token as string;
  assert.equal((await app.inject({ method: 'GET', url: '/me', headers: auth(cashier) })).statusCode, 200);

  // When a paid plan runs out the shop works on Free: records stay, the staff login waits, the owner carries on.
  await setPlan('basic', 1000);
  assert.equal((await app.inject({ method: 'GET', url: '/me', headers: auth(cashier) })).statusCode, 401);
  assert.equal((await cashierLogin()).statusCode, 403);
  res = await app.inject({ method: 'GET', url: '/me', headers: auth(owner) });
  assert.equal(res.json().business.plan, 'free');
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) });
  assert.equal(res.json().changes.items.length, 50);
  await app.close();
});
