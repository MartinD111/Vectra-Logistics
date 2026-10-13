import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rowsToTsv } from './tsv';

test('TSV preserves column alignment, missing cells and additional columns', () => {
  assert.equal(rowsToTsv([{ a: 1, b: 2 }, { b: 3, a: 4 }, { c: 5 }]), 'a\tb\tc\n1\t2\t\n4\t3\t\n\t\t5');
});
test('TSV escapes tabs, newlines and quotes', () => {
  assert.equal(rowsToTsv([{ a: 'x\ty\n"z"' }]), 'a\n"x\ty\n""z"""');
});
test('preview can limit rows while copying includes all rows', () => {
  const rows = Array.from({ length: 750 }, (_, x) => ({ x }));
  assert.equal(rowsToTsv(rows, 500).split('\n').length, 501);
  assert.equal(rowsToTsv(rows).split('\n').length, 751);
});
