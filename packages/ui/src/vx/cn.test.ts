import assert from 'node:assert/strict';
import test from 'node:test';
import { cn } from './cn';

test('cn drops falsy parts and joins the rest with a single space', () => {
  assert.equal(cn('a', false, null, undefined, '', 'b'), 'a b');
});

test('cn returns an empty string when called without arguments', () => {
  assert.equal(cn(), '');
});

test('cn keeps argument order so the consumer className stays last', () => {
  assert.equal(cn('base', 'consumer'), 'base consumer');
});

test('cn ignores a conditional part whose condition is false', () => {
  const cond = false as boolean;
  assert.equal(cn('base', cond && 'x'), 'base');
});
