// Smoke test for authorSave.ts, run via `npx tsx`. No test framework
// dependency — mirrors the plain-Node assert-based smoke script pattern used
// elsewhere in this app (see ./aiGenerator.test.ts, ./idSuffix.test.ts).

import assert from 'node:assert';
import { ApiError } from '@vectra/api-client';
import {
  buildAuthorPayload, classifySaveError, nextIdAfterCollision, MAX_COLLISION_RETRIES,
} from './authorSave';
import type { PluginBlockManifest } from './manifest';

function fixtureManifest(overrides: Partial<PluginBlockManifest> = {}): PluginBlockManifest {
  return {
    id: 'com.acme.original',
    version: '9.9.9',
    title: 'Original title',
    description: 'A test manifest.',
    icon: 'sparkles',
    group: 'process',
    settingsSchema: [],
    uiSchema: [],
    logic: { kind: 'transform', source: 'return rows;' },
    ...overrides,
  };
}

// Test 1: buildAuthorPayload() overwrites manifest.id/version to the given
// pluginId/'1.0.0', regardless of the input manifest's own id/version
// (defense-in-depth mirror of the backend's own forced overwrite).
{
  const manifest = fixtureManifest();
  const payload = buildAuthorPayload('com.acme.suffixed-2', manifest);
  assert.strictEqual(payload.pluginId, 'com.acme.suffixed-2', 'Test 1 failed: payload.pluginId should equal the given pluginId');
  assert.strictEqual(payload.manifest.id, 'com.acme.suffixed-2', 'Test 1 failed: manifest.id should be overwritten to pluginId');
  assert.strictEqual(payload.manifest.version, '1.0.0', 'Test 1 failed: manifest.version should be forced to 1.0.0');
  assert.strictEqual(payload.manifest.title, 'Original title', 'Test 1 failed: other manifest fields should be preserved');
}

// Test 2: classifySaveError() on a 409 ApiError returns kind: 'collision'.
{
  const result = classifySaveError(new ApiError(409, 'plugin id already exists'));
  assert.strictEqual(result.kind, 'collision', 'Test 2 failed: a 409 ApiError should classify as collision');
  assert.strictEqual(result.message, 'plugin id already exists', 'Test 2 failed: message should be preserved from the ApiError');
}

// Test 3: classifySaveError() on a non-409 ApiError returns kind: 'other'.
{
  const result = classifySaveError(new ApiError(400, 'invalid manifest'));
  assert.strictEqual(result.kind, 'other', 'Test 3 failed: a 400 ApiError should classify as other');
  assert.strictEqual(result.message, 'invalid manifest', 'Test 3 failed: message should be preserved from the ApiError');
}

// Test 4: classifySaveError() on a plain Error returns kind: 'other' with the error's message.
{
  const result = classifySaveError(new Error('network failure'));
  assert.strictEqual(result.kind, 'other', 'Test 4 failed: a plain Error should classify as other');
  assert.strictEqual(result.message, 'network failure', 'Test 4 failed: message should be preserved from the Error');
}

// Test 5: classifySaveError() on a non-Error value returns kind: 'other' with a sensible fallback message.
{
  const result = classifySaveError('not an error');
  assert.strictEqual(result.kind, 'other', 'Test 5 failed: a non-Error value should classify as other');
  assert.strictEqual(typeof result.message, 'string', 'Test 5 failed: message should be a string');
  assert.ok(result.message.length > 0, 'Test 5 failed: message should be non-empty');
}

// Test 6: nextIdAfterCollision() produces a strictly new id not present in triedIds.
{
  const triedIds = ['com.acme.foo'];
  const next = nextIdAfterCollision('com.acme.foo', triedIds);
  assert.ok(!triedIds.includes(next), 'Test 6 failed: next id should not already be in triedIds');
  assert.notStrictEqual(next, 'com.acme.foo', 'Test 6 failed: next id should differ from the current id');
}

// Test 7: a loop of MAX_COLLISION_RETRIES sequential nextIdAfterCollision()
// calls, accumulating triedIds each time (mirroring the component's own
// retry loop), produces MAX_COLLISION_RETRIES distinct ids with no repeats —
// proving the retry loop is guaranteed to terminate and always makes forward
// progress.
{
  let currentId = 'com.acme.foo';
  const triedIds: string[] = [];
  const produced: string[] = [];
  for (let attempt = 0; attempt < MAX_COLLISION_RETRIES; attempt++) {
    const next = nextIdAfterCollision(currentId, triedIds);
    assert.ok(!triedIds.includes(next), `Test 7 failed: attempt ${attempt} produced an id already tried`);
    assert.ok(!produced.includes(next), `Test 7 failed: attempt ${attempt} produced a repeated id`);
    triedIds.push(currentId);
    produced.push(next);
    currentId = next;
  }
  assert.strictEqual(produced.length, MAX_COLLISION_RETRIES, 'Test 7 failed: should have produced MAX_COLLISION_RETRIES ids');
  assert.strictEqual(new Set(produced).size, MAX_COLLISION_RETRIES, 'Test 7 failed: all produced ids should be distinct');
}

console.log('authorSave.test.ts: all 7 behaviors passed');
