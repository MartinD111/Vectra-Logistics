import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasOpenModal, isTypingTarget, resolveShortcut, type KeyLike, type ShortcutContext } from './shortcuts';

const key = (over: Partial<KeyLike>): KeyLike => ({
  key: '',
  code: '',
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  defaultPrevented: false,
  target: { tagName: 'DIV' },
  ...over,
});
const ctx = (over: Partial<ShortcutContext> = {}): ShortcutContext => ({
  screen: 'shell',
  paletteOpen: false,
  otherModalOpen: false,
  navCount: 5,
  launchReady: true,
  ...over,
});

test('isTypingTarget', () => {
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(isTypingTarget({ tagName }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: 'SPAN', closest: () => ({}) }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', closest: () => null }), false);
  assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isTypingTarget(null), false);
  assert.equal(isTypingTarget('x'), false);
});

test('auth and none screens ignore everything', () => {
  assert.equal(resolveShortcut(key({ key: 'k', ctrlKey: true }), ctx({ screen: 'auth' })), null);
  assert.equal(resolveShortcut(key({ key: 'k', ctrlKey: true }), ctx({ screen: 'none' })), null);
});

test('Mod+K toggles, even while typing', () => {
  const input = { tagName: 'INPUT' };
  assert.deepEqual(resolveShortcut(key({ key: 'k', metaKey: true, target: input }), ctx()), { type: 'palette-toggle' });
  assert.deepEqual(resolveShortcut(key({ key: 'K', ctrlKey: true, target: { isContentEditable: true } }), ctx()), { type: 'palette-toggle' });
  assert.equal(resolveShortcut(key({ key: 'k', ctrlKey: true, altKey: true }), ctx()), null);
  assert.equal(resolveShortcut(key({ key: 'k', ctrlKey: true, defaultPrevented: true }), ctx()), null);
  assert.equal(resolveShortcut(key({ key: 'k', ctrlKey: true }), ctx({ otherModalOpen: true })), null);
  assert.deepEqual(resolveShortcut(key({ key: 'k', ctrlKey: true }), ctx({ paletteOpen: true, otherModalOpen: true })), { type: 'palette-toggle' });
});

test('palette open blocks other shortcuts', () => {
  assert.equal(resolveShortcut(key({ code: 'Digit1', altKey: true }), ctx({ paletteOpen: true })), null);
  assert.equal(resolveShortcut(key({ key: '1' }), ctx({ screen: 'launch', paletteOpen: true })), null);
});

test('Alt+Digit nav jump', () => {
  assert.deepEqual(resolveShortcut(key({ code: 'Digit3', key: '£', altKey: true }), ctx()), { type: 'nav-jump', index: 2 });
  assert.equal(resolveShortcut(key({ code: 'Digit6', altKey: true }), ctx()), null);
  assert.equal(resolveShortcut(key({ code: 'Digit1', altKey: true, target: { tagName: 'INPUT' } }), ctx()), null);
  assert.equal(resolveShortcut(key({ code: 'Digit1', altKey: true }), ctx({ otherModalOpen: true })), null);
  assert.equal(resolveShortcut(key({ code: 'Digit1', altKey: true, ctrlKey: true }), ctx()), null);
  assert.equal(resolveShortcut(key({ code: 'Digit1', altKey: true }), ctx({ screen: 'launch' })), null);
});

test('launch digits', () => {
  const l = ctx({ screen: 'launch' });
  assert.deepEqual(resolveShortcut(key({ key: '1' }), l), { type: 'launch-pick', index: 0 });
  assert.deepEqual(resolveShortcut(key({ key: '2' }), l), { type: 'launch-pick', index: 1 });
  assert.deepEqual(resolveShortcut(key({ key: '3' }), l), { type: 'launch-pick', index: 2 });
  assert.equal(resolveShortcut(key({ key: '4' }), l), null);
  assert.equal(resolveShortcut(key({ key: '1', shiftKey: true }), l), null);
  assert.equal(resolveShortcut(key({ key: '1' }), ctx({ screen: 'launch', launchReady: false })), null);
  assert.equal(resolveShortcut(key({ key: '1' }), ctx({ screen: 'launch', otherModalOpen: true })), null);
  assert.equal(resolveShortcut(key({ key: '1', target: { tagName: 'INPUT' } }), l), null);
  assert.equal(resolveShortcut(key({ key: '1' }), ctx()), null);
});

test('composition events are ignored', () => {
  assert.equal(resolveShortcut(key({ key: 'k', ctrlKey: true, isComposing: true }), ctx()), null);
});

test('hasOpenModal', () => {
  assert.equal(hasOpenModal({ querySelector: () => ({}) }), true);
  assert.equal(hasOpenModal({ querySelector: () => null }), false);
});
