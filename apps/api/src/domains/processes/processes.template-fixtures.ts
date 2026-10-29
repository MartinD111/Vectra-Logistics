// Synthetic originals only. Never copy rows from user business documents into tests.
import JSZip from 'jszip';
import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import type {TemplateMap} from './processes.template-contract';
import {createHash} from 'crypto';
export async function xlsxFixture():Promise<Buffer> {
  const zip=new JSZip();
  zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  zip.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Evidence" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">Evidence!$A$1:$E$5</definedName></definedNames></workbook>');
  zip.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('xl/styles.xml','<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf numFmtId="2" applyNumberFormat="1"/></cellXfs></styleSheet>');
  zip.file('xl/worksheets/sheet1.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:E5"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><cols><col min="1" max="5" width="20" customWidth="1"/></cols><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Title</t></is></c></row><row r="2"><c r="A2"/><c r="B2" s="1"/><c r="C2"/><c r="D2"/><c r="E2"><f>SUM(B3:B5)</f><v>999</v></c></row><row r="3"><c r="A3"/><c r="B3" s="1"/></row><row r="4"><c r="A4"/><c r="B4" s="1"/></row><row r="5"><c r="A5"/><c r="B5" s="1"/></row></sheetData><mergeCells count="1"><mergeCell ref="A1:C1"/></mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape"/></worksheet>');
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
export async function docxFixture():Promise<Buffer> {
  const zip=new JSZip();zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Client: {{Na</w:t></w:r><w:r><w:t>me}} / {{Name}}</w:t></w:r></w:p><w:tbl><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:p><w:r><w:t>{{Code}}</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>{{Weight}}</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>');
  zip.file('word/styles.xml','<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>');return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
export async function pdfFixture():Promise<Buffer> {
  const doc=await PDFDocument.create(),page=doc.addPage([595,842]),font=await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Synthetic transport form',{x:45,y:780,size:20,font});page.drawRectangle({x:40,y:600,width:515,height:150,borderWidth:1,borderColor:rgb(0.2,0.2,0.2)});
  const field=doc.getForm().createTextField('Client');field.addToPage(page,{x:55,y:690,width:400,height:30});
  const check=doc.getForm().createCheckBox('Confirmed');check.addToPage(page,{x:55,y:640,width:20,height:20});
  return Buffer.from(await doc.save({useObjectStreams:false}));
}
export function baseMap(bytes:Buffer,format:TemplateMap['format']='xlsx'):TemplateMap {return {schemaVersion:1,name:'Synthetic approved map',assetId:'00000000-0000-4000-8000-000000000001',assetHash:createHash('sha256').update(bytes).digest('hex'),format,fields:[],regions:[]};}
