import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columns, encode, plain, wrap, WIDTH } from '../src/lib/printer';

test('printer: plain letters, wrapping and two columns', () => {
  assert.equal(plain('₦1,900 × 2 Ɗan Kano'), 'N1,900 x 2 Dan Kano');
  assert.deepEqual(wrap('one two three', 7), ['one two', 'three']);
  const [row] = columns('2 x Peak Milk', '₦1,900');
  assert.equal(row!.length, WIDTH);
  assert.ok(row!.startsWith('2 x Peak Milk') && row!.endsWith('N1,900'));
  const long = columns('12 x Golden Penny Semovita 2kg family pack', 'N45,000');
  assert.ok(long.length > 1 && long.every((l) => l.length <= WIDTH));
});

test('printer: the receipt starts with a reset and ends with a cut', () => {
  const bytes = encode({ head: ['Al-Amin Stores'], meta: ['Receipt AB-001'], lines: [{ left: '1 x Sugar', right: '₦1,400' }], totals: [{ left: 'Total', right: '₦1,400' }], foot: ['Thank you'] });
  assert.deepEqual([...bytes.slice(0, 2)], [0x1b, 0x40]);
  assert.deepEqual([...bytes.slice(-4)], [0x1d, 0x56, 0x42, 0x00]);
  assert.ok(Buffer.from(bytes).toString('latin1').includes('N1,400'));
});
