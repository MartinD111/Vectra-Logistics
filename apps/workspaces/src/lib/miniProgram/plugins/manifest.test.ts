// Smoke test for manifest.ts's durableAction closed-vocabulary validation,
// run via `npx tsx`. No test framework dependency — mirrors the plain-Node
// assert-based smoke script pattern used elsewhere in this app
// (see components/tree/treeFilters.test.ts).

import assert from 'node:assert';
import { validateManifest, type PluginBlockManifest } from './manifest';

function baseManifest(): PluginBlockManifest {
  return {
    id: 'com.acme.test',
    version: '1.0.0',
    title: 'Test Plugin',
    description: 'A test plugin',
    icon: 'square',
    group: 'process',
    settingsSchema: [],
    uiSchema: [],
    logic: { kind: 'transform', source: 'return rows;' },
  };
}

// Test 1: durableAction.kind outside the implemented set is rejected.
{
  const manifest = {
    ...baseManifest(),
    durableAction: { kind: 'action.record.update', configFrom: {} },
  };

  const result = validateManifest(manifest);
  assert.strictEqual(result.ok, false, 'Test 1 failed: unimplemented durableAction.kind should be rejected');
  assert.ok(
    result.errors.some((e) => /durableAction\.kind/.test(e)),
    'Test 1 failed: errors should contain a durableAction.kind message'
  );
}

// Test 2: a well-formed durableAction with an implemented kind is accepted.
{
  const manifest = {
    ...baseManifest(),
    durableAction: { kind: 'action.workflow.run', configFrom: { workflow_id: 'config.workflowId' } },
  };

  const result = validateManifest(manifest);
  assert.strictEqual(result.ok, true, 'Test 2 failed: well-formed durableAction should be accepted');
}

// Test 3: a non-object durableAction is rejected.
{
  const manifest = {
    ...baseManifest(),
    durableAction: 'not-an-object',
  };

  const result = validateManifest(manifest);
  assert.strictEqual(result.ok, false, 'Test 3 failed: non-object durableAction should be rejected');
  assert.ok(
    result.errors.includes('durableAction must be an object'),
    'Test 3 failed: errors should contain "durableAction must be an object"'
  );
}

// Test 4: omitting durableAction entirely is still valid (additive/optional).
{
  const manifest = baseManifest();

  const result = validateManifest(manifest);
  assert.strictEqual(result.ok, true, 'Test 4 failed: manifest without durableAction should remain valid');
}

console.log('manifest.test.ts: all 4 behaviors passed');
