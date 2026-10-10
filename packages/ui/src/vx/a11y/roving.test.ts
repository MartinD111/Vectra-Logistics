import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTabIndex } from './roving';

test('horizontal ArrowRight from the last item wraps to the first', () => {
  assert.equal(nextTabIndex(4, 3, 'ArrowRight'), 0);
});

test('horizontal ArrowRight from a middle item moves forward by one', () => {
  assert.equal(nextTabIndex(4, 1, 'ArrowRight'), 2);
});

test('horizontal ArrowLeft from the first item wraps to the last', () => {
  assert.equal(nextTabIndex(4, 0, 'ArrowLeft'), 3);
});

test('horizontal ArrowLeft from a middle item moves back by one', () => {
  assert.equal(nextTabIndex(4, 2, 'ArrowLeft'), 1);
});

test('Home returns the first index and End returns the last index', () => {
  assert.equal(nextTabIndex(5, 2, 'Home'), 0);
  assert.equal(nextTabIndex(5, 2, 'End'), 4);
});

test('horizontal orientation ignores vertical and unrelated keys', () => {
  assert.equal(nextTabIndex(4, 1, 'ArrowDown'), null);
  assert.equal(nextTabIndex(4, 1, 'ArrowUp'), null);
  assert.equal(nextTabIndex(4, 1, 'Enter'), null);
  assert.equal(nextTabIndex(4, 1, 'a'), null);
});

test('vertical ArrowDown and ArrowUp move and wrap', () => {
  assert.equal(nextTabIndex(3, 2, 'ArrowDown', 'vertical'), 0);
  assert.equal(nextTabIndex(3, 0, 'ArrowUp', 'vertical'), 2);
  assert.equal(nextTabIndex(3, 0, 'ArrowDown', 'vertical'), 1);
  assert.equal(nextTabIndex(3, 2, 'ArrowUp', 'vertical'), 1);
});

test('vertical orientation ignores horizontal arrows but honors Home and End', () => {
  assert.equal(nextTabIndex(3, 1, 'ArrowRight', 'vertical'), null);
  assert.equal(nextTabIndex(3, 1, 'ArrowLeft', 'vertical'), null);
  assert.equal(nextTabIndex(3, 1, 'Home', 'vertical'), 0);
  assert.equal(nextTabIndex(3, 1, 'End', 'vertical'), 2);
});

test('an empty list returns null for every key', () => {
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'a']) {
    assert.equal(nextTabIndex(0, 0, key), null);
    assert.equal(nextTabIndex(0, 0, key, 'vertical'), null);
  }
});
