import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceFor } from '../src/lib/prices';

test('prices: wholesale applies from the set quantity, only on plans that have it', () => {
  const milk = { sell_price: 50000, wholesale_price: 47000, wholesale_min: 12 };
  assert.deepEqual(priceFor(milk, 11, true), { price: 50000, wholesale: false });
  assert.deepEqual(priceFor(milk, 12, true), { price: 47000, wholesale: true });
  assert.deepEqual(priceFor(milk, 24, false), { price: 50000, wholesale: false });
  assert.deepEqual(priceFor({ sell_price: 100 }, 99, true), { price: 100, wholesale: false });
});

test('prices: a running sale price and a customer group take the lowest price', async () => {
  const { priceFor, promoFor, vatOf, codeDiscount } = await import('../src/lib/prices');
  const soap = { sell_price: 1000, promo_price: 800, promo_until: 2000 };
  assert.equal(priceFor(soap, 1, false, 0, 1000).price, 800);
  assert.equal(priceFor(soap, 1, false, 0, 3000).price, 1000);
  assert.equal(promoFor({ sell_price: 1000, promo_price: 1200 }), null);
  assert.deepEqual(priceFor({ sell_price: 1000 }, 1, false, 30), { price: 700, wholesale: false, group: true });
  assert.deepEqual(vatOf(10750, 'inclusive', 7.5), { vat: 750, total: 10750 });
  assert.deepEqual(vatOf(10000, 'exclusive', 7.5), { vat: 750, total: 10750 });
  assert.deepEqual(vatOf(10000, 'off'), { vat: 0, total: 10000 });
  const code = { kind: 'percent' as const, value: 10, min_total: 5000, ends_on: null, active: true };
  assert.deepEqual(codeDiscount(code, 10000), { off: 1000 });
  assert.ok('why' in codeDiscount(code, 4000));
});
