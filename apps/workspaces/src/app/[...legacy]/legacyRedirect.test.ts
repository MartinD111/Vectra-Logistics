import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDictionaryKeyLiterals, findHardcodedEnglish, readAppSource } from '../../../../../packages/ui/src/vx/sourceScan';
import { decideLegacyRedirect, type LegacyInput } from './legacyRedirect';

const list = [
  { slug: 'older', kind: 'spedition' as const, created_at: '2024-01-01' },
  { slug: 'disp', kind: 'dispatcher' as const, created_at: '2024-02-01' },
];

const base: LegacyInput = {
  pathname: '/fleet',
  search: '',
  hash: '',
  user: { id: 1 },
  authLoading: false,
  listState: 'ready',
  workspaces: list,
  storedSlug: 'older',
};
const run = (over: Partial<LegacyInput>) => decideLegacyRedirect({ ...base, ...over });

test('waits while auth or the list loads', () => {
  assert.deepEqual(run({ authLoading: true }), { type: 'wait' });
  assert.deepEqual(run({ listState: 'loading' }), { type: 'wait' });
});

test('unauthenticated goes to /auth with the encoded flat path', () => {
  assert.deepEqual(run({ user: null, pathname: '/projects/42', search: '?tab=2', hash: '#c' }), {
    type: 'redirect',
    to: '/auth?next=' + encodeURIComponent('/projects/42?tab=2#c'),
  });
});

test('list error and empty list fall back to Launch', () => {
  assert.deepEqual(run({ listState: 'error' }), { type: 'redirect', to: '/' });
  assert.deepEqual(run({ workspaces: [] }), { type: 'redirect', to: '/' });
});

test('valid stored slug is honoured and query/hash preserved', () => {
  assert.deepEqual(run({ pathname: '/projects/42', search: '?tab=2', hash: '#c' }), {
    type: 'redirect',
    to: '/w/older/projects/42?tab=2#c',
  });
});

test('stale stored slug falls back to the first dispatcher', () => {
  assert.deepEqual(run({ storedSlug: 'gone' }), { type: 'redirect', to: '/w/disp/fleet' });
});

test('non-allowlisted, protocol-relative and /w/ inputs are notFound', () => {
  for (const pathname of ['/nope', '//evil.com', '//evil.com/fleet', '/\evil.com', '/w/x/fleet', '/w']) {
    assert.deepEqual(run({ pathname }), { type: 'notFound' }, pathname);
    assert.deepEqual(run({ pathname, user: null }), { type: 'notFound' }, pathname);
  }
});

test('page source uses the decision helper and has no hard-coded English', () => {
  const page = readAppSource('app/[...legacy]/page.tsx');
  assert.ok(page);
  assert.deepEqual(findHardcodedEnglish(page.text, 'app/[...legacy]/page.tsx'), []);
  assert.ok(Array.isArray(findDictionaryKeyLiterals(page.text, 'app/[...legacy]/page.tsx')));
  assert.match(page.text, /decideLegacyRedirect/);
  assert.match(page.text, /window\.location\.search/);
  assert.match(page.text, /window\.location\.hash/);
  assert.match(page.text, /notFound\(\)/);
  assert.match(page.text, /readLastSlug/);
  const replaces = page.text.match(/router\.replace\([^)]*\)/g) ?? [];
  assert.deepEqual(replaces, ['router.replace(target)']);
});
