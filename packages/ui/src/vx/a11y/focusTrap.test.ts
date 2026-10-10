import assert from 'node:assert/strict';
import test from 'node:test';
import { nextFocusIndex } from './focusTrap';

test('an empty container yields -1', () => {
  assert.equal(nextFocusIndex(0, -1, false), -1);
  assert.equal(nextFocusIndex(0, 0, true), -1);
});

test('focus outside the container enters at the first item on Tab', () => {
  assert.equal(nextFocusIndex(3, -1, false), 0);
});

test('focus outside the container enters at the last item on Shift+Tab', () => {
  assert.equal(nextFocusIndex(3, -1, true), 2);
});

test('Tab from the last item wraps to the first', () => {
  assert.equal(nextFocusIndex(3, 2, false), 0);
});

test('Tab from a middle item moves forward by one', () => {
  assert.equal(nextFocusIndex(3, 0, false), 1);
});

test('Shift+Tab from the first item wraps to the last', () => {
  assert.equal(nextFocusIndex(3, 0, true), 2);
});

test('Shift+Tab from a later item moves back by one', () => {
  assert.equal(nextFocusIndex(3, 2, true), 1);
});

test('a single focusable item always resolves to itself', () => {
  assert.equal(nextFocusIndex(1, 0, false), 0);
  assert.equal(nextFocusIndex(1, 0, true), 0);
});
