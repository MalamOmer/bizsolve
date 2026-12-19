import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderText, waNumber } from '../src/lib/shop';

test('catalogue: WhatsApp numbers and the order message', () => {
  assert.equal(waNumber('0803 123 4567'), '2348031234567');
  assert.equal(waNumber('+234 803 123 4567'), '2348031234567');
  const text = orderText('Al-Amin Stores', [{ name: 'Peak Milk', qty: 2, price: 95000 }, { name: 'Sugar', qty: 1, price: 140000 }]);
  assert.match(text, /^Hello Al-Amin Stores, I would like to order:/);
  assert.match(text, /- 2 x Peak Milk \(₦1,900\)/);
  assert.match(text, /Total: ₦3,300$/);
});
