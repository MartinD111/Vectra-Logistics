import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appUrls } from '@vectra/ui';
import { resolvePostLogin } from './postLogin';

const HOME = { type: 'internal', path: '/' };

test('defaults to Launch', () => {
  assert.deepEqual(resolvePostLogin(null), HOME);
  assert.deepEqual(resolvePostLogin(''), HOME);
});

test('same-origin paths are kept', () => {
  assert.deepEqual(resolvePostLogin('/projects/4?x=1'), { type: 'internal', path: '/projects/4?x=1' });
});

test('open-redirect payloads fall back to Launch', () => {
  for (const evil of ['//evil.com', '/\\evil.com','https://evil.example', 'javascript:alert(1)', '/a\nb']) {
    assert.deepEqual(resolvePostLogin(evil), HOME, evil);
  }
});

test('allow-listed app origins are external', () => {
  const url = `${new URL(appUrls.marketplace).origin}/board`;
  assert.deepEqual(resolvePostLogin(url), { type: 'external', url });
});
