import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { FLAT_PREFIXES, STAY_FLAT } from './wsPath';

const APP_DIR = path.resolve(__dirname, '..', '..', 'app');
const WS_DIR = path.join(APP_DIR, 'w', '[slug]');

/** Placeholder routes added by Task 2; exempt from the "must exist" direction in Task 1 only. */
const PLACEHOLDERS_PENDING: readonly string[] = ['tower', 'pipeline', 'today'];

const NON_ROUTE_LEFTOVERS = ['canvas-review-local', 'copilot-review-local', 'page-canvas-review-local', 'components'];

const isGroup = (name: string) => /^\(.+\)$/.test(name);

function dirsOf(directory: string): string[] {
  return readdirSync(directory).filter((name) => statSync(path.join(directory, name)).isDirectory());
}

function urlSegments(directory: string): string[] {
  return dirsOf(directory).flatMap((name) => (isGroup(name) ? urlSegments(path.join(directory, name)) : [name]));
}

test('first-level app directories are only stay-flat, review leftovers, the route tree or the legacy catch-all', () => {
  const allowed = new Set<string>([...STAY_FLAT, ...NON_ROUTE_LEFTOVERS, '[...legacy]']);
  const unexpected = dirsOf(APP_DIR).filter((name) => !allowed.has(name));
  assert.deepEqual(unexpected, []);
});

test('route tree under w/[slug] matches FLAT_PREFIXES', () => {
  const segments = new Set(urlSegments(WS_DIR));
  const missingFromAllowlist = [...segments].filter((s) => !FLAT_PREFIXES.includes(s));
  assert.deepEqual(missingFromAllowlist, []);
  const missingFromTree = FLAT_PREFIXES.filter((p) => !segments.has(p) && !PLACEHOLDERS_PENDING.includes(p));
  assert.deepEqual(missingFromTree, []);
});

test('no former flat route directory keeps a page or route handler', () => {
  for (const prefix of FLAT_PREFIXES) {
    for (const file of ['page.tsx', 'route.ts']) {
      assert.equal(existsSync(path.join(APP_DIR, prefix, file)), false, `${prefix}/${file}`);
    }
  }
});

test('placeholder pages exist once added', () => {
  for (const name of PLACEHOLDERS_PENDING) {
    const page = path.join(WS_DIR, name, 'page.tsx');
    if (existsSync(path.join(WS_DIR, name))) assert.ok(existsSync(page), name);
  }
});
