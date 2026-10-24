import test from 'node:test';
import assert from 'node:assert/strict';
import * as xlsx from 'xlsx';
import JSZip from 'jszip';
import { numeric, expression, processRows, validExpression, validOperation, type Expression } from './dataOperations';
import { workbookBlob, reportText, validWorkbookSheets, type WorkbookSheet } from './workbook';
import { evaluateAsync, emptyRuntimeState } from './evaluate';
import { parseSpreadsheet } from '../programBuilder/parse';
import { applyPatch, parseProposal, buildPatchRequest, type PatchOperation } from './aiPatch';
import { emptyMiniProgram, type Block, type DataProcessBlock, type LookupBlock, type Row } from './blocks';
import { validateRestoredDefinition } from './snapshots';
import { executionSignature } from './executionSignature';

const col = (column: string): Expression => ({ column });
const val = (value: string | number | boolean): Expression => ({ value });
const op = (op: Extract<Expression, { op: string }>['op'], ...args: Expression[]): Expression => ({ op, args });
const variable = (variable: string): Expression => ({ variable });
const source = (blockId: string) => ({ blockId });

test('summary-only AI email templates get inert row/download defaults without mutating the proposal', () => {
  const proposal = parseProposal(JSON.stringify({ version: 1, operations: [{ op: 'insert', index: 0, block: { id: 'mail', kind: 'text-report', label: 'Summary', template: 'Weight {{vars.total.Weight}}' } }] }));
  const before = JSON.stringify(proposal);
  const next = applyPatch(emptyMiniProgram(), proposal.operations);
  assert.equal(JSON.stringify(proposal), before);
  const report = next.blocks[0];
  assert.equal(report.kind, 'text-report');
  if (report.kind !== 'text-report') throw new Error('Expected text report');
  assert.equal(reportText(report.template, report.rowTemplate, report.separator, [], { 'total.Weight': 3700 }), 'Weight 3700');
  assert.throws(() => parseProposal(JSON.stringify({ version: 1, operations: [{ op: 'insert', index: 0, block: { id: 'mail', kind: 'text-report', label: 'Summary' } }] })), /template/);
});
const input = (id: string): Block => ({ id, kind: 'file-input', label: id, accept: ['xlsx', 'csv'], multiple: false, headerAutoDetect: false });
const lookup: LookupBlock = { id: 'joined', kind: 'lookup', label: 'Match', when: op('eq', variable('mode'), val('merge')), dataSource: source('a'), lookupSource: source('b'), leftKey: 'VIN', rightKey: 'Vehicle', normalization: 'trim', columns: ['Weight', 'Value', 'MRN', 'Damage', 'Damage (2)'].map(key => ({ from: key, into: key })), duplicates: 'error', unmatched: 'error', statusColumn: 'Match' };
const calc = (id: string, from: string, operation: DataProcessBlock['operation']): DataProcessBlock => ({ id, kind: 'data-process', label: id, dataSource: source(from), operation });
const blocks: Block[] = [
  { id: 'inputs-page', kind: 'page', label: 'Excel inputs' },
  { id: 'params', kind: 'form', title: 'Parameters', target: 'vars', submitLabel: 'Apply', fields: [{ key: 'mode', label: 'Source', type: 'select', options: ['merge', 'wag'], defaultValue: 'merge' }, { key: 'T1', label: 'T1', type: 'checkbox', defaultValue: false }] },
  input('a'), input('b'), input('wag'), lookup,
  calc('active', 'joined', { op: 'select', choices: [{ when: op('eq', variable('mode'), val('wag')), source: source('wag') }], fallback: source('joined') }),
  calc('lf', 'active', { op: 'derive', fields: [{ into: 'LF', expr: op('if', op('contains', col('Wagon'), val('429')), val(10), op('if', op('contains', col('Wagon'), val('437')), val(13), val(0))) }, { into: 'No', expr: { index: true } }] }),
  calc('seq', 'lf', { op: 'sequence', column: 'Wagon', into: 'Deck', firstLabel: 'lower', laterLabel: 'upper' }),
  calc('wagon-totals', 'seq', { op: 'aggregate', groupBy: ['Wagon'], metrics: [{ op: 'sum', column: 'Weight', into: 'Weight' }, { op: 'sum', column: 'Value', into: 'Value' }, { op: 'count', into: 'Vehicles' }] }),
  calc('mrn-totals', 'seq', { op: 'aggregate', groupBy: ['MRN'], metrics: [{ op: 'sum', column: 'Weight', into: 'Weight' }, { op: 'count', into: 'Vehicles' }] }),
  calc('summary', 'seq', { op: 'aggregate', groupBy: [], metrics: [{ op: 'sum', column: 'Weight', into: 'Weight' }, { op: 'sum', column: 'Value', into: 'Value' }, { op: 'count', into: 'Vehicles' }, { op: 'distinctCount', column: 'Wagon', into: 'Wagons' }], publishAs: 'total' }),
  calc('damages', 'seq', { op: 'filter', predicate: op('or', op('ne', op('trim', col('Damage')), val('')), op('ne', op('trim', col('Damage (2)')), val(''))) }),
  { id: 'reports-page', kind: 'page', label: 'Reports' },
  { id: 'table', kind: 'table', columns: [], dataSource: source('seq') },
];
async function excel(name: string, matrix: unknown[][]) {
  const wb = xlsx.utils.book_new(); xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(matrix), 'Data');
  return parseSpreadsheet(new File([xlsx.write(wb, { type: 'array', bookType: 'xlsx' })], name), false);
}
async function fixture() {
  const a = await excel('odstrelek.xlsx', [['VIN', 'Wagon'], [' TESTVIN-A ', '429001'], ['TESTVIN-C', '437002'], ['TESTVIN-B', '429001']]);
  const b = await excel('plan.xlsx', [['Vehicle', 'Weight', 'Value', 'MRN', 'Damage', 'Damage'], ['TESTVIN-B', 1500, 20000, 'MRN-1', '', 'Dent'], ['TESTVIN-A', 1000, 10000, 'MRN-1', '', ''], [' TESTVIN-C ', 1200, 15000, 'MRN-2', '', '']]);
  return { ...emptyRuntimeState(), inputs: { a: a.rows, b: b.rows } };
}

test('real XLSX input preserves repeated damage headers; shared calculations match Toyota acceptance totals', async () => {
  const state = await fixture(), before = structuredClone(state);
  assert.ok(Object.hasOwn(state.inputs.b[0], 'Damage (2)'));
  const result = await evaluateAsync(blocks, state);
  assert.deepEqual(result.outputOf.seq.map(r => r.VIN), [' TESTVIN-A ', 'TESTVIN-C', 'TESTVIN-B']);
  assert.deepEqual(result.outputOf.seq.map(r => r.LF), [10, 13, 10]);
  assert.deepEqual(result.outputOf.seq.map(r => r.Deck), ['lower', 'lower', 'upper']);
  assert.deepEqual(result.outputOf['wagon-totals'], [{ Wagon: '429001', Weight: 2500, Value: 30000, Vehicles: 2 }, { Wagon: '437002', Weight: 1200, Value: 15000, Vehicles: 1 }]);
  assert.deepEqual(result.outputOf['mrn-totals'], [{ MRN: 'MRN-1', Weight: 2500, Vehicles: 2 }, { MRN: 'MRN-2', Weight: 1200, Vehicles: 1 }]);
  assert.equal(result.vars['total.Weight'], 3700); assert.equal(result.vars['total.Value'], 45000);
  assert.equal(result.vars['total.Vehicles'], 3); assert.equal(result.vars['total.Wagons'], 2);
  assert.equal(result.outputOf.damages.length, 1); assert.equal(result.outputOf.damages[0]['Damage (2)'], 'Dent');
  assert.deepEqual(state, before);
});

test('alternate completed WAG source skips absent/inactive merge input and uses one consistent dataset', async () => {
  const state = await fixture(); const initial = await evaluateAsync(blocks, state);
  const alternate = { ...emptyRuntimeState(), vars: { mode: 'wag', T1: true }, inputs: { wag: initial.outputOf.active } };
  const result = await evaluateAsync(blocks, alternate);
  assert.equal(result.vars['total.Weight'], 3700);
  assert.deepEqual(result.outputOf.joined, []);
  assert.deepEqual(result.outputOf.seq.map(r => r.LF), [10, 13, 10]);
  await assert.rejects(evaluateAsync(blocks, { ...alternate, inputs: {} }), /selected input/);
});

test('email row expansion follows its explicit filtered/grouped source after unrelated preview tables', async () => {
  const reports: Block[] = [
    ...blocks,
    { id: 'damage-mail', kind: 'text-report', label: 'Damage', template: '{{rows}}', rowTemplate: '{{VIN}}:{{Damage (2)}}', separator: '\n', fileName: 'damage', subject: 'Damage', dataSource: source('damages') },
    { id: 'mrn-mail', kind: 'text-report', label: 'MRN', template: '{{rows}}', rowTemplate: '{{MRN}}:{{Vehicles}}:{{Weight}}', separator: '\n', fileName: 'mrn', subject: 'MRN', dataSource: source('mrn-totals') },
  ];
  const result = await evaluateAsync(reports, await fixture());
  assert.equal(reportText('{{rows}}', '{{VIN}}:{{Damage (2)}}', '\n', result.inputTo['damage-mail'], result.vars), 'TESTVIN-B:Dent');
  assert.equal(reportText('{{rows}}', '{{MRN}}:{{Vehicles}}:{{Weight}}', '\n', result.inputTo['mrn-mail'], result.vars), 'MRN-1:2:2500\nMRN-2:1:1200');
});

test('separate styled XLSX reports use correct source datasets and T1 controls columns without changing weights', async () => {
  const result = await evaluateAsync(blocks, await fixture());
  const sheet: WorkbookSheet = { name: 'eTL', title: 'Train loading', source: source('wagon-totals'), theme: 'cyan', columns: [{ key: 'Wagon', label: 'Vagon', width: 25 }, { key: 'Weight', label: 'Teža', numberFormat: '#,##0.00' }, { key: 'Value', label: 'Vrednost', numberFormat: '#,##0.00', when: variable('T1') }], totals: ['Weight'] };
  for (const T1 of [false, true]) {
    const blob = await workbookBlob([sheet, { name: 'Damage', source: source('damages'), columns: [{ key: 'VIN', label: 'VIN' }, { key: 'Damage (2)', label: 'Poškodba' }] }], result.outputOf, { ...result.vars, T1 });
    const bytes = await blob.arrayBuffer(); const wb = xlsx.read(bytes, { type: 'array', cellStyles: true });
    assert.deepEqual(wb.SheetNames, ['eTL', 'Damage']);
    const rows = xlsx.utils.sheet_to_json<Row>(wb.Sheets.eTL, { range: 1 });
    assert.equal(rows[0]['Teža'], 2500); assert.equal(rows[1]['Teža'], 1200); assert.equal(rows[2]['Teža'], 3700);
    assert.equal(Object.hasOwn(rows[0], 'Vrednost'), T1);
    assert.equal(wb.Sheets.eTL.B3.z, '#,##0.00');
    assert.equal(wb.Sheets.Damage.B2.v, 'Dent');
    assert.equal(wb.Sheets.eTL['!merges']?.length, 1);
    const zip = await JSZip.loadAsync(bytes); const styles = await zip.file('xl/styles.xml')!.async('string');
    assert.match(styles, /FF0E7490/); assert.match(styles, /style="thin"/); assert.match(styles, /<b\/>/);
    const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string'); assert.match(xml, /s="\d+"/);
  }
  const text = reportText('Loaded {{vars.total.Vehicles}} vehicles, {{vars.total.Weight}} kg.\n{{rows}}', '{{VIN}} / {{Wagon}}', '\n', result.outputOf.seq, result.vars);
  assert.match(text, /Loaded 3 vehicles, 3700 kg/); assert.equal(text.split('\n').length, 4);
});

test('numeric and expression errors fail instead of exporting partial/NaN totals; conditions are lazy and bounded', () => {
  assert.equal(numeric('1.234,50'), 1234.5); assert.equal(numeric('1,234.50'), 1234.5);
  for (const value of ['', 'NaN', '12 kg', null, Infinity]) assert.throws(() => numeric(value));
  assert.throws(() => processRows({ op: 'aggregate', groupBy: [], metrics: [{ op: 'sum', into: 'sum', column: 'Weight' }] }, [{ Weight: 'bad' }], {}), /Invalid or missing/);
  assert.equal(expression(op('if', val(false), op('divide', val(1), val(0)), val(3))), 3);
  assert.throws(() => expression(op('divide', val(1), val(0))), /zero/);
  assert.equal(validExpression({ op: 'eval', args: [] }), false);
  assert.equal(validOperation({ op: 'derive', fields: [{ into: '__proto__', expr: val(1) }] }), false);
  let deep: Expression = val(1); for (let i = 0; i < 20; i++) deep = op('not', deep);
  assert.equal(validExpression(deep), false);
  assert.equal(validWorkbookSheets([{ name: 'Invalid/Sheet', source: source('a'), columns: [] }]), false);
});

test('AI review validates all branch/workbook references, conditional fields and snapshot definitions without silent repairs', () => {
  const ops: PatchOperation[] = blocks.map((b, index) => ({ op: 'insert', index, block: b as unknown as Row }));
  // Factories require explicit defaults for inserted table shapes.
  (ops.at(-1) as Extract<PatchOperation, {op:'insert'}>).block.emptyText = 'Upload files';
  const config = applyPatch(emptyMiniProgram('Data app'), parseProposal(JSON.stringify({ version: 1, operations: ops })).operations);
  validateRestoredDefinition(config);
  assert.throws(() => applyPatch(config, [{ op: 'remove', targetId: 'wag' }]), /earlier/);
  assert.throws(() => applyPatch(config, [{ op: 'update', targetId: 'active', changes: { operation: { op: 'select', choices: [], fallback: source('table') } } }]), /earlier/);
  assert.throws(() => applyPatch(config, [{ op: 'update', targetId: 'lf', changes: { operation: { op: 'derive', fields: [{ into: 'x', expr: { op: 'code', args: [] } }] } } }]), /operation/);
  assert.notEqual(executionSignature(config.blocks), executionSignature(config.blocks.map(b => b.id === 'joined' ? { ...b, when: val(false) } : b)));
  const request = buildPatchRequest(config, 'change', 'Add separate Excel reports and email text', null);
  assert.match(request.system, /group\/count\/sum|Group\/count\/sum/); assert.match(request.system, /workbook block/);
});
