import assert from 'node:assert/strict';
import test from 'node:test';
import { auth } from './en/auth';
import { en } from './en';
import { launch } from './en/launch';
import { shell } from './en/shell';
import { translate, translatePlural } from './translate';

const DENY = new Set(['cancel', 'save', 'confirm', 'ok', 'yes', 'no', 'submit', 'continue', 'done', 'close', 'retry', 'clear']);

const namespaces: Array<[string, Record<string, string>]> = [
  ['shell', shell],
  ['launch', launch],
  ['auth', auth],
];

test('every key starts with its own namespace and every value is non-empty', () => {
  for (const [prefix, dict] of namespaces) {
    for (const [key, value] of Object.entries(dict)) {
      assert.ok(key.startsWith(`${prefix}.`), `${key} is not in ${prefix}`);
      assert.ok(value.length > 0, `${key} is empty`);
    }
  }
});

test('no value is a bare deny-list label', () => {
  for (const [, dict] of namespaces) {
    for (const [key, value] of Object.entries(dict)) {
      const normalised = value.trim().replace(/[.…!]+$/, '').toLowerCase();
      assert.equal(DENY.has(normalised), false, `${key} is a bare label: ${value}`);
    }
  }
});

test('the combined dictionary only contains the expected prefixes for these files', () => {
  const allowed = /^(common|status|risk|a11y|shell|launch|auth|fleet|programs|automations)\./;
  for (const key of Object.keys(en)) assert.ok(allowed.test(key), `unexpected key ${key}`);
});

test('shell plurals and interpolation', () => {
  assert.equal(translatePlural('shell.palette.results', 1), '1 result');
  assert.equal(translatePlural('shell.palette.results', 3), '3 results');
  assert.equal(translate('shell.switcher.setUp', { kind: 'Spedition' }), 'Set up Spedition');
  assert.ok('shell.nav.label.today' in en);
  assert.ok('shell.palette.footer.jump' in en);
  assert.equal(en['shell.newProject.dismiss'], 'Discard draft');
});

test('launch plurals and interpolation', () => {
  assert.equal(translatePlural('launch.topbar.workspaceCount', 1, { company: 'Acme' }), 'Acme · 1 workspace');
  assert.equal(translatePlural('launch.topbar.workspaceCount', 3, { company: 'Acme' }), 'Acme · 3 workspaces');
  assert.equal(translate('launch.greeting.morning', { name: 'Daniel' }), 'Good morning, Daniel.');
});

test('auth has no email-not-verified login key', () => {
  assert.ok('auth.sso.badge' in en);
  assert.equal(Object.keys(auth).some((key) => /notVerified|unverified/i.test(key)), false);
});
