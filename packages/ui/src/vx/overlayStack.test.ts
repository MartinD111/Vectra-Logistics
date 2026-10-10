import assert from 'node:assert/strict';
import test from 'node:test';
import { createOverlayStack, overlayStack } from './overlayStack';

test('the last pushed overlay is the topmost', () => {
  const stack = createOverlayStack();
  stack.push('a');
  stack.push('b');
  assert.equal(stack.isTop('b'), true);
  assert.equal(stack.isTop('a'), false);
  assert.equal(stack.size(), 2);
});

test('removing the top overlay promotes the one below', () => {
  const stack = createOverlayStack();
  stack.push('a');
  stack.push('b');
  stack.remove('b');
  assert.equal(stack.isTop('a'), true);
  assert.equal(stack.size(), 1);
});

test('removing an unknown id is a no-op', () => {
  const stack = createOverlayStack();
  stack.push('a');
  stack.remove('zzz');
  assert.equal(stack.size(), 1);
  assert.equal(stack.isTop('a'), true);
});

test('pushing an existing id moves it to the top without duplicating', () => {
  const stack = createOverlayStack();
  stack.push('a');
  stack.push('b');
  stack.push('a');
  assert.equal(stack.size(), 2);
  assert.equal(stack.isTop('a'), true);
  assert.equal(stack.isTop('b'), false);
});

test('an empty stack has no top and size 0', () => {
  const stack = createOverlayStack();
  assert.equal(stack.isTop('x'), false);
  assert.equal(stack.size(), 0);
});

test('the module singleton is a usable stack', () => {
  overlayStack.push('singleton-test');
  assert.equal(overlayStack.isTop('singleton-test'), true);
  overlayStack.remove('singleton-test');
  assert.equal(overlayStack.isTop('singleton-test'), false);
});
