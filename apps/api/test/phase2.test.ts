import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('phase 2: manager approval, activity log, new tables and the plan and role rules', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const register = async (phone: string, email: string) =>
    (await app.inject({ method: 'POST', url: '/auth/register', payload: { phone, email, pin: '1234', ownerName: 'Amina', businessName: 'Amina Stores' } })).json().token as string;
  const owner = await register('08030000901', 'p2@example.com');
  await db.query("UPDATE businesses SET plan = 'premium'");
  await app.inject({ method: 'POST', url: '/staff', headers: auth(owner), payload: { name: 'Sani', phone: '08030000902', role: 'cashier', pin: '2222' } });
  const cashier = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08030000902', pin: '2222' } })).json().token as string;
  const push = (who: string, changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(who), payload: { changes } });
  const sale = (extra: Record<string, unknown>) => ({ table: 'sales', row: { id: randomUUID(), receipt_no: 'R-' + Math.random(), total: 900, paid: 900, payment_method: 'cash', discount: 100, created_at: 1, updated_at: 1, ...extra } });

  // A cashier's discount is refused alone, and allowed with the owner's PIN.
  let res = await push(cashier, [sale({})]);
  assert.equal(res.json().applied, 0, res.body);
  res = await app.inject({ method: 'POST', url: '/approve', headers: auth(cashier), payload: { pin: '9999' } });
  assert.equal(res.statusCode, 401);
  res = await app.inject({ method: 'POST', url: '/approve', headers: auth(cashier), payload: { pin: '1234' } });
  assert.equal(res.statusCode, 200, res.body);
  const approval = res.json().approval as string;
  // The approval note is never a login.
  res = await app.inject({ method: 'GET', url: '/me', headers: { authorization: 'Bearer ' + approval } });
  assert.equal(res.statusCode, 401);
  res = await push(cashier, [sale({ approval })]);
  assert.equal(res.json().applied, 1, res.body);

  // Shifts and drawer moves for the cashier; payroll is refused to the cashier.
  const shift = randomUUID();
  res = await push(cashier, [
    { table: 'shifts', row: { id: shift, opened_at: 1, opening_cash: 500000, created_at: 1, updated_at: 1 } },
    { table: 'drawer_moves', row: { id: randomUUID(), shift_id: shift, kind: 'out', amount: 2000, reason: 'Change', happened_on: 2, created_at: 2, updated_at: 2 } },
    { table: 'payslips', row: { id: randomUUID(), staff_id: randomUUID(), period: '2026-12', net: 1, method: 'cash', paid_on: 1, created_at: 1, updated_at: 1 } },
  ]);
  assert.equal(res.json().applied, 2, res.body);

  // The owner writes the new tables and reads them back with lists intact.
  const staff = randomUUID();
  res = await push(owner, [
    { table: 'staff_members', row: { id: staff, name: 'Musa', pay: 5000000, commission_pct: 2.5, created_at: 1, updated_at: 1 } },
    { table: 'purchase_orders', row: { id: randomUUID(), number: 'PO-1', ordered_on: 1, lines: [{ item_id: null, name: 'Rice', qty: 5, unit_cost: 100 }], created_at: 1, updated_at: 1 } },
    { table: 'discount_codes', row: { id: randomUUID(), code: 'XMAS10', value: 10, created_at: 1, updated_at: 1 } },
    { table: 'customer_groups', row: { id: randomUUID(), name: 'Wholesale', discount_pct: 5, created_at: 1, updated_at: 1 } },
  ]);
  assert.equal(res.json().applied, 4, res.body);
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) });
  const pulled = res.json().changes;
  assert.equal(pulled.staff_members[0].commission_pct, 2.5);
  assert.equal(pulled.purchase_orders[0].lines[0].name, 'Rice');
  assert.ok(pulled.sales.some((s: any) => s.approved_by), 'the approver is recorded');
  assert.equal(pulled.sales[0].approval, undefined);

  // The cashier never receives pay records.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(cashier) });
  assert.equal(res.json().changes.staff_members, undefined);

  // The activity log names who did what, for the owner only.
  res = await app.inject({ method: 'GET', url: '/activity', headers: auth(owner) });
  const log = res.json().activity as any[];
  assert.ok(log.some((a) => a.summary.includes('approved by a manager')), JSON.stringify(log));
  assert.ok(log.some((a) => a.table_name === 'shifts'));
  res = await app.inject({ method: 'GET', url: '/activity', headers: auth(cashier) });
  assert.equal(res.statusCode, 403);

  // A free plan cannot write payroll.
  const free = await register('08030000903', 'p3@example.com');
  res = await push(free, [{ table: 'staff_members', row: { id: randomUUID(), name: 'A', created_at: 1, updated_at: 1 } }]);
  assert.equal(res.json().applied, 0);

  // Several shops on one phone: open a second shop, list both, switch, and log in by picking one.
  res = await app.inject({ method: 'POST', url: '/auth/shops', headers: auth(owner), payload: { businessName: 'Amina Fabrics' } });
  assert.equal(res.statusCode, 201, res.body);
  const second = res.json().token as string;
  res = await app.inject({ method: 'GET', url: '/auth/shops', headers: auth(second) });
  assert.equal(res.json().shops.length, 2);
  res = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08030000901', pin: '1234' } });
  const choose = res.json().choose as { business_id: string; name: string }[];
  assert.equal(choose.length, 2);
  res = await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08030000901', pin: '1234', business_id: choose[1]!.business_id } });
  assert.equal(res.json().business.name, 'Amina Fabrics');
  res = await app.inject({ method: 'POST', url: '/auth/switch', headers: auth(second), payload: { business_id: choose[0]!.business_id } });
  assert.equal(res.json().business.name, 'Amina Stores');
  // The second shop has its own records.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(second) });
  assert.equal(res.json().changes.staff_members, undefined);

  // Online orders: prices come from the shop's records and the discount code is checked on the server.
  const item = randomUUID();
  await push(owner, [{ table: 'items', row: { id: item, name: 'Ankara', cost_price: 100000, sell_price: 300000, promo_price: 250000, created_at: 1, updated_at: 1 } }]);
  await app.inject({ method: 'PUT', url: '/business/shop', headers: auth(owner), payload: { on: true, slug: 'amina-stores' } });
  res = await app.inject({ method: 'GET', url: '/shop/amina-stores' });
  assert.equal(res.json().items[0].price, 250000);
  assert.equal(res.json().shop.ordering, true);
  res = await app.inject({ method: 'POST', url: '/shop/amina-stores/order', payload: { name: 'Bello', phone: '08031112222', lines: [{ id: item, qty: 2 }], code: 'xmas10' } });
  assert.equal(res.statusCode, 201, res.body);
  assert.deepEqual(res.json().order, { number: 'W-0001', subtotal: 500000, discount: 50000, total: 450000 });
  res = await app.inject({ method: 'POST', url: '/shop/amina-stores/order', payload: { name: 'Bello', phone: '08031112222', lines: [{ id: item, qty: 1 }], code: 'NOPE' } });
  assert.equal(res.statusCode, 400);

  // Support sees records only after the owner turns support access on.
  const bid = choose[0]!.business_id;
  const admin = await buildApp({ db, jwtSecret: 'test-secret', adminKey: 'team-key' });
  res = await admin.inject({ method: 'GET', url: `/admin/businesses/${bid}/support`, headers: { 'x-admin-key': 'team-key' } });
  assert.equal(res.statusCode, 403);
  await app.inject({ method: 'PATCH', url: '/business', headers: auth(owner), payload: { support_until: Date.now() + 86_400_000 } });
  res = await admin.inject({ method: 'GET', url: `/admin/businesses/${bid}/support`, headers: { 'x-admin-key': 'team-key' } });
  assert.equal(res.statusCode, 200, res.body);
  await admin.close();
  await app.close();
});
