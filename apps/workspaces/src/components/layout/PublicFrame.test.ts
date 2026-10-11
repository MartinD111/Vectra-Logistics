import assert from 'node:assert/strict';
import { test } from 'node:test';
import Module from 'node:module';
import path from 'node:path';

const resolver = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
const originalResolve = resolver._resolveFilename;
resolver._resolveFilename = (request, ...rest) =>
  originalResolve.call(resolver, request.startsWith('@/') ? path.resolve(__dirname, '../..', request.slice(2)) : request, ...rest);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isShellPath } = require('./PublicFrame') as typeof import('./PublicFrame');

test('isShellPath is true only for /w/{slug} paths', () => {
  assert.equal(isShellPath('/w/acme/fleet'), true);
  assert.equal(isShellPath('/w/acme'), true);
  for (const p of ['/', '/auth', '/setup', '/how-it-works', '/dev/vx', '/fleet', '/w', '/wx/y']) {
    assert.equal(isShellPath(p), false, p);
  }
});
