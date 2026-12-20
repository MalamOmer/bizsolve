import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';
import { memorySender } from '../src/sms.js';
import { memoryPusher } from '../src/push.js';
import { eveningJob, morningJob } from '../src/jobs.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });
const lastCode = (sms: ReturnType<typeof memorySender>) => sms.sent.at(-1)!.text.match(/\d{6}/)![0];
/** 9:30 AM and 8:30 PM in Lagos on 20 December 2026. */
const MORNING = Date.UTC(2026, 11, 20, 8, 30);
const EVENING = Date.UTC(2026, 11, 20, 19, 30);

test('sign-up needs a texted code, and a forgotten PIN is reset with one', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const sms = memorySender();
  const app = await buildApp({ db, jwtSecret: 'test-secret', sms, pusher: memoryPusher() });
  const signUp = { phone: '08035551234', email: 'ada@example.com', pin: '1234', ownerName: 'Ada', businessName: 'Ada Foods', agreed: true };

  assert.deepEqual((await app.inject({ method: 'GET', url: '/auth/options' })).json(), { codes: true });
  let res = await app.inject({ method: 'POST', url: '/auth/register', payload: signUp });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().needCode, true);

  res = await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: signUp.phone, purpose: 'signup' } });
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(sms.sent.length, 1);
  assert.equal(sms.sent[0]!.to, '+2348035551234');
  assert.match(sms.sent[0]!.text, /Kirgasolve/);
  const code = lastCode(sms);

  res = await app.inject({ method: 'POST', url: '/auth/register', payload: { ...signUp, code: code === '000000' ? '111111' : '000000' } });
  assert.equal(res.statusCode, 400);
  res = await app.inject({ method: 'POST', url: '/auth/register', payload: { ...signUp, code } });
  assert.equal(res.statusCode, 201, res.body);
  // A code works once.
  res = await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: signUp.phone, purpose: 'signup' } });
  assert.equal(res.statusCode, 409);

  // PIN reset: unknown numbers get nothing, a known one gets a code and a new PIN logs in.
  res = await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: '08035559999', purpose: 'pin' } });
  assert.equal(res.statusCode, 404);
  res = await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: signUp.phone, purpose: 'pin' } });
  assert.equal(res.statusCode, 200);
  res = await app.inject({ method: 'POST', url: '/auth/pin/reset', payload: { phone: signUp.phone, pin: '9876', code: lastCode(sms) } });
  assert.equal(res.statusCode, 200, res.body);
  assert.ok(res.json().token);
  assert.equal((await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: signUp.phone, pin: '1234' } })).statusCode, 401);
  assert.equal((await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: signUp.phone, pin: '9876' } })).statusCode, 200);

  // Three codes in 15 minutes, then a pause.
  await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: signUp.phone, purpose: 'pin' } });
  res = await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: signUp.phone, purpose: 'pin' } });
  assert.equal(res.statusCode, 200);
  res = await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: signUp.phone, purpose: 'pin' } });
  assert.equal(res.statusCode, 429);
});

test('without a Termii key, sign-up works as before and no code is asked', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret', sms: { ready: false, send: async () => ({ ok: false, error: 'off' }) }, pusher: memoryPusher() });
  assert.deepEqual((await app.inject({ method: 'GET', url: '/auth/options' })).json(), { codes: false });
  const res = await app.inject({ method: 'POST', url: '/auth/register', payload: { phone: '08035551234', email: 'ada@example.com', pin: '1234', ownerName: 'Ada', businessName: 'Ada Foods', agreed: true } });
  assert.equal(res.statusCode, 201);
  assert.equal((await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: '08035550000', purpose: 'signup' } })).statusCode, 503);
});

test('morning reminders and the evening summary go out once a day, within the plan allowance', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const sms = memorySender();
  const pusher = memoryPusher();
  const app = await buildApp({ db, jwtSecret: 'test-secret', adminKey: 'team-key', sms, pusher, cronSecret: 'cron-key' });

  await app.inject({ method: 'POST', url: '/auth/code', payload: { phone: '08035551234', purpose: 'signup' } });
  const owner = (await app.inject({
    method: 'POST', url: '/auth/register',
    payload: { phone: '08035551234', email: 'ada@example.com', pin: '1234', ownerName: 'Ada', businessName: 'Ada Foods', agreed: true, code: lastCode(sms) },
  })).json();
  const h = auth(owner.token);
  await app.inject({ method: 'PUT', url: `/admin/businesses/${owner.business.id}/plan`, headers: { 'x-admin-key': 'team-key' }, payload: { plan: 'super', until: null } });

  // A customer owes on a sent invoice whose reminder date has come.
  const customerId = randomUUID(), invoiceId = randomUUID(), saleId = randomUUID();
  const t = { created_at: 1, updated_at: 1 };
  let res = await app.inject({
    method: 'POST', url: '/sync/push', headers: h,
    payload: { changes: [
      { table: 'customers', row: { id: customerId, name: 'Bello Stores', phone: '08030000000', ...t } },
      { table: 'invoices', row: { id: invoiceId, kind: 'invoice', number: 'INV-0001', customer_id: customerId, issued_on: 1, due_on: MORNING, total: 900000, status: 'sent', sent_at: 1, sale_id: saleId, remind_on: MORNING - 3_600_000, ...t } },
      { table: 'sales', row: { id: saleId, receipt_no: 'INV-0001', customer_id: customerId, total: 900000, paid: 0, payment_method: 'credit', invoice_id: invoiceId, ...t } },
      { table: 'payments', row: { id: randomUUID(), customer_id: customerId, sale_id: saleId, amount: 400000, method: 'transfer', ...t } },
      { table: 'sales', row: { id: randomUUID(), receipt_no: 'R-1', total: 250000, paid: 250000, payment_method: 'cash', created_at: EVENING - 3_600_000, updated_at: EVENING - 3_600_000 } },
    ] },
  });
  assert.equal(res.json().applied, 5, res.body);

  // The owner's phone switches on notifications.
  res = await app.inject({ method: 'POST', url: '/push/subscribe', headers: h, payload: { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'k', auth: 'a' } } });
  assert.equal(res.statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/push/key' })).json().key, 'test-public-key');

  // The jobs need the secret when one is set.
  assert.equal((await app.inject({ method: 'GET', url: '/cron/morning' })).statusCode, 401);

  // Reminders are texted only once the owner switches them on.
  const codesSent = sms.sent.length;
  let report = await morningJob({ db, sms, pusher, appUrl: 'https://app.test', now: MORNING });
  assert.equal(report.texted, 0);
  assert.equal(sms.sent.length, codesSent);
  assert.equal(pusher.sent.length, 1);
  assert.match(pusher.sent[0]!.msg.body, /1 invoice is due a reminder/);
  assert.match(pusher.sent[0]!.msg.body, /owe/);
  // A second call the same day does nothing.
  report = await morningJob({ db, sms, pusher, appUrl: 'https://app.test', now: MORNING + 60_000 });
  assert.equal(report.businesses, 0);

  res = await app.inject({ method: 'PATCH', url: '/business', headers: h, payload: { auto_reminders: true, summary_sms: true } });
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(res.json().business.auto_reminders, true);
  report = await morningJob({ db, sms, pusher, appUrl: 'https://app.test', now: MORNING + 86_400_000 });
  assert.equal(report.texted, 1);
  const reminder = sms.sent.at(-1)!;
  assert.equal(reminder.to, '+2348030000000');
  assert.match(reminder.text, /INV-0001 has N5,000 left to pay/);
  assert.ok(reminder.text.includes(`https://app.test/i/${owner.business.id}/${invoiceId}`));

  // Too early in the evening, nothing; at 8:30 PM the summary goes out as a notification and a text.
  report = await eveningJob({ db, sms, pusher, appUrl: 'https://app.test', now: MORNING });
  assert.equal(report.businesses, 0);
  report = await eveningJob({ db, sms, pusher, appUrl: 'https://app.test', now: EVENING });
  assert.equal(report.businesses, 1);
  assert.equal(report.texted, 1);
  assert.match(pusher.sent.at(-1)!.msg.body, /Sales N2,500 \(1\)/);
  assert.equal(sms.sent.at(-1)!.to, '+2348035551234');
  report = await eveningJob({ db, sms, pusher, appUrl: 'https://app.test', now: EVENING + 60_000 });
  assert.equal(report.businesses, 0);

  res = await app.inject({ method: 'GET', url: '/business/texts', headers: h });
  assert.deepEqual(res.json(), { ready: true, used: 2, limit: 100 });
});
