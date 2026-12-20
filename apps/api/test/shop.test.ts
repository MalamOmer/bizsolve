import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';
import { slugify } from '../src/routes/shop.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('slugify makes a short link name', () => {
  assert.equal(slugify('Al-Amin Stores'), 'al-amin-stores');
  assert.equal(slugify('  Mama Ngozi’s Kitchen!! '), 'mama-ngozi-s-kitchen');
  assert.equal(slugify('Café Élan'), 'cafe-elan');
});

test('the WhatsApp catalogue link shows prices and stock, and nothing private', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const register = async (phone: string, businessName: string) =>
    (await app.inject({ method: 'POST', url: '/auth/register', payload: { phone, email: `${phone}@example.com`, pin: '1234', ownerName: 'Musa', businessName } })).json().token as string;
  const owner = await register('08066660001', 'Al-Amin Stores');
  const other = await register('08066660002', 'Al Amin Stores');

  const a = randomUUID();
  const b = randomUUID();
  const changes = [
    { table: 'items', row: { id: a, name: 'Peak Milk', unit: 'tin', cost_price: 80000, sell_price: 95000, low_stock_at: 2, created_at: 1, updated_at: 1 } },
    { table: 'items', row: { id: b, name: 'Dangote Sugar', unit: 'pack', cost_price: 120000, sell_price: 140000, low_stock_at: 2, created_at: 1, updated_at: 1 } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: a, qty_change: 6, reason: 'restock', created_at: 1, updated_at: 1 } },
  ];
  let res = await app.inject({ method: 'POST', url: '/sync/push', headers: auth(owner), payload: { changes } });
  assert.equal(res.json().applied, 3, res.body);

  // Closed until the owner turns it on.
  res = await app.inject({ method: 'GET', url: '/shop/al-amin-stores' });
  assert.equal(res.statusCode, 404);

  res = await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(owner), payload: { on: true } });
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(res.json().business.shop_slug, 'al-amin-stores');
  assert.equal(res.json().business.shop_on, true);

  // A second business with a similar name gets its own link.
  res = await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(other), payload: { on: true } });
  assert.match(res.json().business.shop_slug, /^al-amin-stores-[0-9a-f]{4}$/);
  // It cannot take a name already in use, or one kept for Kirgasolve.
  res = await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(other), payload: { on: true, slug: 'al-amin-stores' } });
  assert.equal(res.statusCode, 409);
  res = await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(other), payload: { on: true, slug: 'admin' } });
  assert.equal(res.statusCode, 400);
  res = await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(other), payload: { on: true, slug: 'Bad Name!' } });
  assert.equal(res.statusCode, 400);

  // Anyone with the link sees names, selling prices and whether each is in stock.
  res = await app.inject({ method: 'GET', url: '/shop/Al-Amin-Stores' });
  assert.equal(res.statusCode, 200, res.body);
  const page = res.json();
  assert.equal(page.shop.name, 'Al-Amin Stores');
  assert.deepEqual(page.items.map((i: any) => [i.name, i.price, i.available]), [['Dangote Sugar', 140000, false], ['Peak Milk', 95000, true]]);
  assert.ok(!res.body.includes('cost_price') && !res.body.includes('80000'), 'buying prices stay private');
  // Only this business's products.
  res = await app.inject({ method: 'GET', url: `/shop/${(await app.inject({ method: 'GET', url: '/me', headers: auth(other) })).json().business.shop_slug}` });
  assert.equal(res.json().items.length, 0);

  // Turning it off closes the link; turning it back on keeps the same name.
  await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(owner), payload: { on: false } });
  assert.equal((await app.inject({ method: 'GET', url: '/shop/al-amin-stores' })).statusCode, 404);
  res = await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(owner), payload: { on: true } });
  assert.equal(res.json().business.shop_slug, 'al-amin-stores');

  await app.close();
  await db.close();
});
