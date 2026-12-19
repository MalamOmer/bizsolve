import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('online invoice: the customer sees it, the first visit marks it viewed, drafts stay private', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const reg = await app.inject({ method: 'POST', url: '/auth/register', payload: { phone: '08066660000', email: 'view@example.com', pin: '1234', ownerName: 'Musa', businessName: 'Musa Building' } });
  const owner = reg.json().token as string;
  const bid = reg.json().business.id as string;
  await db.query("UPDATE businesses SET plan = 'super'");
  const push = (changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(owner), payload: { changes } });
  const t = { created_at: 1, updated_at: 1 };
  const customerId = randomUUID();
  const saleId = randomUUID();
  const invoiceId = randomUUID();
  const draftId = randomUUID();
  let res = await push([
    { table: 'customers', row: { id: customerId, name: 'Kabir Contractors', phone: '08011112222', ...t } },
    { table: 'sales', row: { id: saleId, receipt_no: 'MB-0001', customer_id: customerId, total: 500000, paid: 100000, payment_method: 'credit', invoice_id: invoiceId, ...t } },
    { table: 'payments', row: { id: randomUUID(), customer_id: customerId, sale_id: saleId, amount: 150000, method: 'transfer', ...t } },
    { table: 'invoices', row: { id: invoiceId, kind: 'invoice', number: 'MB-0001', customer_id: customerId, issued_on: 3, due_on: 9, total: 500000, status: 'sent', sent_at: 3, sale_id: saleId, ...t } },
    { table: 'invoice_items', row: { id: randomUUID(), invoice_id: invoiceId, name: 'Cement 50kg', qty: 50, unit_price: 10000, ...t } },
    { table: 'invoices', row: { id: draftId, kind: 'invoice', number: 'MB-0002', customer_id: customerId, issued_on: 3, total: 1000, status: 'draft', ...t } },
  ]);
  assert.equal(res.json().applied, 6, res.body);

  // Before anyone opens it, the phone sees no view.
  let pull = (await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) })).json();
  const cursor = pull.cursor;
  assert.equal(pull.changes.invoices.find((i: any) => i.id === invoiceId).viewed_at, null);

  // A staff phone opening the link does not count as the customer viewing it.
  res = await app.inject({ method: 'GET', url: `/public/invoice/${bid}/${invoiceId}`, headers: auth(owner) });
  assert.equal(res.statusCode, 200);
  pull = (await app.inject({ method: 'GET', url: `/sync/pull?since=${cursor}`, headers: auth(owner) })).json();
  assert.equal(pull.changes.invoices?.length ?? 0, 0);

  // The customer opens it: they see the items, what is paid and the bank details, and nothing private.
  res = await app.inject({ method: 'GET', url: `/public/invoice/${bid}/${invoiceId}` });
  assert.equal(res.statusCode, 200, res.body);
  const view = res.json();
  assert.equal(view.business.name, 'Musa Building');
  assert.equal(view.invoice.customer, 'Kabir Contractors');
  assert.equal(view.invoice.paid, 250000);
  assert.deepEqual(view.items, [{ name: 'Cement 50kg', qty: 50, unit_price: 10000 }]);
  assert.ok(!JSON.stringify(view).includes('08011112222'), 'the customer phone is not shown');

  // The phone learns it was viewed on its next sync, and a later push from the phone does not wipe it.
  pull = (await app.inject({ method: 'GET', url: `/sync/pull?since=${cursor}`, headers: auth(owner) })).json();
  const viewedAt = pull.changes.invoices.find((i: any) => i.id === invoiceId).viewed_at;
  assert.ok(viewedAt > 0);
  res = await push([{ table: 'invoices', row: { id: invoiceId, kind: 'invoice', number: 'MB-0001', customer_id: customerId, issued_on: 3, due_on: 9, total: 500000, status: 'sent', sent_at: 3, sale_id: saleId, reminded_at: 5, viewed_at: null, created_at: 1, updated_at: 5 } }]);
  assert.equal(res.json().applied, 1, res.body);
  const again = await db.query<{ viewed_at: string }>('SELECT viewed_at FROM invoices WHERE id = $1', [invoiceId]);
  assert.equal(Number(again.rows[0]!.viewed_at), Number(viewedAt));

  // Drafts, unknown ids, another business's id and bad links all say the link is not open.
  for (const url of [`/public/invoice/${bid}/${draftId}`, `/public/invoice/${bid}/${randomUUID()}`, `/public/invoice/${randomUUID()}/${invoiceId}`, '/public/invoice/x/y']) {
    res = await app.inject({ method: 'GET', url });
    assert.equal(res.statusCode, 404, url);
  }
});
