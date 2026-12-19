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
