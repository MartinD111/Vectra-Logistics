import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDictionaryKeyLiterals, findHardcodedEnglish, readAppSource } from '../../../../../packages/ui/src/vx/sourceScan';

const providers = readAppSource('components/layout/Providers.tsx');
const palette = readAppSource('components/shell/ShellPalette.tsx');

test('Providers mounts the overlay provider and palette inside VxI18nProvider', () => {
  assert.ok(providers);
  const text = providers.text;
  assert.match(text, /ShellOverlaysProvider/);
  assert.ok(text.indexOf('<VxI18nProvider') < text.indexOf('<ShellPalette'));
  assert.ok(text.indexOf('<ShellOverlaysProvider>') < text.indexOf('<ShellPalette'));
});

test('Providers and ShellPalette pass the English and key scans', () => {
  for (const source of [providers, palette]) {
    assert.ok(source);
    assert.deepEqual(findHardcodedEnglish(source.text, source.file), []);
    assert.ok(Array.isArray(findDictionaryKeyLiterals(source.text, source.file)));
  }
});

test('ShellPalette owns the single shortcut listener', () => {
  assert.ok(palette);
  assert.equal((palette.text.match(/useShellShortcuts\(/g) ?? []).length, 1);
  assert.equal((palette.text.match(/addEventListener/g) ?? []).length, 0);
  assert.match(palette.text, /<VxCommandPalette[^>]*workspaceKind=/);
});
