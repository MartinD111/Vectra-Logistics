import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RowsSchema } from './processes.contract';

test('oversized process input fails before validating individual rows', () => {
  let visitedRows = 0;
  const input = Array.from({ length: 2001 }, () => ({
    get code(): string {
      visitedRows += 1;
      return 'untrusted';
    },
  }));

  const result = RowsSchema.safeParse(input);
  assert.equal(result.success, false);
  assert.equal(visitedRows, 0, 'rejected input must not amplify row validation work');
  assert.equal(result.error?.issues.length, 1);
  assert.equal(result.error?.issues[0].code, 'too_big');
});

test('process row limit still accepts the boundary and validates allowed-size contents', () => {
  assert.equal(RowsSchema.safeParse(Array(2000).fill({ code: '00123', weight: 29900 })).success, true);
  assert.equal(RowsSchema.safeParse([{ code: { nested: 'invalid scalar' } }]).success, false);
});
