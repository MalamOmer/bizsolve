import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('business details, invoices and quotes, and fuller customer records', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const reg = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { phone: '08055550000', email: 'inv@example.com', pin: '1234', ownerName: 'Hauwa', businessName: 'Hauwa Fabrics' },
  });
  const owner = reg.json().token as string;
  const push = (token: string, changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(token), payload: { changes } });
  const patch = (token: string, payload: unknown) => app.inject({ method: 'PATCH', url: '/business', headers: auth(token), payload });
  const t = { created_at: 1, updated_at: 1 };

  // The owner sets the details printed on receipts and invoices.
  let res = await patch(owner, {
    address: '12 IBB Way, Katsina', email: 'Sales@Hauwa.ng', receipt_note: 'Thank you for buying', bank_name: 'GTBank',
    bank_account_name: 'Hauwa Fabrics', bank_account_no: '0123456789', tin: '12345678-0001', cac: 'BN 1234567',
    invoice_prefix: 'HF', invoice_due_days: 14, invoice_style: 'bold', invoice_color: '#aa3300',
    logo: 'data:image/png;base64,iVBORw0KGgo=',
  });
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(res.json().business.email, 'sales@hauwa.ng');
  const me = (await app.inject({ method: 'GET', url: '/me', headers: auth(owner) })).json();
  assert.equal(me.business.bank_account_no, '0123456789');
  assert.equal(me.business.invoice_prefix, 'HF');
  assert.equal(me.business.invoice_due_days, 14);

  // Bad details are refused with plain words, and a field outside the list is ignored.
  res = await patch(owner, { bank_account_no: '12345' });
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /10 digits/);
  res = await patch(owner, { logo: 'javascript:alert(1)' });
  assert.equal(res.statusCode, 400);
  res = await patch(owner, { plan: 'premium' });
  assert.equal(res.statusCode, 400);
  assert.equal((await db.query<any>('SELECT plan FROM businesses')).rows[0].plan, 'free');

  // Customers carry an address and email on every plan.
  const customerId = randomUUID();
  res = await push(owner, [{ table: 'customers', row: { id: customerId, name: 'Bello Stores', phone: '+2348030000000', address: 'Central Market', email: 'bello@example.com', ...t } }]);
  assert.equal(res.json().applied, 1, res.body);

  // On Free, invoices point to BizSuper.
  const quoteId = randomUUID();
  const quote = { id: quoteId, kind: 'quote', number: 'QT-0001', customer_id: customerId, issued_on: 2, total: 900000, status: 'sent', ...t };
  res = await push(owner, [{ table: 'invoices', row: quote }]);
  assert.equal(res.json().applied, 0);
  assert.match(res.json().rejected[0].error, /BizSuper/);

  await db.query("UPDATE businesses SET plan = 'super'");
  const fresh = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08055550000', pin: '1234' } })).json().token as string;

  // A quote turned into an invoice: the invoice is also a sale on credit, and a payment is tied to that sale.
  const invoiceId = randomUUID();
  const saleId = randomUUID();
  res = await push(fresh, [
    { table: 'invoices', row: quote },
    { table: 'invoice_items', row: { id: randomUUID(), invoice_id: quoteId, name: 'Ankara 6 yards', qty: 3, unit_price: 300000, ...t } },
    { table: 'invoices', row: { ...quote, status: 'accepted', updated_at: 2 } },
    { table: 'invoices', row: { id: invoiceId, kind: 'invoice', number: 'HF-0001', customer_id: customerId, issued_on: 3, due_on: 9, total: 900000, status: 'sent', sent_at: 3, sale_id: saleId, quote_id: quoteId, remind_on: 9, ...t } },
    { table: 'invoice_items', row: { id: randomUUID(), invoice_id: invoiceId, name: 'Ankara 6 yards', qty: 1.5, unit_price: 600000, ...t } },
    { table: 'sales', row: { id: saleId, receipt_no: 'HF-0001', customer_id: customerId, total: 900000, paid: 0, payment_method: 'credit', invoice_id: invoiceId, ...t } },
    { table: 'payments', row: { id: randomUUID(), customer_id: customerId, sale_id: saleId, amount: 400000, method: 'transfer', ...t } },
  ]);
  assert.equal(res.json().applied, 7, res.body);

  // Quantity must be more than nothing.
  res = await push(fresh, [{ table: 'invoice_items', row: { id: randomUUID(), invoice_id: invoiceId, name: 'Bad', qty: 0, unit_price: 1, ...t } }]);
  assert.equal(res.json().applied, 0);

  // A cashier cannot write invoices or see them, and cannot change the business details.
  await app.inject({ method: 'POST', url: '/staff', headers: auth(fresh), payload: { name: 'Sani', phone: '08055550001', role: 'cashier', pin: '5555' } });
  const cashier = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08055550001', pin: '5555' } })).json().token as string;
  res = await push(cashier, [{ table: 'invoices', row: { ...quote, id: randomUUID() } }]);
  assert.equal(res.json().applied, 0);
  assert.equal((await patch(cashier, { address: 'Somewhere' })).statusCode, 403);
  let view = (await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(cashier) })).json().changes;
  assert.equal(view.invoices, undefined);
  assert.equal(view.customers[0].address, 'Central Market');

  // The owner pulls the invoice back with its quantity as a number and who made it.
  view = (await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(fresh) })).json().changes;
  const inv = view.invoices.find((i: any) => i.id === invoiceId);
  assert.equal(inv.quote_id, quoteId);
  assert.ok(inv.created_by);
  assert.equal(view.invoice_items.find((i: any) => i.invoice_id === invoiceId).qty, 1.5);
  assert.equal(view.sales[0].invoice_id, invoiceId);
  assert.equal(view.invoices.find((i: any) => i.id === quoteId).status, 'accepted');
  await app.close();
});

test('the owner can delete the whole business with their PIN; nothing is left', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const reg = await app.inject({ method: 'POST', url: '/auth/register', payload: { phone: '08039990000', email: 'del@example.com', pin: '1234', ownerName: 'Bala', businessName: 'Bala Stores', agreed: true } });
  assert.equal(reg.statusCode, 201, reg.body);
  const token = reg.json().token as string;
  const h = { authorization: `Bearer ${token}` };
  const t = Date.now();
  await app.inject({ method: 'POST', url: '/sync/push', headers: h, payload: { changes: [{ table: 'customers', row: { id: crypto.randomUUID(), name: 'Ada', phone: '', note: '', created_at: t, updated_at: t, deleted: false } }] } });
  const agreed = await db.query('SELECT terms_agreed_at FROM users');
  assert.ok(Number(agreed.rows[0].terms_agreed_at) > 0);

  let res = await app.inject({ method: 'DELETE', url: '/business', headers: h, payload: { pin: '9999' } });
  assert.equal(res.statusCode, 403);
  res = await app.inject({ method: 'DELETE', url: '/business', headers: h, payload: { pin: '1234' } });
  assert.equal(res.statusCode, 200, res.body);
  for (const table of ['businesses', 'users', 'customers', 'money_accounts']) {
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM ${table}`);
    assert.equal(rows[0].n, 0, table);
  }
  res = await app.inject({ method: 'GET', url: '/me', headers: h });
  assert.equal(res.statusCode, 401);
});
