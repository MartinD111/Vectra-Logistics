import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile, parseSpreadsheet, extractZip, parseFilesToDataset, parsePaste, detectHeaderRow, matrixToRows, inferColumnType, inferColumns, mergeDatasets } from './parse';

test('importing parser and running synchronous helpers does not load spreadsheet/ZIP libraries', () => {
  assert.equal(require.cache[require.resolve('xlsx')], undefined);
  assert.equal(require.cache[require.resolve('jszip')], undefined);
  const pasted = parsePaste('Name\tAmount\r\nAlice\t12\r\nBob\t34');
  assert.deepEqual(pasted, { headers: ['Name', 'Amount'], rows: [{ Name: 'Alice', Amount: '12' }, { Name: 'Bob', Amount: '34' }] });
  assert.deepEqual(parsePaste('a,b\nc', { hasHeader: false }), { headers: ['Column 1', 'Column 2'], rows: [{ 'Column 1': 'a', 'Column 2': 'b' }, { 'Column 1': 'c', 'Column 2': '' }] });
  assert.equal(detectHeaderRow([['Report'], ['Name', 'Amount'], ['Alice', 12]]), 1);
  assert.deepEqual(matrixToRows([['Title'], ['Name', null], ['Alice', 12]], 1), { headers: ['Name', 'Column 2'], rows: [{ Name: 'Alice', 'Column 2': 12 }] });
  assert.equal(inferColumnType(['', null]), 'empty');
  assert.equal(inferColumnType(['a@example.com', 'b@example.com']), 'email');
  assert.deepEqual(inferColumns(['Amount'], [{ Amount: 12 }]), [{ key: 'Amount', label: 'Amount', type: 'number', included: true }]);
  assert.deepEqual(mergeDatasets([{ headers: ['A'], rows: [{ A: 1 }] }, { headers: ['B'], rows: [{ B: 2 }] }]), { headers: ['A', 'B'], rows: [{ A: 1, B: '' }, { A: '', B: 2 }] });
  assert.equal(require.cache[require.resolve('xlsx')], undefined);
  assert.equal(require.cache[require.resolve('jszip')], undefined);
});

test('lazy spreadsheet import reads real CSV and real two-sheet XLSX with existing APIs', async () => {
  const csv = new File(['Name,Amount\nAlice,12\nBob,34'], 'sample.csv', { type: 'text/csv' });
  const parsed = await parseFile(csv);
  assert.equal(parsed.sheets.length, 1);
  assert.deepEqual(parsed.readSheet(parsed.sheets[0]), { headers: ['Name', 'Amount'], rows: [{ Name: 'Alice', Amount: 12 }, { Name: 'Bob', Amount: 34 }] });
  assert.deepEqual(parsed.readSheet('missing'), { headers: [], rows: [] });
  const xlsx = await import('xlsx');
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([['Title'], ['Name', 'Amount'], ['Alice', 12]]), 'First');
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([['ID'], [7]]), 'Second');
  const workbook = new File([xlsx.write(book, { type: 'array', bookType: 'xlsx' })], 'sample.xlsx');
  const loaded = await parseFile(workbook);
  assert.deepEqual(loaded.sheets, ['First', 'Second']);
  assert.deepEqual(loaded.readSheet('Second'), { headers: ['ID'], rows: [{ ID: 7 }] });
  assert.deepEqual(await parseSpreadsheet(workbook), { headers: ['Name', 'Amount'], rows: [{ Name: 'Alice', Amount: 12 }] });
});

test('lazy ZIP import extracts nested spreadsheets and merges real CSV entries without unrelated files', async () => {
  const { default: JSZip } = await import('jszip');
  const archive = new JSZip();
  archive.file('nested/one.CSV', 'Name,Amount\nAlice,12');
  archive.file('two.csv', 'Name,Country\nBob,SI');
  archive.file('__MACOSX/ignored.csv', 'Name\nIgnored');
  archive.file('notes.txt', 'Not tabular');
  const zip = new File([await archive.generateAsync({ type: 'arraybuffer' })], 'sample.zip');
  const files = await extractZip(zip);
  assert.deepEqual(files.map(file => file.name), ['one.CSV', 'two.csv']);
  assert.deepEqual(await parseFilesToDataset([zip]), { headers: ['Name', 'Amount', 'Country'], rows: [{ Name: 'Alice', Amount: 12, Country: '' }, { Name: 'Bob', Amount: '', Country: 'SI' }] });
});
