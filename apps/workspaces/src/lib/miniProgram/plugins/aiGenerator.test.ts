// Smoke test for aiGenerator.ts, run via `npx tsx`. No test framework
// dependency — mirrors the plain-Node assert-based smoke script pattern used
// elsewhere in this app (see manifest.test.ts, durableAction.test.ts).

import assert from 'node:assert';
import { buildAuthoringSystemPrompt, parseGeneratedManifest } from './aiGenerator';
import { IMPLEMENTED_DURABLE_ACTION_KINDS } from './manifest';

// Test 1: buildAuthoringSystemPrompt([]) embeds the closed durable-action
// vocabulary (imported from manifest.ts, never hand-typed) and nothing else
//'action.'-prefixed.
{
  const prompt = buildAuthoringSystemPrompt([]);
  assert.ok(prompt.includes('action.notification.create'), 'Test 1 failed: prompt should include action.notification.create');
  assert.ok(prompt.includes('action.workflow.run'), 'Test 1 failed: prompt should include action.workflow.run');

  const actionTokens = prompt.match(/action\.[a-zA-Z]+(?:\.[a-zA-Z]+)*/g) ?? [];
  const uniqueTokens = new Set(actionTokens);
  assert.deepStrictEqual(
    uniqueTokens,
    new Set(IMPLEMENTED_DURABLE_ACTION_KINDS),
    'Test 1 failed: prompt should not contain any hallucinated extra "action."-prefixed token'
  );
}

// Test 2: buildAuthoringSystemPrompt(['vin', 'weight']) includes the dataset
// column names as additive context (D-03).
{
  const prompt = buildAuthoringSystemPrompt(['vin', 'weight']);
  assert.ok(prompt.includes('vin'), 'Test 2 failed: prompt should include column "vin"');
  assert.ok(prompt.includes('weight'), 'Test 2 failed: prompt should include column "weight"');
}

// Test 3: parseGeneratedManifest() successfully parses a well-formed JSON manifest response.
{
  const raw = '{"id":"com.acme.foo","title":"Foo","version":"1.0.0","group":"process","settingsSchema":[],"uiSchema":[],"logic":{"kind":"transform","source":"return rows;"}}';
  const result = parseGeneratedManifest(raw);
  assert.strictEqual(result.ok, true, 'Test 3 failed: well-formed JSON should parse ok');
  assert.strictEqual(result.error, undefined, 'Test 3 failed: no error expected on success');
  assert.deepStrictEqual(
    result.manifest,
    {
      id: 'com.acme.foo', title: 'Foo', version: '1.0.0', group: 'process',
      settingsSchema: [], uiSchema: [], logic: { kind: 'transform', source: 'return rows;' },
    },
    'Test 3 failed: parsed manifest should match the raw JSON object'
  );
}

// Test 4: parseGeneratedManifest() fails gracefully on non-JSON input (D-07).
{
  const result = parseGeneratedManifest('not json at all');
  assert.strictEqual(result.ok, false, 'Test 4 failed: non-JSON input should fail');
  assert.strictEqual(typeof result.error, 'string', 'Test 4 failed: error should be a string');
  assert.ok(result.error!.length > 0, 'Test 4 failed: error should be non-empty');
}

// Test 5: parseGeneratedManifest() extracts JSON wrapped in a markdown fence.
{
  const raw = '```json\n{"id":"x"}\n```';
  const result = parseGeneratedManifest(raw);
  assert.strictEqual(result.ok, true, 'Test 5 failed: fenced JSON should parse ok');
  assert.deepStrictEqual(result.manifest, { id: 'x' }, 'Test 5 failed: parsed manifest should match the fenced JSON object');
}

// Test 6: parseGeneratedManifest() never calls validateManifest — structural
// validation stays the caller's responsibility (D-05/AIP-01).
{
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const source = fs.readFileSync(path.join(__dirname, 'aiGenerator.ts'), 'utf8');
  assert.ok(!/\bimport\b[^;]*validateManifest/.test(source), 'Test 6 failed: aiGenerator.ts must not import validateManifest');
}

console.log('aiGenerator.test.ts: all 6 behaviors passed');
