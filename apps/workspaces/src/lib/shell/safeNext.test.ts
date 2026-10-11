import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeNext } from './safeNext';

test('safeNext accepts relative paths', () => {
  assert.equal(safeNext(null), null);
  assert.equal(safeNext('/dashboard?x=1'), '/dashboard?x=1');
});

test('safeNext rejects open-redirect payloads (evil.com)', () => {
  for (const p of ['//evil.com', '/\\evil.com', '/\t/evil.com', 'javascript:alert(1)', 'https://evil.example']) {
    assert.equal(safeNext(p), null, p);
  }
});

test('safeNext accepts allow-listed absolute origins only', () => {
  const allowed = ['https://workspaces.example'];
  assert.equal(safeNext('https://workspaces.example/x', allowed), 'https://workspaces.example/x');
  assert.equal(safeNext('https://evil.example/x', allowed), null);
  assert.equal(safeNext('javascript://workspaces.example', allowed), null);
});
