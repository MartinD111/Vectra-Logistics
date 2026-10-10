import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '../i18n/en';
import { DENY_LIST, assertSpecificLabel, normalizeLabel } from './guards';

test('generic, empty and duplicated labels throw', () => {
  for (const label of ['Cancel', 'cancel.', '  Save  ', 'Nothing here', 'No results…', '', '   ']) {
    assert.throws(() => assertSpecificLabel(label), (err: Error) => err.message.startsWith('[vx] label'), label);
  }
  assert.throws(
    () => assertSpecificLabel('Keep client', 'keep client'),
    (err: Error) => err.message.startsWith('[vx] label'),
  );
});

test('specific labels pass', () => {
  assert.doesNotThrow(() => assertSpecificLabel('Save changes'));
  assert.doesNotThrow(() => assertSpecificLabel('Delete client'));
});

test('guard never throws in production', () => {
  const original = process.env.NODE_ENV;
  (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
  try {
    assert.doesNotThrow(() => assertSpecificLabel('Cancel'));
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = original;
  }
});

test('dictionary action, empty and dialog copy contains no deny-listed label', () => {
  const denied = new Set<string>(DENY_LIST);
  for (const [key, value] of Object.entries(en)) {
    if (!/^common\.(action|empty|dialog)\./.test(key)) continue;
    assert.ok(!denied.has(normalizeLabel(value)), `${key} = "${value}" is deny-listed`);
  }
});

test('DENY_LIST has exactly the 16 expected entries', () => {
  assert.deepEqual(
    [...DENY_LIST],
    ['cancel', 'save', 'confirm', 'ok', 'yes', 'no', 'submit', 'continue', 'done', 'close', 'retry', 'clear', 'nothing here', 'no data', 'no results', 'no items'],
  );
});
