import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { migrate, openDb } from '../src/db.js';

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

test('money accounts: each business starts with cash, bank and POS; moves follow the role rules', async () => {
  const db = await openDb({ databaseUrl: '', pgliteDir: 'memory' });
  await migrate(db);
  const app = await buildApp({ db, jwtSecret: 'test-secret' });
  const reg = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { phone: '08032220000', email: 'money@example.com', pin: '1234', ownerName: 'Bala', businessName: 'Bala Phones' },
  });
  const owner = reg.json().token as string;
  await db.query("UPDATE businesses SET plan = 'super'");
  await app.inject({ method: 'POST', url: '/staff', headers: auth(owner), payload: { name: 'Ada', phone: '08032220001', role: 'cashier', pin: '5555' } });
  const cashier = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '08032220001', pin: '5555' } })).json().token as string;

  let res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) });
  const accounts = res.json().changes.money_accounts as any[];
  assert.equal(accounts.length, 3);
  const cash = accounts.find((a) => a.kind === 'cash');
  const bank = accounts.find((a) => a.kind === 'bank');

  const push = (token: string, changes: unknown[]) => app.inject({ method: 'POST', url: '/sync/push', headers: auth(token), payload: { changes } });
  const move = (extra: Record<string, unknown>) => ({
    table: 'money_moves',
    row: { id: randomUUID(), kind: 'transfer', account_id: cash.id, to_account_id: bank.id, amount: 5000000, happened_on: 5, created_at: 5, updated_at: 5, ...extra },
  });

  // The owner sets an opening balance, moves cash to the bank, and takes money out.
  res = await push(owner, [
    { table: 'money_accounts', row: { ...cash, opening_balance: 2000000, updated_at: cash.updated_at + 1 } },
    move({}),
    move({ kind: 'owner_out', to_account_id: null, amount: 100000 }),
    move({ to_account_id: cash.id }), // a move needs two different accounts
  ]);
  assert.equal(res.json().applied, 3, res.body);
  assert.equal(res.json().rejected.length, 1);

  // A cashier cannot move money, but can say which account a transfer sale went to.
  const saleId = randomUUID();
  res = await push(cashier, [
    move({}),
    { table: 'sales', row: { id: saleId, receipt_no: 'C1', total: 300000, paid: 300000, payment_method: 'transfer', account_id: bank.id, created_at: 6, updated_at: 6 } },
  ]);
  assert.equal(res.json().applied, 1, res.body);
  assert.equal(res.json().rejected[0].table, 'money_moves');

  // The cashier sees account names but not balances or money moves.
  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(cashier) });
  const view = res.json().changes;
  assert.equal(view.money_accounts.find((a: any) => a.id === cash.id).opening_balance, 0);
  assert.equal(view.money_moves, undefined);

  res = await app.inject({ method: 'GET', url: '/sync/pull?since=0', headers: auth(owner) });
  const ownerView = res.json().changes;
  assert.equal(ownerView.money_accounts.find((a: any) => a.id === cash.id).opening_balance, 2000000);
  assert.equal(ownerView.money_moves.length, 2);
  assert.equal(ownerView.sales[0].account_id, bank.id);
  await app.close();
  await db.close();
});
