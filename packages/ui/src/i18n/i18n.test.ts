import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { en } from './en';
import { sl } from './sl';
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

test('resolveLocale resolves supported locales and falls back to en', () => {
  assert.equal(resolveLocale('en'), 'en');
  assert.equal(resolveLocale('en-US'), 'en');
  assert.equal(resolveLocale('sl'), 'sl');
  assert.equal(resolveLocale('sl-SI'), 'sl');
  assert.equal(resolveLocale('SL'), 'sl');
  assert.equal(resolveLocale('de'), 'en');
  assert.equal(resolveLocale(undefined), 'en');
});

test('translate and translatePlural support Slovenian (sl)', () => {
  assert.equal(translate('common.action.saveChanges', undefined, 'sl'), 'Shrani spremembe');
  assert.equal(translate('common.pagination.showing', { count: 3, total: 10 }, 'sl'), 'Prikazano 3 od 10');
  assert.equal(translatePlural('common.items.count', 1, undefined, 'sl'), '1 element');
  assert.equal(translatePlural('common.items.count', 0, undefined, 'sl'), '0 elementov');
  assert.equal(translatePlural('common.items.count', 2, undefined, 'sl'), '2 elementov');
  assert.equal(translatePlural('shell.palette.results', 1, undefined, 'sl'), '1 rezultat');
  assert.equal(translatePlural('shell.palette.results', 4, undefined, 'sl'), '4 rezultatov');
});

test('sl dictionary has 100% key and placeholder parity with en', () => {
  const enKeys = Object.keys(en).sort();
  const slKeys = Object.keys(sl).sort();
  assert.deepEqual(slKeys, enKeys);

  const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of enKeys as Array<keyof typeof en>) {
    assert.deepEqual(
      placeholders(sl[key]),
      placeholders(en[key]),
      `placeholder mismatch for ${String(key)}`,
    );
  }
});

test('no key is defined in two namespace files for en or sl', () => {
  for (const [localeName, dict] of [['en', en], ['sl', sl]] as const) {
    const dir = path.join(__dirname, localeName);
    const seen = new Map<string, string>();
    for (const file of readdirSync(dir)) {
      if (file === 'index.ts') continue;
      const source = readFileSync(path.join(dir, file), 'utf8');
      for (const match of source.matchAll(/^\s*'([\w.]+)'\s*:/gm)) {
        const key = match[1];
        assert.equal(seen.has(key), false, `duplicate key ${key} in ${localeName}/${file} and ${seen.get(key)}`);
        seen.set(key, file);
      }
    }
    assert.equal(seen.size, Object.keys(dict).length);
  }
});

test('every value in en and sl is a non-empty string without markup characters', () => {
  for (const [localeName, dict] of [['en', en], ['sl', sl]] as const) {
    for (const [key, value] of Object.entries(dict)) {
      assert.equal(typeof value, 'string', `${localeName}.${key}`);
      assert.ok(value.length > 0, `${localeName}.${key}`);
      assert.ok(!value.includes('<') && !value.includes('>'), `${localeName}.${key} contains markup`);
    }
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
