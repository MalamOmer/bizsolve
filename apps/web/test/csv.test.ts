import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, readProducts, toCsv } from '../src/lib/csv';

test('csv: quoted cells survive a round trip', () => {
  const rows = [['name', 'note'], ['Rice, 50kg', 'Say "hello"'], ['Line\nbreak', '1']];
  assert.deepEqual(parseCsv(toCsv(rows)), rows);
});

test('csv: product lists from other spreadsheets map to Kirgasolve columns', () => {
  const { rows, error } = readProducts('\uFEFFProduct Name,Barcode,Selling Price,Cost Price,Qty\r\nPeak Milk,6001,500,450,24\r\n,,,,\r\nIndomie,,"1,200",1000,\r\n');
  assert.equal(error, undefined);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.values.code, '6001');
  assert.equal(rows[0]!.values.in_stock, '24');
  assert.equal(rows[1]!.values.sell_price, '1,200');
  assert.ok(readProducts('price\n5').error);
});
