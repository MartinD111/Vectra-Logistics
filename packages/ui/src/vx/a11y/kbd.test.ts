import assert from 'node:assert/strict';
import test from 'node:test';
import { isApplePlatform, splitCombo } from './kbd';

test('Apple platform strings are detected', () => {
  assert.equal(isApplePlatform('MacIntel'), true);
  assert.equal(isApplePlatform('iPhone'), true);
  assert.equal(isApplePlatform('iPad'), true);
});

test('non-Apple, empty and missing platform strings are not Apple', () => {
  assert.equal(isApplePlatform('Win32'), false);
  assert.equal(isApplePlatform('Linux x86_64'), false);
  assert.equal(isApplePlatform(undefined), false);
  assert.equal(isApplePlatform(''), false);
});

test('splitCombo splits a modifier combo on plus', () => {
  assert.deepEqual(splitCombo('Mod+K'), ['Mod', 'K']);
});

test('splitCombo keeps a single key as one part', () => {
  assert.deepEqual(splitCombo('Enter'), ['Enter']);
});

test('splitCombo handles multiple modifiers', () => {
  assert.deepEqual(splitCombo('Mod+Shift+P'), ['Mod', 'Shift', 'P']);
});
