import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { en } from './en';
import { translate, translatePlural, resolveLocale } from './translate';
import type { VxLocale } from './translate';

test('translate returns the dictionary value and falls back to en for unknown locales', () => {
  assert.equal(translate('common.action.saveChanges'), 'Save changes');
  assert.equal(translate('common.action.saveChanges', undefined, 'xx' as unknown as VxLocale), 'Save changes');
});

test('translate interpolates variables', () => {
  assert.equal(translate('common.pagination.showing', { count: 3, total: 10 }), 'Showing 3 of 10');
});

test('missing variable keeps the literal and logs once per missing name', () => {
  const original = console.error;
  const calls: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    calls.push(args);
  };
  try {
    const out = translate('common.pagination.showing', { count: 3 });
    assert.equal(out, 'Showing 3 of {total}');
  } finally {
    console.error = original;
  }
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ['[i18n] missing var', 'common.pagination.showing', 'total']);
});

test('translatePlural selects one/other and injects count', () => {
  assert.equal(translatePlural('common.items.count', 1), '1 item');
  assert.equal(translatePlural('common.items.count', 0), '0 items');
  assert.equal(translatePlural('common.items.count', 2), '2 items');
});

test('resolveLocale always resolves to en today', () => {
  assert.equal(resolveLocale('en'), 'en');
  assert.equal(resolveLocale('sl'), 'en');
  assert.equal(resolveLocale(undefined), 'en');
});

test('no key is defined in two namespace files', () => {
  const dir = path.join(__dirname, 'en');
  const seen = new Map<string, string>();
  for (const file of readdirSync(dir)) {
    if (file === 'index.ts') continue;
    const source = readFileSync(path.join(dir, file), 'utf8');
    for (const match of source.matchAll(/^\s*'([\w.]+)'\s*:/gm)) {
      const key = match[1];
      assert.equal(seen.has(key), false, `duplicate key ${key} in ${file} and ${seen.get(key)}`);
      seen.set(key, file);
    }
  }
  assert.equal(seen.size, Object.keys(en).length);
});

test('every value is a non-empty string without markup characters', () => {
  for (const [key, value] of Object.entries(en)) {
    assert.equal(typeof value, 'string', key);
    assert.ok(value.length > 0, key);
    assert.ok(!value.includes('<') && !value.includes('>'), `${key} contains markup`);
  }
});

test('typographic characters are kept literally', () => {
  assert.ok(en['common.search.placeholder'].endsWith('…'));
  assert.ok(en['common.roadmap.body'].includes('’'));
});

// Type-level checks: compiled by ts-node/tsc, never called.
export function typeLevelChecks(): void {
  // @ts-expect-error unknown key is a compile error
  translate('typo.key');
  // @ts-expect-error plain key is not a plural base key
  translatePlural('common.action.saveChanges', 1);
}
