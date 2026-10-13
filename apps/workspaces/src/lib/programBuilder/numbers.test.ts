import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNumericValue } from './numbers';
import { applyStep } from './engine';

test('preserves decimal commas, mixed locale separators and accounting negatives', () => {
  for (const [input, expected] of [
    ['123,45', 123.45], ['1.234,56', 1234.56], ['1,234.56', 1234.56],
    ['1.234', 1.234], ['1.234.567', 1234567], ['1 234,56 €', 1234.56],
    ["1'234.56", 1234.56], ['(123,45)', -123.45], ['-12,5', -12.5],
  ] as const) assert.equal(parseNumericValue(input), expected);
});

test('invalid and missing numbers never become a silent zero', () => {
  for (const input of ['abc', '', '12oops34', '12.34,56', '12 34', '(-123,45)', null, undefined, Infinity]) {
    assert.throws(() => parseNumericValue(input));
  }
  assert.equal(parseNumericValue(0), 0);
});

test('computed and numeric filters preserve European amounts', () => {
  const rows = [{ price: '123,45', qty: 2 }];
  assert.equal(applyStep(rows, { id: 's', op: 'computed', left: 'price', right: 'qty', operator: '*', into: 'total' })[0].total, 246.9);
  assert.equal(applyStep(rows, { id: 'f', op: 'filter', column: 'price', condition: 'gt', value: '100,00' }).length, 1);
  assert.throws(() => applyStep([{ price: 1, qty: 0 }], { id: 's', op: 'computed', left: 'price', right: 'qty', operator: '/', into: 'total' }));
});
