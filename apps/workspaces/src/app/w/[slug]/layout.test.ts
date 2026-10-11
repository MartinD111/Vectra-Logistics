import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findDictionaryKeyLiterals,
  findHardcodedEnglish,
  readAppSource,
} from '../../../../../../packages/ui/src/vx/sourceScan';

const FILES = [
  'app/w/[slug]/layout.tsx',
  'app/w/[slug]/tower/page.tsx',
  'app/w/[slug]/pipeline/page.tsx',
  'app/w/[slug]/today/page.tsx',
  'components/shell/RoadmapPlaceholder.tsx',
];

test('layout and placeholder sources contain no hard-coded English', () => {
  for (const file of FILES) {
    const source = readAppSource(file);
    assert.ok(source, file);
    assert.deepEqual(findHardcodedEnglish(source.text, file), [], file);
    assert.ok(Array.isArray(findDictionaryKeyLiterals(source.text, file)));
  }
});

test('layout derives state only through shellStateFor and gates auth', () => {
  const layout = readAppSource('app/w/[slug]/layout.tsx');
  assert.ok(layout);
  const text = layout.text;
  assert.match(text, /import \{ shellStateFor \}/);
  assert.match(text, /shellStateFor\(validSlug, state, workspace\)/);
  assert.doesNotMatch(text, /state === 'ready'/);
  assert.match(text, /\/auth\?next=/);
  assert.match(text, /writeLastSlug/);
  assert.match(text, /isValidSlug/);
  assert.doesNotMatch(text, /useCurrentWorkspace/);
  assert.match(text, /if \(isLoading \|\| !user\) return null/);
});
