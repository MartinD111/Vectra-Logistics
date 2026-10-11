import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '../i18n/en';
import { findDictionaryKeyLiterals, findHardcodedEnglish, listAppShellSources, readAppSource } from './sourceScan';

const dictionary = en as Record<string, string>;

function keyExists(key: string): boolean {
  return key in dictionary || (`${key}_one` in dictionary && `${key}_other` in dictionary);
}

// Non-vacuity: plans 06-10 add components under components/{shell,launch,auth}; this wave
// only guarantees the scan is valid when those folders are absent or empty.
test('no hard-coded English in app shell/launch/auth sources', () => {
  const findings: string[] = [];
  for (const { file, text } of listAppShellSources()) {
    for (const f of findHardcodedEnglish(text, file)) findings.push(`${file}:${f.line} ${f.text}`);
  }
  assert.deepEqual(findings, [], findings.join('\n'));
});

test('every dictionary key used in app shell/launch/auth sources exists', () => {
  const missing: string[] = [];
  for (const { file, text } of listAppShellSources()) {
    for (const key of findDictionaryKeyLiterals(text, file)) {
      if (!keyExists(key)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, [], missing.join('\n'));
});

test('synthetic: new namespaces are recognised', () => {
  const unknown = findDictionaryKeyLiterals("t('shell.nope.missing')", 'x.tsx');
  assert.deepEqual(unknown, ['shell.nope.missing']);
  assert.equal(keyExists(unknown[0]), false);
  const known = findDictionaryKeyLiterals("t('launch.greeting.morning')", 'x.tsx');
  assert.deepEqual(known, ['launch.greeting.morning']);
  assert.equal(keyExists(known[0]), true);
});

test('listAppShellSources excludes tests and readAppSource returns null when missing', () => {
  assert.ok(listAppShellSources().every(({ file }) => !/\.test\.tsx?$/.test(file)));
  assert.equal(readAppSource('does/not/exist.tsx'), null);
});
