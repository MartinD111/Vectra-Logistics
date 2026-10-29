import path from 'path';
import type {Document as XmlDocument,Element as XmlElement} from '@xmldom/xmldom';
import {AppError} from '../../core/errors/AppError';
import {elements,officeXml,serializeOfficeXml,type OfficePackage} from './processes.template-office';
import {fieldTemplateValue,formatTemplateValue,templateValue} from './processes.template-values';
import type {TemplateMap,TemplateInspection,TemplateDatasets,TemplateUnits} from './processes.template-contract';

const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',REL='http://schemas.openxmlformats.org/package/2006/relationships',DOCREL='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
interface Sheet {id:string;name:string;part:string;xml:XmlDocument;cells:Map<string,XmlElement>;dimension:string}
export function cellPosition(address:string):{column:number;row:number} {
  const match=address.match(/^([A-Z]{1,3})([1-9]\d{0,6})$/);
  if(!match) throw new AppError(400,'Neveljaven naslov celice.');
  let column=0;for(const char of match[1]) column=column*26+char.charCodeAt(0)-64;
  const row=Number(match[2]);if(column>16384||row>1048576) throw new AppError(400,'Celica je zunaj meja XLSX.');
  return {column,row};
}
function sheets(pkg:OfficePackage):{workbook:XmlDocument;sheets:Sheet[];names:{name:string;reference:string}[]} {
  const main=pkg.parts.get('xl/workbook.xml'),rels=pkg.parts.get('xl/_rels/workbook.xml.rels');
  if(!main||!rels) throw new AppError(400,'Manjka struktura delovnega zvezka.');
  const workbook=officeXml(main);
  if(workbook.documentElement?.namespaceURI!==NS) throw new AppError(400,'Ta različica XLSX namespace potrebuje drug adapter.');
  const links=new Map(elements(officeXml(rels),REL,'Relationship').map(link=>[link.getAttribute('Id'),link.getAttribute('Target')!]));
  const definitions=elements(workbook,NS,'sheet');
  if(!definitions.length||definitions.length>20) throw new AppError(400,'Predloga potrebuje od 1 do 20 listov.');
  const result=definitions.map(def=>{
    const id=def.getAttributeNS(DOCREL,'id')!,target=links.get(id);
    if(!target) throw new AppError(400,'Manjka povezava do lista.');
    const part=path.posix.normalize(target.startsWith('/')?target.slice(1):`xl/${target}`);
    if(!/^xl\/worksheets\/[^/]+\.xml$/.test(part)||!pkg.parts.has(part)) throw new AppError(400,'Povezava lista ni podprta.');
    const xml=officeXml(pkg.parts.get(part)!);
    if(xml.documentElement?.namespaceURI!==NS) throw new AppError(400,'Namespace lista ni podprt.');
    const cells=new Map<string,XmlElement>();
    for(const cell of elements(xml,NS,'c')) {
      const address=cell.getAttribute('r');if(!address||cells.has(address)) throw new AppError(400,'Podvojene ali neimenovane celice niso podprte.');cellPosition(address);cells.set(address,cell);
      for(const formula of elements(cell,NS,'f')) if(/\[|(?:HYPERLINK|WEBSERVICE|RTD|CALL|REGISTER|EXEC|DDE|IMAGE)\s*\(/i.test(formula.textContent??'')) throw new AppError(400,'Predloga vsebuje nepodprto aktivno ali zunanjo formulo.');
    }
    const dimension=elements(xml,NS,'dimension')[0]?.getAttribute('ref')??'A1';
    for(const address of dimension.split(':')) cellPosition(address);
    return {id,name:def.getAttribute('name')??id,part,xml,cells,dimension};
  });
  const names=elements(workbook,NS,'definedName').map(name=>({name:(name.getAttribute('name')??'').slice(0,100),reference:(name.textContent??'').slice(0,1000)}));
  if(names.some(name=>/\[|(?:WEBSERVICE|RTD|CALL|EXEC|DDE|HYPERLINK)\s*\(/i.test(name.reference))) throw new AppError(400,'Imenovana območja vsebujejo zunanje ali aktivne reference.');
  return {workbook,sheets:result,names};
}
function mergeBounds(sheet:Sheet) {
  return elements(sheet.xml,NS,'mergeCell').map(cell=>{const ref=cell.getAttribute('ref')??'';const [first,last=first]=ref.split(':');return {ref,first,a:cellPosition(first),b:cellPosition(last)};});
}
export function inspectXlsx(pkg:OfficePackage):TemplateInspection {
  const document=sheets(pkg),strings=pkg.parts.get('xl/sharedStrings.xml');
  const shared=strings?elements(officeXml(strings),NS,'si').map(item=>elements(item,NS,'t').map(text=>text.textContent??'').join('')):[];
  const fields:TemplateInspection['fields']=[];
  for(const sheet of document.sheets) {
    const merged=mergeBounds(sheet);
    for(const [address,cell] of sheet.cells) {
      if(fields.length>=4000) break;
      const p=cellPosition(address),inside=merged.some(merge=>p.row>=merge.a.row&&p.row<=merge.b.row&&p.column>=merge.a.column&&p.column<=merge.b.column&&address!==merge.first);
      const raw=elements(cell,NS,'v')[0]?.textContent??elements(cell,NS,'t').map(text=>text.textContent??'').join('');
      const sample=cell.getAttribute('t')==='s'?shared[Number(raw)]??'':raw;
      fields.push({id:`xlsx:${sheet.id}:${address}`,label:`${sheet.name}!${address}`,type:cell.getAttribute('t')==='b'?'boolean':cell.getAttribute('t')==='n'?'number':'text',readonly:inside||elements(cell,NS,'f').length>0,sample:sample.slice(0,100)});
    }
  }
  return {format:'xlsx',fields,regions:[],pages:[],sheets:document.sheets.map(sheet=>({id:sheet.id,name:sheet.name,dimension:sheet.dimension,merges:mergeBounds(sheet).map(merge=>merge.ref),names:document.names,printSettings:['pageMargins','pageSetup','printOptions'].flatMap(name=>elements(sheet.xml,NS,name).map(node=>node.toString().slice(0,1000)))}))};
}
type Formatted=ReturnType<typeof formatTemplateValue>;
function writableCell(sheet:Sheet,address:string):XmlElement {
  const cell=sheet.cells.get(address);
  if(!cell) throw new AppError(400,`Celica ${address} ni bila pregledana v izvirni predlogi.`);
  const position=cellPosition(address);
  if(elements(cell,NS,'f').length||mergeBounds(sheet).some(merge=>position.row>=merge.a.row&&position.row<=merge.b.row&&position.column>=merge.a.column&&position.column<=merge.b.column&&address!==merge.first)) throw new AppError(400,'Formule ali notranjosti združene celice ni mogoče prepisati.');
  return cell;
}
function writeCell(cell:XmlElement,formatted:Formatted):void {
  const doc=cell.ownerDocument!;
  for(const child of Array.from(cell.childNodes)) if(child.nodeType===1&&['v','is','f'].includes(child.localName??'')) cell.removeChild(child);
  cell.removeAttribute('t');
  if(formatted.value===null) return;
  if(typeof formatted.value==='number'||typeof formatted.value==='boolean') {
    cell.setAttribute('t',typeof formatted.value==='boolean'?'b':'n');const value=doc.createElementNS(NS,'v');value.textContent=typeof formatted.value==='boolean'?(formatted.value?'1':'0'):formatted.numericText!;cell.appendChild(value);
  } else {
    cell.setAttribute('t','inlineStr');const inline=doc.createElementNS(NS,'is'),text=doc.createElementNS(NS,'t');text.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');text.textContent=formatted.text;inline.appendChild(text);cell.appendChild(inline);
  }
}
export function fillXlsx(pkg:OfficePackage,map:TemplateMap,datasets:TemplateDatasets,units:TemplateUnits):void {
  const document=sheets(pkg),touched=new Set<Sheet>(),written=new Set<string>();
  const put=(sheet:Sheet,address:string,value:Formatted)=>{
    const id=`${sheet.id}:${address}`;if(written.has(id)) throw new AppError(400,'Dve preslikavi prepisujeta isto celico.');written.add(id);writeCell(writableCell(sheet,address),value);touched.add(sheet);
  };
  for(const field of map.fields) {
    if(field.destination.kind!=='field') throw new AppError(400,'XLSX potrebuje pregledane identifikatorje celic.');
    const match=field.destination.id.match(/^xlsx:([^:]+):([A-Z]{1,3}[1-9]\d*)$/),sheet=document.sheets.find(sheet=>sheet.id===match?.[1]);
    if(!match||!sheet) throw new AppError(400,'Polje ne obstaja v izvirnem delovnem zvezku.');
    put(sheet,match[2],fieldTemplateValue(field,datasets,units));
  }
  for(const region of map.regions) {
    if(region.kind!=='xlsx-rows'||!region.range) throw new AppError(400,'Območje ni del podprtega XLSX formata.');
    const range=region.range,sheet=document.sheets.find(sheet=>sheet.id===range.sheetId);
    if(!sheet||region.id!==`xlsx:rows:${range.sheetId}:${range.firstRow}:${range.lastRow}`) throw new AppError(400,'Območje vrstic ni bilo potrjeno na tem listu.');
    const bottom=cellPosition(sheet.dimension.split(':').at(-1)!);
    if(range.lastRow>bottom.row) throw new AppError(400,'Območje presega obstoječo postavitev lista.');
    const rows=datasets[region.dataset];if(!rows) throw new AppError(400,'Podatki ponavljajočega območja niso na voljo.');
    if(rows.length>region.maxRows) throw new AppError(400,'Podatki presegajo potrjeno število vrstic predloge.');
    for(let index=0;index<=range.lastRow-range.firstRow;index++) for(const field of region.fields) {
      if(!/^[A-Z]{1,3}$/.test(field.destination)||cellPosition(`${field.destination}1`).column>80) throw new AppError(400,'Stolpec ponavljajočega območja ni podprt.');
      const row=rows[index],raw=row?templateValue(field.expression,row,index):null;
      const known='column' in field.expression?units[region.dataset]?.[field.expression.column]:undefined;
      put(sheet,`${field.destination}${range.firstRow+index}`,formatTemplateValue(raw,row?field.format:{...field.format,required:false},known));
    }
  }
  for(const sheet of touched) {
    for(const cell of sheet.cells.values()) if(elements(cell,NS,'f').length) for(const cached of elements(cell,NS,'v')) cell.removeChild(cached);
    const bytes=serializeOfficeXml(sheet.xml);pkg.parts.set(sheet.part,bytes);pkg.zip.file(sheet.part,bytes);
  }
  let calc=elements(document.workbook,NS,'calcPr')[0];
  if(!calc) {calc=document.workbook.createElementNS(NS,'calcPr');document.workbook.documentElement!.appendChild(calc);}
  calc.setAttribute('fullCalcOnLoad','1');calc.setAttribute('forceFullCalc','1');
  const main=serializeOfficeXml(document.workbook);pkg.parts.set('xl/workbook.xml',main);pkg.zip.file('xl/workbook.xml',main);
}
