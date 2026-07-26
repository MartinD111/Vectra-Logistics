// Smoke test for grantEligibility.ts's needsGrantCapabilities(), run via
// `npx tsx`. No test framework dependency — mirrors manifest.test.ts's
// plain-Node assert-based numbered-block convention.

import assert from 'node:assert';
import { needsGrantCapabilities } from './grantEligibility';

function baseInstall() {
  return {
    origin: 'ai',
    manifest: { durableAction: { kind: 'action.workflow.run' } } as { durableAction?: { kind: string } },
    granted_action_kinds: [] as string[],
  };
}

// Test 1: AI-origin install with a declared, ungranted durable action needs granting.
{
  const install = baseInstall();
  const result = needsGrantCapabilities(install);
  assert.strictEqual(result, true, 'Test 1 failed: ungranted declared action should need granting');
}

// Test 2: AI-origin install already fully granted does not need granting.
{
  const install = baseInstall();
  install.granted_action_kinds = ['action.workflow.run'];
  const result = needsGrantCapabilities(install);
  assert.strictEqual(result, false, 'Test 2 failed: fully granted install should not need granting');
}

// Test 3: AI-origin install with no durableAction declared has nothing to grant.
{
  const install = baseInstall();
  install.manifest = {};
  const result = needsGrantCapabilities(install);
  assert.strictEqual(result, false, 'Test 3 failed: install without durableAction should not need granting');
}

// Test 4: non-AI origins never need granting, even with a declared-but-ungranted action —
// their grants were already confirmed at install time.
{
  const install = baseInstall();
  install.origin = 'company';
  const result1 = needsGrantCapabilities(install);
  assert.strictEqual(result1, false, 'Test 4 failed: company origin should not need granting');

  install.origin = 'builtin';
  const result2 = needsGrantCapabilities(install);
  assert.strictEqual(result2, false, 'Test 4 failed: builtin origin should not need granting');

  install.origin = 'marketplace';
  const result3 = needsGrantCapabilities(install);
  assert.strictEqual(result3, false, 'Test 4 failed: marketplace origin should not need granting');
}

// Test 5: partial/mismatched grant coverage (a different kind granted) still needs granting.
{
  const install = baseInstall();
  install.granted_action_kinds = ['action.notification.create'];
  const result = needsGrantCapabilities(install);
  assert.strictEqual(result, true, 'Test 5 failed: mismatched grant coverage should still need granting');
}

console.log('grantEligibility.test.ts: all 5 behaviors passed');
