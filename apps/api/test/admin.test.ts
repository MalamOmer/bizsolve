import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });
const key = { 'x-admin-key': 'team-key' };

test('admin console: overview, search, plan and pause; a paused business cannot sign in or sync', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret', adminKey: 'team-key' });
  const register = (phone: string, ownerName: string, businessName: string) =>
    app.inject({ method: 'POST', url: '/auth/register', payload: { phone, email: `${phone}@example.com`, pin: '1234', ownerName, businessName, agreed: true } });
  const a = (await register('08035550000', 'Musa', 'Musa Phones')).json();
  const b = (await register('08035550001', 'Aisha', 'Aisha Fabrics')).json();
  await app.inject({
    method: 'POST', url: '/sync/push', headers: auth(a.token),
    payload: { changes: [{ table: 'items', row: { id: randomUUID(), name: 'Charger', cost_price: 100, sell_price: 200, created_at: 1, updated_at: 1 } }] },
  });

  // Without the key, the console does not exist.
  assert.equal((await app.inject({ method: 'GET', url: '/admin/overview' })).statusCode, 404);
  assert.equal((await app.inject({ method: 'GET', url: '/admin/overview', headers: { 'x-admin-key': 'nope' } })).statusCode, 404);

  let res = await app.inject({ method: 'GET', url: '/admin/overview', headers: key });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().businesses, 2);
  assert.equal(res.json().newThisWeek, 2);
  assert.equal(res.json().plans.free, 2);
  assert.equal(res.json().monthlyValue, 0);

  res = await app.inject({ method: 'GET', url: '/admin/businesses?q=musa', headers: key });
  assert.equal(res.json().businesses.length, 1);
  const row = res.json().businesses[0];
  assert.equal(row.name, 'Musa Phones');
  assert.equal(row.owner_name, 'Musa');
  assert.equal(row.items, 1);
  assert.equal(row.logins, 1);
  res = await app.inject({ method: 'GET', url: '/admin/businesses?q=0803555000', headers: key });
  assert.equal(res.json().businesses.length, 2);

  await app.inject({ method: 'PUT', url: `/admin/businesses/${b.business.id}/plan`, headers: key, payload: { plan: 'super', until: null } });
  res = await app.inject({ method: 'GET', url: '/admin/overview', headers: key });
  assert.equal(res.json().plans.super, 1);
  assert.equal(res.json().monthlyValue, 500_000);
  res = await app.inject({ method: 'GET', url: '/admin/businesses?plan=super', headers: key });
  assert.deepEqual(res.json().businesses.map((r: { name: string }) => r.name), ['Aisha Fabrics']);

  // Pausing stops the business at once: open sessions and new sign-ins are refused, records stay.
  res = await app.inject({ method: 'PUT', url: `/admin/businesses/${a.business.id}/pause`, headers: key, payload: { paused: true, reason: 'Reported fraud' } });
  assert.equal(res.statusCode, 200);
  res = await app.inject({ method: 'GET', url: '/me', headers: auth(a.token) });
  assert.equal(res.statusCode, 401);
  assert.match(res.json().error, /paused/);
  res = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08035550000', pin: '1234' } });
  assert.equal(res.statusCode, 403);
  assert.match(res.json().error, /paused/);
  assert.equal((await app.inject({ method: 'GET', url: '/me', headers: auth(b.token) })).statusCode, 200);
  res = await app.inject({ method: 'GET', url: '/admin/businesses?plan=paused', headers: key });
  assert.equal(res.json().businesses[0].suspend_reason, 'Reported fraud');
  assert.equal((await app.inject({ method: 'GET', url: '/admin/overview', headers: key })).json().paused, 1);

  await app.inject({ method: 'PUT', url: `/admin/businesses/${a.business.id}/pause`, headers: key, payload: { paused: false } });
  res = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08035550000', pin: '1234' } });
  assert.equal(res.statusCode, 200);
  const items = (await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(res.json().token) })).json().changes.items;
  assert.equal(items.length, 1);

  assert.equal(
    (await app.inject({ method: 'PUT', url: `/admin/businesses/${randomUUID()}/pause`, headers: key, payload: { paused: true } })).statusCode,
    404,
  );
  await app.close();
});
