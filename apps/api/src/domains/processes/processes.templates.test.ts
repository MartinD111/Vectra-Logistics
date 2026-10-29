import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'crypto';
import {mkdirSync,writeFileSync} from 'fs';
import path from 'path';
import os from 'os';
import JSZip from 'jszip';
import {PDFDocument,PDFName,PDFDict} from 'pdf-lib';
import {inspectTemplate,fillTemplate} from './processes.template-adapters';
import {readOfficePackage,officeXml,elements} from './processes.template-office';
import {formatTemplateValue} from './processes.template-values';
import {TemplateMapSchema} from './processes.template-contract';
import {xlsxFixture,docxFixture,pdfFixture,baseMap} from './processes.template-fixtures';
const text={type:'text' as const,required:true},number={type:'number' as const,required:true,fromUnit:'kg' as const,toUnit:'t' as const,decimals:3,rounding:'half-up' as const};
const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
test('original XLSX retains styles, merge, print area and formulas; IDs, decimals and formula-like text are literal',async()=>{
  const original=await xlsxFixture(),hash=createHash('sha256').update(original).digest('hex'),inspection=await inspectTemplate(original);assert.equal(inspection.sheets[0].merges[0],'A1:C1');
  const map=baseMap(original);map.fields=[{destination:{kind:'field',id:'xlsx:rId1:A2'},input:{kind:'dataset',dataset:'data',row:0,expression:{column:'code'}},format:text},{destination:{kind:'field',id:'xlsx:rId1:B2'},input:{kind:'dataset',dataset:'data',row:0,expression:{column:'weight'}},format:number},{destination:{kind:'field',id:'xlsx:rId1:C2'},input:{kind:'literal',value:'=SUM(1,2)'},format:text}];
  const output=await fillTemplate(original,map,{data:[{code:'000123',weight:58500}]},{data:{weight:'kg'}}),before=readOfficePackage(original),after=readOfficePackage(output);
  assert.ok(before.parts.get('xl/styles.xml')!.equals(after.parts.get('xl/styles.xml')!));assert.equal(createHash('sha256').update(original).digest('hex'),hash);
  const sheet=officeXml(after.parts.get('xl/worksheets/sheet1.xml')!),cells=elements(sheet,NS,'c'),cell=(id:string)=>cells.find(cell=>cell.getAttribute('r')===id)!;
  assert.equal(cell('A2').getAttribute('t'),'inlineStr');assert.equal(cell('A2').textContent,'000123');assert.equal(cell('B2').textContent,'58.500');assert.equal(cell('B2').getAttribute('s'),'1');assert.equal(cell('C2').textContent,'=SUM(1,2)');assert.equal(elements(cell('C2'),NS,'f').length,0);
  assert.equal(elements(cell('E2'),NS,'f')[0].textContent,'SUM(B3:B5)');assert.equal(elements(cell('E2'),NS,'v').length,0);assert.equal(elements(sheet,NS,'mergeCell')[0].getAttribute('ref'),'A1:C1');assert.equal(elements(sheet,NS,'pageSetup')[0].getAttribute('orientation'),'landscape');assert.match(after.parts.get('xl/workbook.xml')!.toString(),/Evidence!\$A\$1:\$E\$5/);
});
test('XLSX repeated existing rows clear mapped unused cells and reject overflow, formulas and invented cells',async()=>{
  const original=await xlsxFixture(),map=baseMap(original);map.regions=[{kind:'xlsx-rows',id:'xlsx:rows:rId1:3:5',dataset:'data',range:{sheetId:'rId1',firstRow:3,lastRow:5},maxRows:3,overflow:'error',unused:'clear-mapped',fields:[{destination:'A',expression:{column:'code'},format:text},{destination:'B',expression:{column:'weight'},format:number}]}];
  const output=readOfficePackage(await fillTemplate(original,map,{data:[{code:'0007',weight:58500},{code:'0008',weight:29000}]}));assert.match(output.parts.get('xl/worksheets/sheet1.xml')!.toString(),/58\.500/);
  await assert.rejects(fillTemplate(original,map,{data:Array.from({length:4},()=>({code:'a',weight:1}))}),/število vrstic/);
  for(const id of ['xlsx:rId1:E2','xlsx:rId1:Z9']) {const wrong=baseMap(original);wrong.fields=[{destination:{kind:'field',id},input:{kind:'literal',value:'x'},format:text}];await assert.rejects(fillTemplate(original,wrong,{}));}
});
test('number contracts preserve 58.5, convert exact units with explicit rounding, reject missing/type/unit mismatch',()=>{
  assert.equal(formatTemplateValue('58,5',{type:'number',required:true}).text,'58.5');assert.equal(formatTemplateValue(58500,number,'kg').text,'58.500');
  assert.equal(formatTemplateValue(2.345,{type:'number',required:true,decimals:2,rounding:'half-even'}).text,'2.34');assert.equal(formatTemplateValue(2.345,{type:'number',required:true,decimals:2,rounding:'half-up'}).text,'2.35');
  assert.throws(()=>formatTemplateValue(1,number,'t'));assert.throws(()=>formatTemplateValue(null,text));assert.throws(()=>formatTemplateValue('bad',number));assert.throws(()=>formatTemplateValue('true',{type:'boolean',required:true}));assert.equal(TemplateMapSchema.safeParse({...baseMap(Buffer.from('x')),fields:[{destination:{kind:'field',id:'x'},input:{kind:'literal',value:1},format:{...number,rounding:undefined}}]}).success,false);
});
test('DOCX replaces split text runs and repeats styled original rows with Unicode and escaped literals',async()=>{
  const original=await docxFixture(),inspection=await inspectTemplate(original),map=baseMap(original,'docx');assert.equal(inspection.regions.length,1);
  map.fields=[{destination:{kind:'field',id:'docx:word/document.xml:p0:Name'},input:{kind:'literal',value:'Žagar & Černe'},format:text}];map.regions=[{kind:'docx-row',id:'docx:word/document.xml:r0',dataset:'data',maxRows:2,overflow:'error',unused:'clear-mapped',fields:[{destination:'text:Code',expression:{column:'code'},format:text},{destination:'text:Weight',expression:{column:'weight'},format:{type:'number',required:true}}]}];
  const out=readOfficePackage(await fillTemplate(original,map,{data:[{code:'000123',weight:58.5},{code:'=1+2',weight:29}]}));const doc=officeXml(out.parts.get('word/document.xml')!),ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  assert.equal(elements(doc,ns,'tr').length,2);assert.equal(elements(doc,ns,'b').length,1);assert.equal(elements(doc,ns,'cantSplit').length,2);assert.match(doc.documentElement?.textContent??'',/Client: Žagar & Černe \/ Žagar & Černe/);assert.match(doc.documentElement?.textContent??'',/00012358\.5=1\+229/);assert.ok(out.parts.get('word/styles.xml')!.equals(readOfficePackage(original).parts.get('word/styles.xml')!));
  await assert.rejects(fillTemplate(original,map,{data:Array.from({length:3},()=>({code:'a',weight:1}))}));
});
test('PDF keeps canonical interactive fields, visible Unicode appearances and background; bounded coordinates',async()=>{
  const original=await pdfFixture(),map=baseMap(original,'pdf'),inspection=await inspectTemplate(original);assert.equal(inspection.fields.length,2);
  map.fields=[{destination:{kind:'field',id:'pdf:Client'},input:{kind:'literal',value:'Žagar, Černe in Šime'},format:{...text,fontSize:12}},{destination:{kind:'field',id:'pdf:Confirmed'},input:{kind:'literal',value:true},format:{type:'boolean',required:true}},{destination:{kind:'pdf-position',page:0,x:55,y:610,width:400,fontSize:12},input:{kind:'literal',value:'000123 · 58.5 t'},format:text}];
  const output=await fillTemplate(original,map,{}),doc=await PDFDocument.load(output),form=doc.getForm();assert.equal(form.getTextField('Client').getText(),'Žagar, Černe in Šime');assert.equal(form.getCheckBox('Confirmed').isChecked(),true);assert.equal(doc.getPageCount(),1);
  for(const field of form.getFields())for(const widget of field.acroField.getWidgets())assert.ok(widget.dict.lookup(PDFName.of('AP'),PDFDict).get(PDFName.of('N')));
  const folder=path.join(os.tmpdir(),'vectra-template-qa');mkdirSync(folder,{recursive:true});writeFileSync(path.join(folder,'original.pdf'),original);writeFileSync(path.join(folder,'filled.pdf'),output);
  const wrong=structuredClone(map);wrong.fields[0].input={kind:'literal',value:'x'.repeat(200)};await assert.rejects(fillTemplate(original,wrong,{}),/odrezano/);
  const missing=structuredClone(map);missing.fields[0].destination={kind:'field',id:'pdf:Missing'};await assert.rejects(fillTemplate(original,missing,{}));
});
test('malicious Office packages/XML/external links and PDF orphan Widgets fail explicitly',async()=>{
  const zip=await JSZip.loadAsync(await xlsxFixture());zip.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship TargetMode="External" Target="https://example.invalid"/></Relationships>');await assert.rejects(inspectTemplate(await zip.generateAsync({type:'nodebuffer'})),/zunanje/);
  assert.throws(()=>officeXml(Buffer.from('<!DOCTYPE x [<!ENTITY z "boom">]><x>&z;</x>')));await assert.rejects(inspectTemplate(Buffer.from('PKbad')));
  const pdf=await PDFDocument.load(await pdfFixture()),page=pdf.getPage(0),orphan=pdf.context.obj({Type:'Annot',Subtype:'Widget',Rect:[10,10,40,40]});page.node.addAnnot(pdf.context.register(orphan));await assert.rejects(inspectTemplate(Buffer.from(await pdf.save({useObjectStreams:false}))),/nepovezan/);
});
