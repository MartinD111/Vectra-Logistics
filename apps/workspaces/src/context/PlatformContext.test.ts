import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvePlatform } from './PlatformContext';

test('resolvePlatform strips the /w/{slug} prefix', () => {
  assert.equal(resolvePlatform('/w/acme/fleet'), 'fleet');
  assert.equal(resolvePlatform('/w/acme/workspaces'), 'workspace');
  assert.equal(resolvePlatform('/w/acme/records'), null);
});

test('resolvePlatform still handles flat paths', () => {
  assert.equal(resolvePlatform('/fleet'), 'fleet');
  assert.equal(resolvePlatform('/marketplace/x'), 'marketplace');
});
