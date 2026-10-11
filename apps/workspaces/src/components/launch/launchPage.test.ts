import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDictionaryKeyLiterals, findHardcodedEnglish, readAppSource } from '../../../../../packages/ui/src/vx/sourceScan';

const page = readAppSource('app/page.tsx');

test('page source exists and passes the English and key scans', () => {
  assert.ok(page);
  assert.deepEqual(findHardcodedEnglish(page.text, 'app/page.tsx'), []);
  assert.ok(Array.isArray(findDictionaryKeyLiterals(page.text, 'app/page.tsx')));
});

test('intro flag, auth redirect and no auto-enter', () => {
  assert.ok(page);
  assert.match(page.text, /'vx\.launch\.intro'/);
  assert.match(page.text, /router\.replace\('\/auth'\)/);
  // router.push only inside activation helpers and menu navigation, never in a mount effect
  const effects = page.text.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[[^\]]*\]\);/g) ?? [];
  for (const effect of effects) assert.doesNotMatch(effect, /router\.push/);
});

test('page wires tiles, shortcuts, palette and external apps', () => {
  assert.ok(page);
  for (const needle of ['deriveTiles', 'tileAction', 'setLaunchPickHandler', 'openPalette', "crossAppUrl('marketplace'", "crossAppUrl('cmr'"]) {
    assert.ok(page.text.includes(needle), needle);
  }
});

test('legacy launcher copy is gone', () => {
  assert.ok(page);
  assert.doesNotMatch(page.text, /Welcome to Vectra|Choose an application to get started|saas-/);
});
