// Smoke test for idSuffix.ts's suggestUniquePluginId(), run via `npx tsx`.
// No test framework dependency — mirrors the plain-Node assert-based smoke
// script pattern used elsewhere in this app (see ./manifest.test.ts).

import assert from 'node:assert';
import { suggestUniquePluginId } from './idSuffix';

// Test 1: no collision — candidate id returned unchanged.
{
  const result = suggestUniquePluginId('com.acme.foo', []);
  assert.strictEqual(result, 'com.acme.foo', 'Test 1 failed: no collision should return the candidate id unchanged');
}

// Test 2: single collision — suffix "-2" appended.
{
  const result = suggestUniquePluginId('com.acme.foo', ['com.acme.foo']);
  assert.strictEqual(result, 'com.acme.foo-2', 'Test 2 failed: a single collision should suggest "-2"');
}

// Test 3: monotonic increment — skips already-taken suffixes.
{
  const result = suggestUniquePluginId('com.acme.foo', ['com.acme.foo', 'com.acme.foo-2']);
  assert.strictEqual(result, 'com.acme.foo-3', 'Test 3 failed: should skip already-taken suffixes and increment monotonically');
}

// Test 4: deterministic — calling twice with the same inputs returns the same output.
{
  const existingIds = ['com.acme.foo', 'com.acme.foo-2'];
  const first = suggestUniquePluginId('com.acme.foo', existingIds);
  const second = suggestUniquePluginId('com.acme.foo', existingIds);
  assert.strictEqual(first, second, 'Test 4 failed: function should be deterministic for the same inputs');
}

// Test 5: no false-positive collision against an unrelated id.
{
  const result = suggestUniquePluginId('com.acme.foo', ['com.acme.bar']);
  assert.strictEqual(result, 'com.acme.foo', 'Test 5 failed: an unrelated existing id should not trigger a suffix');
}

console.log('idSuffix.test.ts: all 5 behaviors passed');
