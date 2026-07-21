// Drift test enforcing D-03: manifest.ts's IMPLEMENTED_DURABLE_ACTION_KINDS
// must stay in lockstep with the backend's real (non-501) ACTION_HANDLERS
// entries. This turns D-03 from a documented-only convention into an
// enforced one — this test fails loudly the moment a future phase adds a
// real handler for 'action.record.update'/'action.connector.invoke' without
// updating manifest.ts, or vice versa.
//
// Uses plain node:assert + fs/path only (no new dependency, no cross-app
// TypeScript import — apps/workspaces cannot import from apps/api, a
// different app with a different tsconfig). Run via `npx tsx`.

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { IMPLEMENTED_DURABLE_ACTION_KINDS } from './manifest';

const backendPath = path.join(
  __dirname,
  '../../../../../api/src/domains/actions/actions.handlers.ts'
);
const source = fs.readFileSync(backendPath, 'utf8');

const bodyMatch = source.match(/ACTION_HANDLERS[^=]*=\s*\{([\s\S]*?)\n\};/);
assert.ok(bodyMatch, 'actionKindsDrift.test.ts failed: could not locate ACTION_HANDLERS object body in actions.handlers.ts');
const body = bodyMatch![1];

const realKinds = new Set<string>();
const entryPattern = /'([\w.]+)':\s*(notImplemented\(|async)/g;
let match: RegExpExecArray | null;
while ((match = entryPattern.exec(body)) !== null) {
  const [, kind, marker] = match;
  if (marker === 'async') {
    realKinds.add(kind);
  }
}

const backendList = [...realKinds].sort().join(', ');
const frontendList = [...IMPLEMENTED_DURABLE_ACTION_KINDS].sort().join(', ');
const diffMessage = `actionKindsDrift.test.ts failed: backend real ACTION_HANDLERS entries [${backendList}] do not match manifest.ts's IMPLEMENTED_DURABLE_ACTION_KINDS [${frontendList}]`;

assert.strictEqual(
  realKinds.size,
  IMPLEMENTED_DURABLE_ACTION_KINDS.size,
  diffMessage
);

for (const kind of realKinds) {
  assert.ok(IMPLEMENTED_DURABLE_ACTION_KINDS.has(kind), diffMessage);
}
for (const kind of IMPLEMENTED_DURABLE_ACTION_KINDS) {
  assert.ok(realKinds.has(kind), diffMessage);
}

console.log('actionKindsDrift.test.ts: IMPLEMENTED_DURABLE_ACTION_KINDS matches backend ACTION_HANDLERS non-stub entries');
