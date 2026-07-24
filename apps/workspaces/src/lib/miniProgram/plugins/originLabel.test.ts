// Structural check enforcing PLG-05: every plugin manifest must carry a
// non-empty, valid `origin` from the closed PluginOrigin vocabulary, and
// every builtin manifest's origin must specifically be 'builtin' (not just
// "some valid value"). Proven at the data layer here, ahead of Plan 37-07's
// actual origin-badge rendering UI change. Plain node:assert, run via
// `npx tsx`.

import assert from 'node:assert';
import { BUILTIN_PLUGIN_SNAPSHOT } from './builtinSnapshot';

const VALID_ORIGINS = ['builtin', 'company', 'ai', 'marketplace'];

assert.ok(BUILTIN_PLUGIN_SNAPSHOT.length > 0, 'Test failed: BUILTIN_PLUGIN_SNAPSHOT should not be empty');

for (const manifest of BUILTIN_PLUGIN_SNAPSHOT) {
  assert.strictEqual(
    typeof manifest.origin,
    'string',
    `Test failed: manifest "${manifest.id}" should have a string origin`
  );
  assert.ok(
    VALID_ORIGINS.includes(manifest.origin as string),
    `Test failed: manifest "${manifest.id}" origin "${manifest.origin}" is not in the closed PluginOrigin vocabulary [${VALID_ORIGINS.join(', ')}]`
  );
  assert.strictEqual(
    manifest.origin,
    'builtin',
    `Test failed: builtin manifest "${manifest.id}" should have origin === 'builtin', got "${manifest.origin}"`
  );
}

console.log('originLabel.test.ts: every BUILTIN_PLUGIN_SNAPSHOT entry carries a valid, correct origin');
