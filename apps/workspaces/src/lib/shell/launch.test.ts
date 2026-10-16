import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceListItem } from '@/lib/api/tenantWorkspace.api';
import { dayPart, greetingKey } from './greeting';
import { LAST_WS_KEY, clearLastSlug, pickLastUsed, readLastSlug, resolveLandingSlug, writeLastSlug } from './lastWorkspace';
import { companyNameFrom, deriveTiles, missingKinds, tileAction } from './launch';

const ws = (slug: string, kind: WorkspaceListItem['kind'], created_at: string, name = slug): WorkspaceListItem => ({
  id: slug, slug, name, kind, enabled_modules: [], logo_url: null, primary_color: null,
  accent_color: null, header_title: null, locale: 'en', currency: 'EUR', created_at,
});
const at = (h: number, m = 0) => new Date(2026, 0, 1, h, m);

test('dayPart and greetingKey', () => {
  assert.equal(dayPart(at(5)), 'morning');
  assert.equal(dayPart(at(11, 59)), 'morning');
  assert.equal(dayPart(at(12)), 'afternoon');
  assert.equal(dayPart(at(17, 59)), 'afternoon');
  assert.equal(dayPart(at(18)), 'evening');
  assert.equal(dayPart(at(0, 30)), 'morning');
  assert.equal(greetingKey('evening'), 'launch.greeting.evening');
  assert.equal(greetingKey('morning'), 'launch.greeting.morning');
  assert.equal(greetingKey('afternoon'), 'launch.greeting.afternoon');
});

test('lastWorkspace storage helpers swallow errors', () => {
  const mem = new Map<string, string>();
  const ok = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  writeLastSlug(ok, 'acme');
  assert.equal(mem.get(LAST_WS_KEY), 'acme');
  assert.equal(readLastSlug(ok), 'acme');
  clearLastSlug(ok);
  assert.equal(readLastSlug(ok), null);
  const boom = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
  assert.equal(readLastSlug(boom), null);
  writeLastSlug(boom, 'a');
  clearLastSlug(boom);
  assert.equal(readLastSlug(null), null);
});

test('pickLastUsed and resolveLandingSlug validate against the list', () => {
  const list = [ws('s1', 'spedition', '2026-02-01'), ws('d2', 'dispatcher', '2026-03-01'), ws('d1', 'dispatcher', '2026-01-01')];
  assert.equal(pickLastUsed(list, 'gone'), null);
  assert.equal(pickLastUsed(list, 's1'), 's1');
  assert.equal(resolveLandingSlug(list, 's1'), 's1');
  assert.equal(resolveLandingSlug(list, 'gone'), 'd1');
  assert.equal(resolveLandingSlug([ws('s1', 'spedition', '2026-02-01')], null), 's1');
  assert.equal(resolveLandingSlug([], null), null);
});

test('deriveTiles', () => {
  const list = [ws('d1', 'dispatcher', '2026-01-01'), ws('d0', 'dispatcher', '2025-01-01')];
  const admin = deriveTiles(list, { isAdmin: true, creatingKind: null, lastUsedSlug: 'd0' });
  assert.deepEqual(admin.map((t) => [t.key, t.kind, t.state]), [[1, 'dispatcher', 'open'], [2, 'spedition', 'setup'], [3, 'delivery', 'roadmap']]);
  assert.equal(admin[0].workspace?.slug, 'd0');
  assert.equal(admin[0].isLastUsed, true);
  assert.equal(admin[1].isLastUsed, false);
  const member = deriveTiles([], { isAdmin: false, creatingKind: null, lastUsedSlug: null });
  assert.deepEqual(member.map((t) => t.state), ['askAdmin', 'askAdmin', 'roadmap']);
  const adminEmpty = deriveTiles([], { isAdmin: true, creatingKind: 'spedition', lastUsedSlug: null });
  assert.deepEqual(adminEmpty.map((t) => t.state), ['setup', 'creating', 'roadmap']);
});

test('tileAction', () => {
  const w = ws('d1', 'dispatcher', '2026-01-01');
  assert.deepEqual(tileAction({ kind: 'dispatcher', state: 'open', workspace: w }), { type: 'enter', slug: 'd1' });
  assert.deepEqual(tileAction({ kind: 'dispatcher', state: 'setup', workspace: null }), { type: 'setup-wizard' });
  assert.deepEqual(tileAction({ kind: 'spedition', state: 'setup', workspace: null }), { type: 'create', kind: 'spedition' });
  assert.deepEqual(tileAction({ kind: 'delivery', state: 'roadmap', workspace: null }), { type: 'roadmap-dialog' });
  assert.deepEqual(tileAction({ kind: 'spedition', state: 'askAdmin', workspace: null }), { type: 'ask-admin' });
  assert.deepEqual(tileAction({ kind: 'spedition', state: 'creating', workspace: null }), { type: 'none' });
});

test('companyNameFrom and missingKinds', () => {
  const list = [ws('s1', 'spedition', '2025-01-01', 'Spedition Co'), ws('d1', 'dispatcher', '2026-01-01', 'Acme')];
  assert.equal(companyNameFrom(list), 'Acme');
  assert.equal(companyNameFrom([list[0]]), 'Spedition Co');
  assert.equal(companyNameFrom([]), '');
  assert.deepEqual(missingKinds(list), ['delivery']);
  assert.deepEqual(missingKinds([]), ['dispatcher', 'spedition', 'delivery']);
});
