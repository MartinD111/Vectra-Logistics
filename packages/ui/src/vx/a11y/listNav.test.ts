import assert from 'node:assert/strict';
import test from 'node:test';
import { clampIndex, nextEnabledIndex, typeaheadIndex } from './listNav';

test('clampIndex stops at the end instead of wrapping', () => {
  assert.equal(clampIndex(5, 4, 'ArrowDown'), 4);
  assert.equal(clampIndex(5, 1, 'ArrowDown'), 2);
});

test('clampIndex stops at the start instead of wrapping', () => {
  assert.equal(clampIndex(5, 0, 'ArrowUp'), 0);
  assert.equal(clampIndex(5, 3, 'ArrowUp'), 2);
});

test('clampIndex handles Home, End, other keys and empty lists', () => {
  assert.equal(clampIndex(5, 2, 'Home'), 0);
  assert.equal(clampIndex(5, 2, 'End'), 4);
  assert.equal(clampIndex(5, 2, 'a'), null);
  assert.equal(clampIndex(0, 0, 'ArrowDown'), null);
});

test('typeaheadIndex finds the next label starting with the character', () => {
  assert.equal(typeaheadIndex(['Settings', 'Team', 'Billing'], 0, 'b'), 2);
  assert.equal(typeaheadIndex(['Team', 'Tab'], 0, 't'), 1);
});

test('typeaheadIndex wraps and returns null without a match', () => {
  assert.equal(typeaheadIndex(['Team', 'Billing'], 1, 't'), 0);
  assert.equal(typeaheadIndex(['Team', 'Billing'], 0, 'z'), null);
});

test('typeaheadIndex rejects multi-char and non-alphanumeric input', () => {
  assert.equal(typeaheadIndex(['Team'], 0, 'te'), null);
  assert.equal(typeaheadIndex(['Team'], 0, ' '), null);
  assert.equal(typeaheadIndex(['Team'], 0, 'ArrowDown'), null);
});

test('typeaheadIndex skips disabled indexes', () => {
  assert.equal(typeaheadIndex(['Alpha', 'Beta', 'Bravo'], 0, 'b', new Set([1])), 2);
});

test('nextEnabledIndex skips disabled entries and wraps', () => {
  assert.equal(nextEnabledIndex(4, 0, 'ArrowDown', (i) => i === 1), 2);
  assert.equal(nextEnabledIndex(4, 3, 'ArrowDown', (i) => i === 0), 1);
  assert.equal(nextEnabledIndex(4, 0, 'ArrowUp', (i) => i === 3), 2);
});

test('nextEnabledIndex Home and End land on enabled entries', () => {
  assert.equal(nextEnabledIndex(4, 2, 'Home', (i) => i === 0), 1);
  assert.equal(nextEnabledIndex(4, 1, 'End', (i) => i === 3), 2);
});

test('nextEnabledIndex returns null when everything is disabled or key is unrelated', () => {
  assert.equal(nextEnabledIndex(3, 0, 'ArrowDown', () => true), null);
  assert.equal(nextEnabledIndex(3, 0, 'x', () => false), null);
  assert.equal(nextEnabledIndex(0, 0, 'ArrowDown', () => false), null);
});
