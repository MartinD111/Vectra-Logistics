// Smoke test for durableAction.ts, run via `npx tsx`. No test framework
// dependency — mirrors the plain-Node assert-based smoke script pattern used
// elsewhere in this app (see treeFilters.test.ts).

import assert from 'node:assert';
import { ApiError } from '@vectra/api-client';
import { mapConfigFrom, buildActionInput, mapActionErrorMessage } from './durableAction';

// Test 1: mapConfigFrom resolves a config.-prefixed path against ctx.config.
{
  const result = mapConfigFrom({ workflow_id: 'config.workflowId' }, { config: { workflowId: 'wf-123' }, vars: {} });
  assert.deepStrictEqual(result, { workflow_id: 'wf-123' }, 'Test 1 failed: config.-prefixed path should resolve against ctx.config');
}

// Test 2: mapConfigFrom resolves a vars.-prefixed path against ctx.vars; unresolvable paths -> undefined.
{
  const result = mapConfigFrom({ note: 'vars.myVar' }, { config: {}, vars: { myVar: 'hello' } });
  assert.deepStrictEqual(result, { note: 'hello' }, 'Test 2 failed: vars.-prefixed path should resolve against ctx.vars');

  const unresolvable = mapConfigFrom({ note: 'unknownPrefix.foo' }, { config: {}, vars: {} });
  assert.strictEqual(unresolvable.note, undefined, 'Test 2 failed: unrecognized prefix should resolve to undefined, not throw');

  const missingKey = mapConfigFrom({ note: 'vars.missing' }, { config: {}, vars: {} });
  assert.strictEqual(missingKey.note, undefined, 'Test 2 failed: missing key should resolve to undefined, not throw');
}

// Test 3: buildActionInput for action.workflow.run includes both the mapped config AND idempotency_key.
{
  const result = buildActionInput('action.workflow.run', { workflow_id: 'config.workflowId' }, { config: { workflowId: 'wf-1' }, vars: {} }, 'key-A');
  assert.strictEqual(result.workflow_id, 'wf-1', 'Test 3 failed: mapped config field missing from buildActionInput output');
  assert.strictEqual(result.idempotency_key, 'key-A', 'Test 3 failed: idempotency_key missing from action.workflow.run input');
}

// Test 4: a different clickKey produces a different idempotency_key — never reused across two calls.
{
  const resultA = buildActionInput('action.workflow.run', { workflow_id: 'config.workflowId' }, { config: { workflowId: 'wf-1' }, vars: {} }, 'key-A');
  const resultB = buildActionInput('action.workflow.run', { workflow_id: 'config.workflowId' }, { config: { workflowId: 'wf-1' }, vars: {} }, 'key-B');
  assert.strictEqual(resultA.idempotency_key, 'key-A', 'Test 4 failed: first call should carry key-A');
  assert.strictEqual(resultB.idempotency_key, 'key-B', 'Test 4 failed: second call should carry key-B');
  assert.notStrictEqual(resultA.idempotency_key, resultB.idempotency_key, 'Test 4 failed: idempotency_key must never be reused across two separate clicks');
}

// Test 5: buildActionInput for action.notification.create does NOT inject idempotency_key.
{
  const result = buildActionInput('action.notification.create', { title: 'config.msg' }, { config: { msg: 'hi' }, vars: {} }, 'key-C');
  assert.strictEqual(result.title, 'hi', 'Test 5 failed: mapped config field missing from buildActionInput output');
  assert.strictEqual('idempotency_key' in result, false, 'Test 5 failed: idempotency_key must not be injected for action.notification.create');
}

// Test 6: mapActionErrorMessage maps known ApiError statuses, plain Error, and non-Error values.
{
  assert.strictEqual(mapActionErrorMessage(new ApiError(403, 'no grant')), 'Not permitted', 'Test 6 failed: 403 should map to "Not permitted"');
  assert.strictEqual(mapActionErrorMessage(new ApiError(501, 'not implemented')), "This action isn't available yet", 'Test 6 failed: 501 should map to the not-available message');

  const fallback = mapActionErrorMessage(new ApiError(400, 'bad input'));
  assert.notStrictEqual(fallback, 'bad input', 'Test 6 failed: raw server message must not be surfaced for a generic ApiError status');
  assert.notStrictEqual(fallback, '400', 'Test 6 failed: raw status code must not be surfaced');
  assert.ok(fallback.length > 0, 'Test 6 failed: fallback message must be a non-empty string');

  assert.strictEqual(mapActionErrorMessage(new Error('network down')), 'network down', 'Test 6 failed: plain Error should pass through its message');

  const nonError = mapActionErrorMessage('not an error');
  assert.ok(typeof nonError === 'string' && nonError.length > 0, 'Test 6 failed: non-Error value should produce a generic non-empty fallback string');
}

console.log('durableAction.test.ts: all 6 behaviors passed');
