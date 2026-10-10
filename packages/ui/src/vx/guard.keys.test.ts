import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '../i18n/en';
import { findDictionaryKeyLiterals, listVxSources } from './sourceScan';

const dictionary = en as Record<string, string>;

function keyExists(key: string): boolean {
  return key in dictionary || (`${key}_one` in dictionary && `${key}_other` in dictionary);
}

test('every dictionary key used under vx and i18n exists in the en dictionary', () => {
  const missing: string[] = [];
  for (const { file, text } of listVxSources()) {
    for (const key of findDictionaryKeyLiterals(text, file)) {
      if (!keyExists(key)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, [], `missing dictionary keys:\n${missing.join('\n')}`);
});

test('the key scan is not vacuous', () => {
  const all = new Set<string>();
  for (const { file, text } of listVxSources()) {
    for (const key of findDictionaryKeyLiterals(text, file)) all.add(key);
  }
  assert.ok(all.size >= 10, `only ${all.size} distinct keys found`);
  for (const expected of [
    'status.transit',
    'risk.r.label',
    'common.action.clearSearch',
    'common.action.closePanel',
    'common.action.closeDialog',
    'common.loading.label',
    'a11y.meter.valueText',
  ]) {
    assert.ok(all.has(expected), `scan did not find ${expected}`);
  }
});

test('synthetic: unknown keys are flagged, plural bases resolve', () => {
  const found = findDictionaryKeyLiterals("t('common.nope.missing'); tn('common.items.count', 2);", 'sample.ts');
  assert.deepEqual([...found].sort(), ['common.items.count', 'common.nope.missing']);
  const flagged = found.filter((key) => !keyExists(key));
  assert.ok(flagged.includes('common.nope.missing'));
  assert.ok(!flagged.includes('common.items.count'), 'common.items.count_one/_other should exist in the dictionary');
});
