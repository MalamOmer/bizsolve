import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balances, buildJournal, cashBook, profitAndLoss, trialBalance, type LedgerInput } from '../src/lib/ledger.ts';

const base = (id: string, at: number) => ({ id, created_at: at, updated_at: at, deleted: false });
const DAY = 86_400_000;
const d1 = Date.UTC(2027, 0, 4, 9);
const d2 = d1 + DAY;

function shop(): LedgerInput {
  return {
    moneyAccounts: [
      { ...base('cash', 1), name: 'Cash', kind: 'cash', opening_balance: 10_000_00, archived: false },
      { ...base('gtb', 2), name: 'GTBank', kind: 'bank', opening_balance: 0, archived: false },
      { ...base('opay', 3), name: 'OPay', kind: 'mobile', opening_balance: 0, archived: false },
      { ...base('pos', 4), name: 'POS', kind: 'pos', opening_balance: 0, archived: false },
    ],
    items: [{ ...base('rice', 1), name: 'Rice 50kg', unit: 'bag', cost_price: 60_000_00, sell_price: 70_000_00, low_stock_at: 1, archived: false }],
    stockMoves: [
      { ...base('m1', d1 - 1000), item_id: 'rice', qty_change: 5, reason: 'restock', sale_id: null, note: '' },
      { ...base('m2', d1 + 10), item_id: 'rice', qty_change: -1, reason: 'sale', sale_id: 's1', note: '' },
      { ...base('m3', d2), item_id: 'rice', qty_change: -1, reason: 'damage', sale_id: null, note: '' },
    ],
    sales: [
      // Cash sale of one bag.
      { ...base('s1', d1 + 10), receipt_no: 'A1', customer_id: null, total: 70_000_00, paid: 70_000_00, payment_method: 'cash', note: '' },
      // Credit sale with 5,000 paid now and 15,000 owed.
      { ...base('s2', d1 + 20), receipt_no: 'A2', customer_id: 'c1', total: 20_000_00, paid: 5_000_00, payment_method: 'credit', note: '' },
      // Transfer sale with no account named: goes to the first bank account.
      { ...base('s3', d1 + 30), receipt_no: 'A3', customer_id: null, total: 3_000_00, paid: 3_000_00, payment_method: 'transfer', note: '' },
      // Transfer sale into OPay.
      { ...base('s4', d2), receipt_no: 'A4', customer_id: null, total: 2_000_00, paid: 2_000_00, payment_method: 'transfer', account_id: 'opay', note: '' },
      // A deleted sale counts for nothing.
      { ...base('s5', d2), receipt_no: 'A5', customer_id: null, total: 99_000_00, paid: 99_000_00, payment_method: 'cash', note: '', deleted: true },
    ],
    saleItems: [
      { ...base('l1', d1 + 10), sale_id: 's1', item_id: 'rice', name: 'Rice 50kg', qty: 1, unit_price: 70_000_00, unit_cost: 60_000_00 },
      { ...base('l2', d1 + 20), sale_id: 's2', item_id: null, name: 'Oil', qty: 2, unit_price: 10_000_00, unit_cost: 8_000_00 },
      { ...base('l5', d2), sale_id: 's5', item_id: null, name: 'Gone', qty: 1, unit_price: 99_000_00, unit_cost: 1 },
    ],
    payments: [{ ...base('p1', d2), customer_id: 'c1', sale_id: null, amount: 10_000_00, method: 'pos', note: '' }],
    expenses: [
      { ...base('e1', d1), category: 'Transport', amount: 1_500_00, method: 'cash', note: '', spent_on: d1 + 40 },
      { ...base('e2', d2), category: 'Fuel / generator', amount: 4_000_00, method: 'transfer', account_id: 'gtb', note: '', spent_on: d2 + 1 },
    ],
    moneyMoves: [
      { ...base('mv1', d2), kind: 'transfer', account_id: 'cash', to_account_id: 'gtb', amount: 50_000_00, category: '', note: '', happened_on: d2 + 2 },
      { ...base('mv2', d2), kind: 'owner_out', account_id: 'cash', to_account_id: null, amount: 2_000_00, category: '', note: 'School fees', happened_on: d2 + 3 },
      { ...base('mv3', d2), kind: 'owner_in', account_id: 'gtb', to_account_id: null, amount: 100_000_00, category: '', note: '', happened_on: d2 + 4 },
      { ...base('mv4', d2), kind: 'other_income', account_id: 'cash', to_account_id: null, amount: 1_000_00, category: 'Phone charging', note: '', happened_on: d2 + 5 },
    ],
    customers: [{ ...base('c1', 1), name: 'Mama Tunde', phone: '', note: '' }],
  };
}

test('every entry balances, and so do the books as a whole', () => {
  const journal = buildJournal(shop());
  for (const e of journal) assert.equal(e.lines.reduce((a, l) => a + l.amount, 0), 0, e.id);
  assert.equal(trialBalance(journal), 0);
  assert.ok(!journal.some((e) => e.sourceId === 's5'), 'deleted sale is left out');
});

test('money account balances follow every sale, payment, expense and move', () => {
  const b = balances(buildJournal(shop()));
  // Cash: 10,000 opening + 70,000 + 5,000 - 1,500 - 50,000 - 2,000 + 1,000
  assert.equal(b.get('money:cash'), 32_500_00);
  // GTBank: 3,000 - 4,000 + 50,000 + 100,000
  assert.equal(b.get('money:gtb'), 149_000_00);
  assert.equal(b.get('money:opay'), 2_000_00);
  assert.equal(b.get('money:pos'), 10_000_00);
  // Mama Tunde owes 15,000 and paid 10,000.
  assert.equal(b.get('receivable'), 5_000_00);
  // Stock: 5 bags in at 60,000, one sold, one damaged; the oil was not in stock.
  assert.equal(b.get('stock'), 5 * 60_000_00 - 60_000_00 - 16_000_00 - 60_000_00);
});

test('profit comes straight from the ledger', () => {
  const pl = profitAndLoss(buildJournal(shop()), 0, Number.MAX_SAFE_INTEGER);
  assert.equal(pl.sales, 95_000_00);
  assert.equal(pl.cogs, 76_000_00);
  assert.equal(pl.grossProfit, 19_000_00);
  assert.equal(pl.otherIncome, 1_000_00);
  assert.equal(pl.stockLoss, 60_000_00);
  assert.deepEqual(pl.expenses, [{ category: 'Fuel / generator', amount: 4_000_00 }, { category: 'Transport', amount: 1_500_00 }]);
  assert.equal(pl.netProfit, 19_000_00 + 1_000_00 - 60_000_00 - 5_500_00);
  // Owner money is not profit.
  const day1 = profitAndLoss(buildJournal(shop()), d1 - 2000, d1 + DAY - 9 * 3600_000);
  assert.equal(day1.sales, 93_000_00);
});

test('the cash book carries the balance from one day to the next', () => {
  const journal = buildJournal(shop());
  const cash = new Set(['money:cash']);
  const dayStart = (t: number) => t - (t % DAY);
  const day1 = cashBook(journal, cash, dayStart(d1), dayStart(d1) + DAY);
  assert.equal(day1.opening, 10_000_00);
  assert.equal(day1.moneyIn, 75_000_00);
  assert.equal(day1.moneyOut, 1_500_00);
  assert.equal(day1.closing, 83_500_00);
  assert.equal(day1.rows.at(-1)!.balance, day1.closing);

  const day2 = cashBook(journal, cash, dayStart(d2), dayStart(d2) + DAY);
  assert.equal(day2.opening, day1.closing);
  assert.equal(day2.closing, 32_500_00);

  // With every account chosen, a move from cash to the bank is not money in or out of the business.
  const all = new Set(['money:cash', 'money:gtb', 'money:opay', 'money:pos']);
  const both = cashBook(journal, all, dayStart(d2), dayStart(d2) + DAY);
  assert.ok(!both.rows.some((r) => r.entryId === 'money:mv1'));
});

test('split payment, cancelled sale and a return all keep the books balanced', () => {
  const input = shop();
  const d3 = d2 + DAY;
  input.sales.push(
    // 30,000 split: 10,000 cash and 20,000 into OPay.
    { ...base('s6', d3), receipt_no: 'A6', customer_id: null, total: 30_000_00, paid: 30_000_00, payment_method: 'split', discount: 5_000_00, note: '',
      parts: [{ method: 'cash', account_id: null, amount: 10_000_00 }, { method: 'transfer', account_id: 'opay', amount: 20_000_00 }] },
    // A cancelled sale of one bag of rice counts for nothing.
    { ...base('s7', d3), receipt_no: 'A7', customer_id: null, total: 70_000_00, paid: 70_000_00, payment_method: 'cash', note: '', cancelled_at: d3 + 5 },
  );
  input.saleItems.push({ ...base('l7', d3), sale_id: 's7', item_id: 'rice', name: 'Rice 50kg', qty: 1, unit_price: 70_000_00, unit_cost: 60_000_00 });
  input.stockMoves.push(
    { ...base('m7', d3), item_id: 'rice', qty_change: -1, reason: 'sale', sale_id: 's7', note: '' },
    // The bag from sale s1 comes back; 70,000 refunded in cash.
    { ...base('m8', d3 + 10), item_id: 'rice', qty_change: 1, reason: 'return', sale_id: 's1', return_id: 'r1', note: '' },
  );
  input.saleReturns = [{ ...base('r1', d3 + 10), sale_id: 's1', refund: 70_000_00, method: 'cash', account_id: null, note: '', returned_on: d3 + 10 }];

  const j = buildJournal(input);
  assert.equal(trialBalance(j), 0);
  const b = balances(j);
  assert.equal(b.get('money:opay'), 2_000_00 + 20_000_00);
  assert.equal(j.some((e) => e.sourceId === 's7'), false);
  // Sales: 70,000 + 20,000 + 3,000 + 2,000 + 30,000, less the 70,000 returned.
  const pl = profitAndLoss(j, 0, Number.MAX_SAFE_INTEGER);
  assert.equal(pl.sales, 55_000_00);
  // Cost: 60,000 + 16,000, less the 60,000 bag back on the shelf.
  assert.equal(pl.cogs, 16_000_00);
  // Stock: 5 bags in, 1 sold and back, 1 damaged: 4 bags at 60,000, less the 16,000 cost of the oil sold off the list.
  assert.equal(b.get('stock'), 4 * 60_000_00 - 16_000_00);
});

test('ledger: purchases on credit, supplier payments and stock losses balance', () => {
  const input = shop();
  input.suppliers = [{ ...base('sup', 1), name: 'Bello Wholesale', phone: '', note: '', opening_balance: 5_000_00 }];
  input.purchases = [
    // Two bags at 62,000: 100,000 paid in cash now, 24,000 owed.
    { ...base('p1', d2), supplier_id: 'sup', total: 124_000_00, paid: 100_000_00, method: 'cash', account_id: null, ref: 'INV-1', note: '', bought_on: d2 },
  ];
  input.supplierPayments = [{ ...base('sp1', d2 + 5), supplier_id: 'sup', amount: 10_000_00, method: 'transfer', account_id: null, note: '', paid_on: d2 + 5 }];
  input.stockMoves = [
    ...input.stockMoves,
    { ...base('m9', d2), item_id: 'rice', qty_change: 2, reason: 'purchase', sale_id: null, purchase_id: 'p1', unit_cost: 62_000_00, note: '' },
    { ...base('m10', d2 + 9), item_id: 'rice', qty_change: -1, reason: 'expired', sale_id: null, note: 'Weevils' },
  ];
  const before = balances(buildJournal(shop()));
  const journal = buildJournal(input);
  assert.equal(trialBalance(journal), 0);
  const b = balances(journal);
  // Owed: 5,000 already + 24,000 on the purchase - 10,000 paid = 19,000 (a credit balance).
  assert.equal(b.get('payable'), -19_000_00);
  // The purchase adds its whole cost to stock once; the expired bag goes out at the item's cost.
  assert.equal((b.get('stock') ?? 0) - (before.get('stock') ?? 0), 124_000_00 - 60_000_00);
  assert.equal((b.get('money:cash') ?? 0) - (before.get('money:cash') ?? 0), -100_000_00);
  assert.equal((b.get('money:gtb') ?? 0) - (before.get('money:gtb') ?? 0), -10_000_00);
  assert.equal((b.get('stock_loss') ?? 0) - (before.get('stock_loss') ?? 0), 60_000_00);
});
