import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shellStateFor } from './layoutState';

const ws = { slug: 'acme' };
const resolutions = ['loading', 'error', 'notFound', 'ready'] as const;

test('invalid slug is notFound for every resolution, with or without a workspace', () => {
  for (const r of resolutions) {
    assert.equal(shellStateFor(false, r, null), 'notFound', r);
    assert.equal(shellStateFor(false, r, ws), 'notFound', r);
  }
});

test('valid slug maps resolution to shell state', () => {
  assert.equal(shellStateFor(true, 'loading', null), 'resolving');
  assert.equal(shellStateFor(true, 'notFound', null), 'notFound');
  assert.equal(shellStateFor(true, 'error', null), 'error');
  assert.equal(shellStateFor(true, 'ready', ws), 'ready');
  assert.equal(shellStateFor(true, 'ready', null), 'notFound');
});
