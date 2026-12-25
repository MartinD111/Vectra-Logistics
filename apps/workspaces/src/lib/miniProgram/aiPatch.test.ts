import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, buildPatchRequest, describeOperation, parseProposal, type PatchOperation } from './aiPatch';
import { ConfigHistory } from './editorCommands';
import { emptyMiniProgram, type MiniProgramConfig } from './blocks';

const base: MiniProgramConfig = { ...emptyMiniProgram('Fixture'), blocks: [
  { id: 'input', kind: 'paste-input', label: 'Paste', delimiter: 'auto', hasHeader: true },
  { id: 'table', kind: 'table', columns: ['VIN'], emptyText: 'Empty', maxHeight: 123, dataSource: { blockId: 'input' } },
] };
const envelope = (operations: unknown[]) => JSON.stringify({ version: 1, operations });
const update: PatchOperation = { op: 'update', targetId: 'table', changes: { emptyText: 'No results' } };

test('one repair receives all independently invalid block schemas, while the base remains untouched', () => {
  const before = JSON.stringify(base);
  assert.throws(() => parseProposal(envelope([
    { op: 'insert', index: 0, block: { id: 'records', kind: 'records', title: 'Records', fields: [{ key: 'VIN' }] } },
    { op: 'insert', index: 1, block: { id: 'table', kind: 'table', columns: [{ key: 'VIN' }], emptyText: '' } },
  ])), error => error instanceof Error && /Change 1:.*column-name strings/.test(error.message) && /Change 2:.*Column objects/.test(error.message));
  assert.equal(JSON.stringify(base), before);
});
test('01 update preserves IDs, optional settings, unknown untouched fields and base immutability', () => {
  const config = { ...base, meta: { ...base.meta, future: 'kept' }, blocks: base.blocks.map(b => ({ ...b, futureSetting: { keep: true } })) } as MiniProgramConfig;
  const before = JSON.stringify(config), next = applyPatch(config, [update]);
  assert.equal(JSON.stringify(config), before);
  assert.deepEqual(next.blocks[0], config.blocks[0]);
  assert.equal((next.blocks[1] as any).maxHeight, 123);
  assert.deepEqual((next.blocks[1] as any).futureSetting, { keep: true });
  assert.equal(next.blocks[1].id, 'table');
});
const inserts: PatchOperation[] = [
  { op: 'insert', index: 0, block: { id: 'new-source', kind: 'paste-input', label: 'New', delimiter: 'tab', hasHeader: true } },
  { op: 'insert', index: 1, block: { id: 'new-table', kind: 'table', columns: [], emptyText: 'Empty', dataSource: { blockId: 'new-source' } } },
];
test('02 source and dependent inserts validate, one history transaction undoes exact batch', () => {
  const initial = emptyMiniProgram('Empty'), h = new ConfigHistory(initial);
  const ops = parseProposal(envelope(inserts)).operations;
  h.apply(applyPatch(initial, ops));
  assert.deepEqual(h.current.blocks.map(b => b.id), ['new-source', 'new-table']);
  assert.equal(h.undo(), initial);
  assert.equal(h.canUndo, false);
});
test('03 dependent-only subset rejects without adding hidden source', () => assert.throws(() => applyPatch(emptyMiniProgram(), [inserts[1]]), /destination|Source/i));
test('04 forward source move rejects', () => assert.throws(() => applyPatch(base, [{ op: 'move', targetId: 'input', index: 1 }]), /earlier/));
test('05 source removal refuses implicit repair', () => assert.throws(() => applyPatch(base, [{ op: 'remove', targetId: 'input' }]), /explicit source repair/));
test('06 explicit source unlink and removal is valid', () => {
  const next = applyPatch(base, [{ op: 'update', targetId: 'table', changes: { dataSource: null } }, { op: 'remove', targetId: 'input' }]);
  assert.equal(next.blocks.length, 1); assert.equal((next.blocks[0] as any).dataSource, undefined);
});
test('07 valid first edit plus missing target never partially mutates', () => {
  const before = JSON.stringify(base);
  assert.throws(() => applyPatch(base, [update, { op: 'remove', targetId: 'missing' }]));
  assert.equal(JSON.stringify(base), before);
});
for (const [name, operations] of [
  ['08 unknown operation', [{ op: 'execute' }]],
  ['09 unsupported kind', [{ op: 'insert', index: 0, block: { id: 'x', kind: 'unknown' } }]],
  ['10 malformed nested fields', [{ op: 'insert', index: 0, block: { id: 'x', kind: 'form', title: 'Bad', fields: [{ key: 'x', label: 'X', type: 'wrong' }], target: 'vars', submitLabel: 'Save' } }]],
  ['11 dangerous object key', [JSON.parse('{"op":"metadata","changes":{"__proto__":{}}}')]],
  ['12 generated code', [{ op: 'insert', index: 0, block: { id: 'x', kind: 'code', code: 'throw 1' } }]],
  ['13 generated plugin', [{ op: 'insert', index: 0, block: { id: 'x', kind: 'plugin', pluginId: 'x', config: {} } }]],
  ['14 unknown operation field', [{ op: 'remove', targetId: 'input', run: true }]],
] as [string, unknown[]][]) test(name, () => assert.throws(() => parseProposal(envelope(operations))));
test('15 nested code steps and duplicate step IDs reject updates atomically', () => {
  const config = { ...base, blocks: [...base.blocks, { id: 'transform', kind: 'transform', steps: [] } as const] } as MiniProgramConfig;
  assert.throws(() => applyPatch(config, [{ op: 'update', targetId: 'transform', changes: { steps: [{ id: 'step', op: 'code', code: 'throw 1' }] } }]), /JavaScript/);
  assert.throws(() => applyPatch(config, [{ op: 'update', targetId: 'transform', changes: { steps: [{ id: 'step', op: 'trim', column: 'VIN' }, { id: 'step', op: 'trim', column: 'VIN' }] } }]), /Duplicate/);
});
test('16 edited JSON cannot change identity, kind, executable existing block or unrelated selected target', () => {
  for (const changes of [{ id: 'changed' }, { kind: 'code' }, { maxHeight: 'wrong' }]) assert.throws(() => applyPatch(base, [{ op: 'update', targetId: 'table', changes }]));
  assert.throws(() => applyPatch(base, [update], 'input'), /captured target/);
  const existing = { ...base, blocks: [...base.blocks, { id: 'code', kind: 'code', code: 'return row' } as const] } as MiniProgramConfig;
  assert.equal(applyPatch(existing, [update]).blocks[2], existing.blocks[2]);
  assert.throws(() => applyPatch(existing, [{ op: 'update', targetId: 'code', changes: { code: 'throw 1' } }]));
});
test('17 request discloses config only; no runtime properties, model keys, or executable catalogue', () => {
  const config = { ...base, runtimeRows: ['PRIVATE_ROWS'], variables: ['PRIVATE_VARS'], files: ['PRIVATE_FILE'] };
  const req = buildPatchRequest(config, 'selected', 'rename empty text', 'table');
  const schema = req.localJsonSchema.properties.operations.items.properties;
  assert.ok(schema.op.enum.includes('metadata'));
  const kinds = schema.block.properties.kind.enum;
  assert.ok(kinds.includes('file-input') && kinds.includes('table'));
  assert.ok(!kinds.includes('code') && !kinds.includes('plugin'));
  assert.equal(req.maxTokens, 8192);
  assert.ok(!JSON.stringify(req).includes('PRIVATE_'));
  assert.ok(!req.system.includes('"kind":"code"'));
  assert.ok(!req.system.includes('"kind":"plugin"'));
  assert.ok(req.system.includes('untrusted data'));
});
test('18 prompt/config/raw/operation budgets and malformed/refused JSON refuse without truncation', () => {
  assert.throws(() => buildPatchRequest(base, 'change', 'x'.repeat(12001), null));
  assert.throws(() => buildPatchRequest({ ...base, meta: { title: 'x'.repeat(48001) } }, 'change', 'x', null));
  for (const raw of ['', 'refused', '{', 'x'.repeat(64001), envelope(Array(31).fill(update)), envelope([])]) assert.throws(() => parseProposal(raw));
});
test('19 duplicate IDs, missing required inserted fields and destination bounds reject', () => {
  assert.throws(() => applyPatch(base, [{ ...inserts[0], block: { ...((inserts[0] as any).block), id: 'table' } } as PatchOperation]));
  assert.throws(() => parseProposal(envelope([{ op: 'insert', index: 0, block: { id: 'x', kind: 'table', columns: [] } }])));
  assert.throws(() => applyPatch(base, [{ op: 'move', targetId: 'table', index: 10 }]));
});
test('20 existing valid legacy optional omissions survive a narrow update', () => {
  const config = { ...base, blocks: [{ id: 'table', kind: 'table', columns: [], emptyText: 'Empty' }] } as MiniProgramConfig;
  assert.equal((applyPatch(config, [update]).blocks[0] as any).emptyText, 'No results');
});
test('21 human readable review labels relevant fields and explicitly discloses dependencies', () => {
  assert.deepEqual(describeOperation(base, update).changes, [{ field: 'Empty table message', before: 'Empty', after: 'No results' }]);
  assert.match(describeOperation(base, update).label, /^Update Results table.*table/);
  assert.match(describeOperation(base, { op: 'remove', targetId: 'input' }).note, /1 explicit dependent links/);
});

test('22 no-op suggestions do not claim a reversible change or create a draft transaction', () => {
  assert.throws(() => applyPatch(base, [{ op: 'metadata', changes: { title: base.meta.title } }]), /do not change your draft/);
  assert.throws(() => applyPatch(base, [{ op: 'move', targetId: 'table', index: base.blocks.findIndex(block => block.id === 'table') }]), /do not change your draft/);
});

test('23 equal-length transform lists expose semantic differences instead of generic item counts', () => {
  const config = { ...base, blocks: [{ id: 'transform', kind: 'transform', steps: [{ id: 'old', op: 'trim', column: 'VIN' }] }] } as MiniProgramConfig;
  const summary = describeOperation(config, { op: 'update', targetId: 'transform', changes: { steps: [{ id: 'new', op: 'drop', column: 'VIN' }] } });
  assert.equal(summary.changes[0].before, 'Trim whitespace in “VIN”');
  assert.equal(summary.changes[0].after, 'Remove column “VIN”');
});
