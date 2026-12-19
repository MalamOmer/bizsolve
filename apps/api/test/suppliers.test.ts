import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('stock and suppliers: purchases, supplier payments, new item fields and the plan rules', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const reg = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { phone: '08044440000', email: 'buy@example.com', pin: '1234', ownerName: 'Musa', businessName: 'Musa Provisions' },
  });
  const owner = reg.json().token as string;
  const push = (token: string, changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(token), payload: { changes } });
  const t = { created_at: 1, updated_at: 1 };

  // Items carry a code, category, pack and wholesale price on every plan.
  const itemId = randomUUID();
  let res = await push(owner, [{ table: 'items', row: { id: itemId, name: 'Peak Milk', cost_price: 45000, sell_price: 50000, code: '6001', category: 'Provisions', pack_unit: 'carton', pack_size: 24, wholesale_price: 47000, wholesale_min: 12, ...t } }]);
  assert.equal(res.json().applied, 1, res.body);

  // On Free, suppliers and purchases point to BizSuper.
  const supplierId = randomUUID();
  res = await push(owner, [{ table: 'suppliers', row: { id: supplierId, name: 'Dangote Depot', ...t } }]);
  assert.equal(res.json().applied, 0);
  assert.match(res.json().rejected[0].error, /BizSuper/);

  await db.query("UPDATE businesses SET plan = 'super'");
  const fresh = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08044440000', pin: '1234' } })).json().token as string;
  const purchaseId = randomUUID();
  res = await push(fresh, [
    { table: 'suppliers', row: { id: supplierId, name: 'Dangote Depot', phone: '+2348011112222', opening_balance: 1000000, ...t } },
    { table: 'purchases', row: { id: purchaseId, supplier_id: supplierId, total: 1080000, paid: 500000, method: 'cash', ref: 'INV-9', bought_on: 2, ...t } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: 24, reason: 'purchase', purchase_id: purchaseId, unit_cost: 45000, ...t } },
    { table: 'supplier_payments', row: { id: randomUUID(), supplier_id: supplierId, amount: 300000, method: 'transfer', paid_on: 3, ...t } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: -1, reason: 'expired', note: 'Past date', ...t } },
  ]);
  assert.equal(res.json().applied, 5, res.body);

  // Paying more than the total is refused.
  res = await push(fresh, [{ table: 'purchases', row: { id: randomUUID(), total: 100, paid: 200, method: 'cash', bought_on: 2, ...t } }]);
  assert.equal(res.json().rejected.length, 1);

  // A storekeeper records expired stock and sees suppliers, but cannot buy or pay a supplier.
  await app.inject({ method: 'POST', url: '/staff', headers: auth(fresh), payload: { name: 'Ali', phone: '08044440001', role: 'storekeeper', pin: '5555' } });
  const keeper = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08044440001', pin: '5555' } })).json().token as string;
  res = await push(keeper, [
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: -2, reason: 'theft', ...t } },
    { table: 'purchases', row: { id: randomUUID(), total: 100, paid: 0, method: 'cash', bought_on: 2, ...t } },
    { table: 'stock_moves', row: { id: randomUUID(), item_id: itemId, qty_change: 5, reason: 'purchase', unit_cost: 1, ...t } },
    { table: 'supplier_payments', row: { id: randomUUID(), supplier_id: supplierId, amount: 1, method: 'cash', paid_on: 3, ...t } },
  ]);
  assert.equal(res.json().applied, 1, res.body);
  let view = (await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(keeper) })).json().changes;
  assert.equal(view.suppliers.length, 1);
  assert.equal(view.purchases, undefined);
  assert.equal(view.supplier_payments, undefined);

  // The owner pulls everything back, with numbers as numbers and who recorded each purchase.
  view = (await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(fresh) })).json().changes;
  const item = view.items.find((i: any) => i.id === itemId);
  assert.equal(item.pack_size, 24);
  assert.equal(item.wholesale_min, 12);
  assert.equal(item.wholesale_price, 47000);
  assert.equal(view.purchases[0].ref, 'INV-9');
  assert.ok(view.purchases[0].created_by);
  const bought = view.stock_moves.find((m: any) => m.reason === 'purchase');
  assert.equal(bought.unit_cost, 45000);
  assert.equal(bought.purchase_id, purchaseId);
  await app.close();
});
