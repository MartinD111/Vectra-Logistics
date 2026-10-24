import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as xlsx from 'xlsx';
import { lookupRows } from './lookup';
import { emptyRuntimeState, evaluateAsync, ProgramEvaluationError } from './evaluate';
import { applyPatch, buildPatchRequest, parseProposal, type PatchOperation } from './aiPatch';
import { emptyMiniProgram, type Block, type LookupBlock, type Row } from './blocks';
import { parseGeneratedConfig } from './generator';
import { ConfigHistory, moveBlock } from './editorCommands';
import { executionSignature } from './executionSignature';

const lookup: LookupBlock = {
  id: 'match', kind: 'lookup', label: 'Match loading plan',
  dataSource: { blockId: 'dispatch' }, lookupSource: { blockId: 'plan' },
  leftKey: 'VIN', rightKey: 'Vehicle', normalization: 'trim',
  columns: [{ from: 'Mass', into: 'Weight' }, { from: 'MRN', into: 'MRN' }, { from: 'Damage 1', into: 'Damage 1' }, { from: 'Damage 2', into: 'Damage 2' }],
  duplicates: 'error', unmatched: 'keep', statusColumn: 'Match status',
};
const left: Row[] = [
  { VIN: ' TESTVIN-A ', Wagon: '429001' }, { VIN: 'TESTVIN-C', Wagon: '437002' }, { VIN: 'TESTVIN-B', Wagon: '429001' },
];
const right: Row[] = [
  { Vehicle: 'TESTVIN-B', Mass: 1500, MRN: 'MRN-1', 'Damage 1': 'Scratch', 'Damage 2': 'Dent' },
  { Mass: 1000, Vehicle: 'TESTVIN-A', MRN: 'MRN-1' }, { MRN: 'MRN-2', Vehicle: ' TESTVIN-C ', Mass: 1200 },
];
const sources: Block[] = ['dispatch', 'plan'].map(id => ({ id, kind: 'paste-input', label: id, delimiter: 'tab', hasHeader: true }));
const state = () => ({ ...emptyRuntimeState(), inputs: { dispatch: structuredClone(left), plan: structuredClone(right) } });
const operations: PatchOperation[] = [...sources, lookup,
  { id: 'table', kind: 'table', columns: [], emptyText: 'No matches', dataSource: { blockId: 'match' } },
  { id: 'export', kind: 'export', label: 'WAG', fileName: 'WAG', formats: ['xlsx'], saveToFolder: false, dataSource: { blockId: 'match' } },
].map((block, index) => ({ op: 'insert', index, block: block as unknown as Record<string, unknown> }));

test('AI proposal → review/undo → runtime matches A/C/B once, preserves damage fields and both source datasets', async () => {
  const original = emptyMiniProgram('Test');
  const history = new ConfigHistory(original);
  const config = applyPatch(original, parseProposal(JSON.stringify({ version: 1, operations })).operations);
  history.apply(config);
  assert.equal(history.undo(), original);
  assert.deepEqual(history.redo(), config);
  const input = state(), before = structuredClone(input);
  const result = await evaluateAsync(config.blocks, input);
  assert.deepEqual(result.final.map(row => row.Weight), [1000, 1200, 1500]);
  assert.deepEqual(result.final.map(row => row.Wagon), ['429001', '437002', '429001']);
  assert.equal(result.final[2]['Damage 2'], 'Dent');
  assert.ok(result.final.every(row => row['Match status'] === 'matched'));
  assert.deepEqual(input, before);
  assert.equal(result.inputTo.table, result.inputTo.export);
});

test('actual XLSX export roundtrip preserves joined values, order and damage columns', async () => {
  // Resolve the browser download adapter only; rowsToBlob and XLSX run unchanged.
  const require = createRequire(__filename);
  const Module = require('node:module');
  const originalLoad = Module._load;
  let exporter: typeof import('../programBuilder/exporter');
  try {
    Module._load = function (name: string, ...args: unknown[]) {
      return name === '@/lib/miniProgram/fileSaver' ? require('./fileSaver') : originalLoad.call(this, name, ...args);
    };
    exporter = require('../programBuilder/exporter');
  } finally { Module._load = originalLoad; }
  const result = await evaluateAsync(applyPatch(emptyMiniProgram(), operations).blocks, state());
  const blob = exporter.rowsToBlob(result.inputTo.export, 'xlsx');
  const workbook = xlsx.read(await blob.arrayBuffer(), { type: 'array' });
  const rows = xlsx.utils.sheet_to_json<Row>(workbook.Sheets.Output);
  assert.deepEqual(rows.map(row => row.Weight), [1000, 1200, 1500]);
  assert.equal(rows[2]['Damage 1'], 'Scratch');
  assert.equal(rows[2]['Damage 2'], 'Dent');
});

test('known header aliases and final projection compose with explicit lookup sources', async () => {
  const alias: Block = { id: 'alias', kind: 'columns', dataSource: { blockId: 'plan' }, columns: [
    { key: 'Vehicle', label: 'VIN', included: true, type: 'text' },
    { key: 'Mass', label: 'kg', included: true, type: 'number' },
  ] };
  const match: LookupBlock = { ...lookup, lookupSource: { blockId: 'alias' }, rightKey: 'VIN', columns: [{ from: 'kg', into: 'Weight' }] };
  const output: Block = { id: 'projection', kind: 'columns', dataSource: { blockId: 'match' }, columns: [
    { key: 'Wagon', label: 'Wagon', type: 'text', included: true },
    { key: 'Weight', label: 'Weight', type: 'number', included: true },
    { key: 'VIN', label: 'VIN', type: 'text', included: false },
    { key: 'Match status', label: 'Match status', type: 'text', included: false },
  ] };
  const result = await evaluateAsync([...sources, alias, match, output], state());
  assert.deepEqual(result.final, [{ Wagon: '429001', Weight: 1000 }, { Wagon: '437002', Weight: 1200 }, { Wagon: '429001', Weight: 1500 }]);
});

test('unmatched and empty keys retain rows with visible status, without matching blank reference keys', () => {
  const rows = lookupRows(lookup, [...left, { VIN: 'missing' }, { VIN: '  ' }, {}], [...right, { Vehicle: '', Mass: 99 }]);
  assert.deepEqual(rows.slice(3).map(row => row['Match status']), ['unmatched', 'empty-key', 'empty-key']);
  assert.ok(rows.slice(3).every(row => row.Weight === null));
  assert.throws(() => lookupRows({ ...lookup, unmatched: 'error' }, [{ VIN: 'missing' }], right), /left row 1/);
});

test('normalized duplicate reference keys stop execution before outputs, including unused duplicate keys', async () => {
  const input = state();
  input.inputs.plan.push({ Vehicle: ' TESTVIN-A ', Mass: 20 });
  const complete: string[] = [];
  await assert.rejects(evaluateAsync([...sources, lookup, { id: 'out', kind: 'table', columns: [] }], input, {
    afterBlock: block => { complete.push(block.id); },
  }), (error: unknown) => error instanceof ProgramEvaluationError && error.blockId === 'match' && /Duplicate reference key/.test(error.message));
  assert.deepEqual(complete, ['dispatch', 'plan']);
  assert.throws(() => lookupRows(lookup, left, [...right, { Vehicle: 'unused' }, { Vehicle: 'unused' }]), /Duplicate/);
});

test('left duplicates stay in order; exact, trim-upper and numeric keys have explicit semantics', () => {
  assert.equal(lookupRows(lookup, [left[0], left[0]], right).length, 2);
  assert.equal(lookupRows({ ...lookup, normalization: 'exact' }, [left[0]], right)[0]['Match status'], 'unmatched');
  assert.equal(lookupRows({ ...lookup, normalization: 'trim-upper' }, [{ VIN: ' testvin-a ' }], right)[0].Weight, 1000);
  assert.equal(lookupRows(lookup, [{ VIN: 123 }], [{ Vehicle: '123', Mass: 5, MRN: 'M', 'Damage 1': '', 'Damage 2': '' }])[0].Weight, 5);
  assert.equal(lookupRows(lookup, [{ VIN: '00123' }], [{ Vehicle: '123', Mass: 5, MRN: 'M', 'Damage 1': '', 'Damage 2': '' }])[0]['Match status'], 'unmatched');
});

test('absent and cleared inputs block matching, while explicitly loaded empty datasets remain valid', async () => {
  const cases: Record<string, Row[]>[] = [{ dispatch: left }, { plan: right }, {}];
  for (const inputs of cases) {
    await assert.rejects(evaluateAsync([...sources, lookup], { ...emptyRuntimeState(), inputs }), /Load both/);
  }
  const result = await evaluateAsync([...sources, lookup], { ...emptyRuntimeState(), inputs: { dispatch: [], plan: [] } });
  assert.deepEqual(result.final, []);
  const projected = { id: 'normalized', kind: 'columns', columns: [], dataSource: { blockId: 'plan' } } as Block;
  await assert.rejects(evaluateAsync([...sources, projected, { ...lookup, lookupSource: { blockId: 'normalized' } }], {
    ...emptyRuntimeState(), inputs: { dispatch: left },
  }), /Load both/);
});

test('missing columns, collisions, unsafe mappings and malformed saved configurations fail visibly', () => {
  assert.throws(() => lookupRows(lookup, [{ Other: 'A' }], right), /Left key column/);
  assert.throws(() => lookupRows(lookup, left, [{ Vehicle: 'A' }]), /Reference column/);
  assert.throws(() => lookupRows(lookup, [{ VIN: 'A', Weight: 9 }], right), /overwrite/);
  assert.throws(() => lookupRows({ ...lookup, columns: [{ from: 'Mass', into: 'Match status' }] }, left, right), /unique/);
  assert.throws(() => lookupRows({ ...lookup, statusColumn: '__proto__' }, left, right), /safe/);
  assert.throws(() => lookupRows({ ...lookup, duplicates: 'last' } as unknown as LookupBlock, left, right), /policy/);
  assert.throws(() => lookupRows(lookup, [{ VIN: {} }], right), /keys must be/);
});

test('both references survive generation ID remapping; forward, missing, port and non-dataset sources reject', () => {
  const raw = { blocks: [...sources, { ...lookup, dataSource: { blockId: '0' }, lookupSource: { blockId: '1' } }] };
  const parsed = parseGeneratedConfig(JSON.stringify(raw));
  assert.equal(parsed.ok, true, parsed.error);
  const [a, b, match] = parsed.config!.blocks;
  assert.ok(match.kind === 'lookup');
  if (match.kind === 'lookup') { assert.equal(match.dataSource.blockId, a.id); assert.equal(match.lookupSource.blockId, b.id); }
  for (const reference of ['2', '99', '-1', '']) {
    assert.equal(parseGeneratedConfig(JSON.stringify({ blocks: [...sources, { ...lookup, dataSource: { blockId: '0' }, lookupSource: { blockId: reference } }] })).ok, false);
  }
  assert.throws(() => applyPatch(emptyMiniProgram(), operations.map(op => op.op === 'insert' && op.block.kind === 'lookup' ? { ...op, block: { ...op.block, lookupSource: { blockId: 'plan', port: 'invented' } } } : op)), /lookupSource|sources/);
  const config = applyPatch(emptyMiniProgram(), operations);
  assert.throws(() => applyPatch(config, [{ op: 'move', targetId: 'plan', index: 4 }]), /earlier/);
  assert.throws(() => applyPatch(config, [{ op: 'remove', targetId: 'plan' }]), /explicit source repair/);
  assert.throws(() => applyPatch(config, [{ op: 'update', targetId: 'match', changes: { lookupSource: { blockId: 'table' } } }]), /earlier dataset/);
  assert.ok(moveBlock(config, 'plan', 1).error);
});

test('selected block edit is atomic and both source and rule changes invalidate old evaluation', () => {
  const config = applyPatch(emptyMiniProgram(), operations);
  const next = applyPatch(config, [{ op: 'update', targetId: 'match', changes: { normalization: 'trim-upper' } }], 'match');
  assert.deepEqual(next.blocks[0], config.blocks[0]);
  assert.notEqual(executionSignature(next.blocks), executionSignature(config.blocks));
  assert.notEqual(executionSignature([{ ...lookup, lookupSource: { blockId: 'other' } }]), executionSignature([lookup]));
  assert.equal(executionSignature([{ ...lookup, label: 'New display title' }]), executionSignature([lookup]));
  const request = buildPatchRequest(emptyMiniProgram(), 'create', 'Match two Excel files by VIN', null);
  assert.match(request.system, /two-source key lookup/);
  assert.match(request.system, /lookupSource/);
  assert.doesNotMatch(request.system, /no.*joins\/lookups between datasets/);
});
