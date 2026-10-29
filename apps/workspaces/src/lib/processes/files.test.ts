import test from 'node:test';
import assert from 'node:assert/strict';
import { readDataset, readEvidence, validateRows, csvOutput } from './files';

test('headered semicolon TXT/CSV preserves leading-zero codes and quoted cells', async () => {
  const result=await readDataset(new File(['TIP;VAGON;Note\r\n001;001234567890;"a;b"'],'source.txt'));
  assert.deepEqual(result.rows,[{TIP:'001',VAGON:'001234567890',Note:'a;b'}]);
});
test('Excel evidence includes named sheets; independent sheet selection preserves stored types', async () => {
  const xlsx=await import('xlsx'), workbook=xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook,xlsx.utils.aoa_to_sheet([['TIP','VAGON','NETO'],['001','001234567890',15125]]),'eTL');
  xlsx.utils.book_append_sheet(workbook,xlsx.utils.aoa_to_sheet([['Type','Weight'],['A',29900]]),'Catalog');
  const file=new File([xlsx.write(workbook,{type:'array',bookType:'xlsx'})],'reference.xlsx');
  const evidence=await readEvidence(file); assert.match(evidence.text,/eTL/); assert.match(evidence.text,/Catalog/);
  const first=await readDataset(file,'eTL');assert.equal(first.rows[0].TIP,'001');assert.equal(first.rows[0].NETO,15125);
  const second=await readDataset(file,'Catalog');assert.deepEqual(second.rows,[{Type:'A',Weight:29900}]);
});
test('unsupported, oversized, invalid encoded or non-tabular inputs fail explicitly', async () => {
  await assert.rejects(readEvidence(new File(['binary'],'mail.msg')),/adapter/);
  await assert.rejects(readEvidence(new File(['x'.repeat(20001)],'sample.txt')),/20.000/);
  await assert.rejects(readEvidence(new File([new Uint8Array([0xff])],'sample.txt')),/kodiranje/);
  await assert.rejects(readDataset(new File(['A;A\n1;2'],'sample.csv')),/enolične/);
  assert.throws(()=>validateRows([JSON.parse('{"__proto__":"x"}')]),/imena/);
  assert.throws(()=>validateRows([{nested:{a:1}}]),/Vrednosti/);
  assert.throws(()=>validateRows(Array(2001).fill({x:1})),/2.000/);
});
test('JSON keeps identifiers as strings; evidence is retained exactly', async () => {
  const text='[{"VAGON":"001234567890","TARA":29900}]', file=new File([text],'input.json');
  assert.equal((await readDataset(file)).rows[0].VAGON,'001234567890');
  assert.equal((await readEvidence(file)).text,text);
});
test('CSV exports honor declared order/labels and neutralize formula strings, preserving numeric negatives', () => {
  const csv=csvOutput([{key:'id',label:'Identifier'},{key:'value',label:'Value'}],[{id:'001',value:'=WEBSERVICE("bad")'},{id:'002',value:-20}]);
  assert.match(csv,/"Identifier";"Value"/);assert.match(csv,/"001";"'=WEBSERVICE/);assert.match(csv,/"002";"-20"/);
});
