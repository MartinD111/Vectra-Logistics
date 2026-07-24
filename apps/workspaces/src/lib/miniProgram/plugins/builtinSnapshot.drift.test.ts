// Drift test enforcing D-02: the bundled builtinSnapshot.ts offline-fallback
// snapshot must never silently diverge from the seeded builtin
// `plugin_versions` rows in database/migrations/031_plugins.sql. This turns
// D-02 from a documented-only convention into an enforced one — this test
// fails loudly the moment a future edit adds/removes a builtin plugin in one
// place without the other.
//
// Uses plain node:assert + fs/path only (no new dependency, no live DB
// connection) — mirrors actionKindsDrift.test.ts's exact constraint. Run via
// `npx tsx`.

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { BUILTIN_PLUGIN_SNAPSHOT } from './builtinSnapshot';

// 6 `../` segments: plugins -> miniProgram -> lib -> src -> workspaces ->
// apps -> repo root, then into database/migrations/.
const migrationPath = path.join(
  __dirname,
  '../../../../../../database/migrations/031_plugins.sql'
);
const source = fs.readFileSync(migrationPath, 'utf8');

// Matches the seeded builtin plugin_id string literal immediately following
// each `(NULL,` row opener inside the `INSERT INTO plugin_versions` block
// (the `(` and `NULL` may be separated by a newline + indentation).
const migrationIds = new Set<string>();
const entryPattern = /\(\s*NULL,\s*'([\w.]+)'/g;
let match: RegExpExecArray | null;
while ((match = entryPattern.exec(source)) !== null) {
  migrationIds.add(match[1]);
}

const snapshotIds = new Set(BUILTIN_PLUGIN_SNAPSHOT.map((m) => m.id));

const migrationList = [...migrationIds].sort().join(', ');
const snapshotList = [...snapshotIds].sort().join(', ');
const diffMessage = `builtinSnapshot.drift.test.ts failed: 031_plugins.sql's seeded builtin plugin_id rows [${migrationList}] do not match builtinSnapshot.ts's BUILTIN_PLUGIN_SNAPSHOT ids [${snapshotList}]`;

assert.strictEqual(migrationIds.size, snapshotIds.size, diffMessage);
for (const id of migrationIds) {
  assert.ok(snapshotIds.has(id), diffMessage);
}
for (const id of snapshotIds) {
  assert.ok(migrationIds.has(id), diffMessage);
}

console.log('builtinSnapshot.drift.test.ts: BUILTIN_PLUGIN_SNAPSHOT matches 031_plugins.sql seeded builtin rows');
