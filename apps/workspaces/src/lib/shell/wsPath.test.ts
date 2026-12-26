import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NAV } from './navModel';
import { activeNavKey, buildWsHref, legacyTarget, parseWsPath } from './wsPath';

test('parseWsPath', () => {
  assert.deepEqual(parseWsPath('/w/acme-dispatch/fleet/12'), { slug: 'acme-dispatch', rest: '/fleet/12' });
  assert.deepEqual(parseWsPath('/w/acme'), { slug: 'acme', rest: '/' });
  for (const p of ['/fleet', '/w', '/w/', '/w/BAD SLUG/x']) assert.equal(parseWsPath(p), null);
});

test('buildWsHref', () => {
  assert.equal(buildWsHref('acme', '/fleet'), '/w/acme/fleet');
  assert.equal(buildWsHref('acme', '/'), '/w/acme');
  assert.equal(buildWsHref('acme', ''), '/w/acme');
  assert.equal(buildWsHref('BAD/evil', '/x'), '/');
});

test('legacyTarget preserves path, query and hash', () => {
  assert.equal(legacyTarget('/projects/42', '?tab=2', '#c', 'acme'), '/w/acme/projects/42?tab=2#c');
  assert.equal(legacyTarget('/projects/42', 'tab=2', 'c', 'acme'), '/w/acme/projects/42');
  assert.equal(legacyTarget('/clients/42', '?tab=emails', '', 'acme'), '/w/acme/clients/42?tab=emails');
});

test('legacyTarget rejects unsafe or unknown input (evil.com payloads)', () => {
  const bad = [
    '/auth', '/invite/token', '/w/x/fleet', '/unknown', '//evil.com', '/\\evil.com', '/%2F%2Fevil.com',
    '/\t/evil.com', '/fleet\\x', 'evil.com', '/Fleet',
  ];
  for (const p of bad) assert.equal(legacyTarget(p, '', '', 'acme'), null, p);
  assert.equal(legacyTarget('/fleet', '', '', 'Bad Slug'), null);
});

test('activeNavKey', () => {
  const items = NAV.dispatcher;
  assert.equal(activeNavKey('/projects/9', items), 'projects');
  assert.equal(activeNavKey('/clientsX', items), null);
  assert.equal(activeNavKey('/clients', items), 'clients');
  assert.equal(activeNavKey('/nope', items), null);
});
