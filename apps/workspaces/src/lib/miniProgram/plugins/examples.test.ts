// Smoke test for examples.ts's new "Run Workflow" builtin plugin, run via
// `npx tsx`. No test framework dependency — mirrors the plain-Node
// assert-based smoke script pattern used elsewhere in this app.

import assert from 'node:assert';
import { EXAMPLE_PLUGINS } from './examples';
import { validateManifest } from './manifest';

const runWorkflow = EXAMPLE_PLUGINS.find((p) => p.id === 'vectra.runworkflow');

assert.ok(runWorkflow, 'Test failed: "vectra.runworkflow" entry not found in EXAMPLE_PLUGINS');
assert.strictEqual(runWorkflow!.origin, 'builtin', 'Test failed: runWorkflow.origin should be "builtin"');
assert.strictEqual(runWorkflow!.durableAction?.kind, 'action.workflow.run', 'Test failed: runWorkflow.durableAction.kind should be "action.workflow.run"');
assert.strictEqual(runWorkflow!.durableAction?.configFrom.workflow_id, 'config.workflowId', 'Test failed: runWorkflow.durableAction.configFrom.workflow_id should be "config.workflowId"');

const validation = validateManifest(runWorkflow);
assert.strictEqual(validation.ok, true, `Test failed: runWorkflow should pass validateManifest(), errors: ${validation.errors.join(', ')}`);

console.log('examples.test.ts: all behaviors passed');
