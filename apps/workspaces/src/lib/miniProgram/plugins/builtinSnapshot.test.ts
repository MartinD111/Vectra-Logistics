// Smoke test for builtinSnapshot.ts (renamed from examples.ts) plus
// registry.ts's hydrate()/hydrateInstalledPlugins() additive-seed behavior.
// Run via `npx tsx`. No test framework dependency — mirrors the plain-Node
// assert-based smoke script pattern used elsewhere in this app.

import assert from 'node:assert';
import { BUILTIN_PLUGIN_SNAPSHOT } from './builtinSnapshot';
import { validateManifest } from './manifest';
import type { PluginBlockManifest } from './manifest';
import { PluginRegistry, pluginRegistry, hydrateInstalledPlugins } from './registry';
import { pluginsApi } from '../../api/plugins.api';

// ── Renamed smoke-test assertions (formerly examples.test.ts) ──────────────

const runWorkflow = BUILTIN_PLUGIN_SNAPSHOT.find((p) => p.id === 'vectra.runworkflow');

assert.ok(runWorkflow, 'Test failed: "vectra.runworkflow" entry not found in BUILTIN_PLUGIN_SNAPSHOT');
assert.strictEqual(runWorkflow!.origin, 'builtin', 'Test failed: runWorkflow.origin should be "builtin"');
assert.strictEqual(runWorkflow!.durableAction?.kind, 'action.workflow.run', 'Test failed: runWorkflow.durableAction.kind should be "action.workflow.run"');
assert.strictEqual(runWorkflow!.durableAction?.configFrom.workflow_id, 'config.workflowId', 'Test failed: runWorkflow.durableAction.configFrom.workflow_id should be "config.workflowId"');

const snapshotValidation = validateManifest(runWorkflow);
assert.strictEqual(snapshotValidation.ok, true, `Test failed: runWorkflow should pass validateManifest(), errors: ${snapshotValidation.errors.join(', ')}`);

// ── Behavior 1: constructor seed is builtin-only and synchronous ───────────

const freshRegistry1 = new PluginRegistry(BUILTIN_PLUGIN_SNAPSHOT);
assert.strictEqual(freshRegistry1.list().length, 4, 'Test failed: constructor seed should expose exactly the 4 builtin manifests immediately');
assert.deepStrictEqual(
  freshRegistry1.list().map((m) => m.id).sort(),
  BUILTIN_PLUGIN_SNAPSHOT.map((m) => m.id).sort(),
  'Test failed: constructor seed ids should exactly match BUILTIN_PLUGIN_SNAPSHOT ids'
);

// ── Behavior 2: hydrate() is additive, never removes existing builtins ─────

const nonBuiltinManifest: PluginBlockManifest = {
  id: 'company.custom.example',
  version: '1.0.0',
  title: 'Custom company plugin',
  description: 'A non-builtin manifest used only in this test.',
  icon: 'Puzzle',
  group: 'process',
  origin: 'company',
  settingsSchema: [],
  uiSchema: [{ node: 'text', text: 'custom', variant: 'muted' }],
  logic: { kind: 'transform', source: 'return { rows: rows };' },
};

const freshRegistry2 = new PluginRegistry(BUILTIN_PLUGIN_SNAPSHOT);
freshRegistry2.hydrate([nonBuiltinManifest]);
const afterHydrateIds = freshRegistry2.list().map((m) => m.id);
assert.strictEqual(afterHydrateIds.length, 5, 'Test failed: hydrate() should add exactly one manifest to the 4 builtins');
for (const builtin of BUILTIN_PLUGIN_SNAPSHOT) {
  assert.ok(afterHydrateIds.includes(builtin.id), `Test failed: hydrate() should not remove builtin "${builtin.id}"`);
}
assert.ok(afterHydrateIds.includes('company.custom.example'), 'Test failed: hydrate() should add the non-builtin manifest');

// ── Behavior 3: hydrate([]) is a batched no-op (exactly one emit) ──────────

const freshRegistry3 = new PluginRegistry(BUILTIN_PLUGIN_SNAPSHOT);
let emitCount = 0;
const unsubscribe = freshRegistry3.subscribe(() => { emitCount += 1; });
const beforeEmptyHydrateIds = freshRegistry3.list().map((m) => m.id).sort();
freshRegistry3.hydrate([]);
const afterEmptyHydrateIds = freshRegistry3.list().map((m) => m.id).sort();
unsubscribe();
assert.deepStrictEqual(afterEmptyHydrateIds, beforeEmptyHydrateIds, 'Test failed: hydrate([]) should not change the registry snapshot');
assert.strictEqual(emitCount, 1, `Test failed: hydrate([]) should trigger exactly one batched emit(), got ${emitCount}`);

// ── Behavior 4: hydrateInstalledPlugins() fails silently, builtins remain ──

async function main(): Promise<void> {
  // Monkey-patch the shared pluginsApi export's method (plain object,
  // mutable property) to simulate an unreachable backend without a real
  // network call.
  const originalListInstalls = pluginsApi.listInstalls;
  pluginsApi.listInstalls = () =>
    Promise.reject(new Error('simulated network failure'));

  try {
    await hydrateInstalledPlugins();
  } finally {
    pluginsApi.listInstalls = originalListInstalls;
  }

  const idsAfterFailedHydration = pluginRegistry.list().map((m) => m.id);
  for (const builtin of BUILTIN_PLUGIN_SNAPSHOT) {
    assert.ok(idsAfterFailedHydration.includes(builtin.id), `Test failed: hydrateInstalledPlugins() should keep builtin "${builtin.id}" after a fetch failure (D-06)`);
  }

  console.log('builtinSnapshot.test.ts: all behaviors passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
