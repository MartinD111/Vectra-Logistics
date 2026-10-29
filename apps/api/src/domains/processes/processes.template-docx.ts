import type {Document as XmlDocument,Element as XmlElement,Node as XmlNode} from '@xmldom/xmldom';
import {AppError} from '../../core/errors/AppError';
import {elements,officeXml,serializeOfficeXml,type OfficePackage} from './processes.template-office';
import {fieldTemplateValue,formatTemplateValue,templateValue} from './processes.template-values';
import type {TemplateMap,TemplateInspection,TemplateDatasets,TemplateUnits} from './processes.template-contract';

const NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const tokens=(text:string)=>Array.from(text.matchAll(/\{\{([A-Za-z_][A-Za-z0-9_]{0,79})\}\}/g));
function parts(pkg:OfficePackage):{part:string;xml:XmlDocument}[] {
  if(!pkg.parts.has('word/document.xml')) throw new AppError(400,'Manjka telo DOCX predloge.');
  return [...pkg.parts].filter(([name])=>/^word\/(?:document|header\d+|footer\d+)\.xml$/.test(name)).map(([part,bytes])=>{
    const xml=officeXml(bytes);
    if(xml.documentElement?.namespaceURI!==NS) throw new AppError(400,'DOCX namespace ni podprt.');
    if(['altChunk','dataBinding','object','fldChar','instrText','ins','del'].some(name=>elements(xml,NS,name).length)) throw new AppError(400,'DOCX vsebuje vezana polja, aktivno vsebino ali nepotrjene spremembe.');
    return {part,xml};
  });
}
function paragraphText(node:XmlElement):string {return elements(node,NS,'t').map(text=>text.textContent??'').join('');}
function inside(node:XmlNode,parent:XmlNode):boolean {for(let current:XmlNode|null=node;current;current=current.parentNode) if(current===parent) return true;return false;}
function controls(node:XmlDocument|XmlElement):{node:XmlElement;tag:string}[] {
  return elements(node,NS,'sdt').map(control=>({node:control,tag:elements(control,NS,'tag')[0]?.getAttributeNS(NS,'val')??''})).filter(control=>/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(control.tag));
}
export function inspectDocx(pkg:OfficePackage):TemplateInspection {
  const fields:TemplateInspection['fields']=[],regions:TemplateInspection['regions']=[];
  for(const {part,xml} of parts(pkg)) {
    elements(xml,NS,'p').forEach((p,index)=>{for(const name of new Set(tokens(paragraphText(p)).map(token=>token[1]))) fields.push({id:`docx:${part}:p${index}:${name}`,label:`${part} · ${name}`,type:'text',readonly:false});});
    controls(xml).forEach((control,index)=>fields.push({id:`docx:${part}:c${index}:${control.tag}`,label:`${part} · ${control.tag}`,type:'text',readonly:elements(control.node,NS,'sdt').length>0}));
    elements(xml,NS,'tr').forEach((row,index)=>{
      const names=[...new Set(elements(row,NS,'p').flatMap(p=>tokens(paragraphText(p)).map(token=>`text:${token[1]}`)))];
      for(const control of controls(row)) names.push(`control:${control.tag}`);
      if(names.length&&!['drawing','pict','bookmarkStart','bookmarkEnd','tbl','sdt'].some(name=>elements(row,NS,name).length)) regions.push({id:`docx:${part}:r${index}`,kind:'docx-row',fields:names});
    });
  }
  if(fields.length>4000) throw new AppError(400,'DOCX ima preveč polj.');
  return {format:'docx',fields,regions,sheets:[],pages:[]};
}
function replaceToken(paragraph:XmlElement,name:string,value:string):void {
  // Apply backwards over text runs so surrounding run properties remain attached to their original text.
  const nodes=elements(paragraph,NS,'t'),full=nodes.map(node=>node.textContent??'').join('');
  const matches=tokens(full).filter(token=>token[1]===name).reverse();
  for(const match of matches) {
    let start=0;const spans=nodes.map(node=>{const text=node.textContent??'',span={node,start,end:start+text.length,text};start+=text.length;return span;});
    const first=spans.find(span=>span.end>match.index!),last=spans.find(span=>span.end>=match.index!+match[0].length);
    if(!first||!last) throw new AppError(400,'Razdeljenega označevalca ni mogoče izpolniti.');
    for(const span of spans) if(span.end>match.index!&&span.start<match.index!+match[0].length) {
      span.node.textContent=(span===first?span.text.slice(0,match.index!-span.start)+value:'')+(span===last?span.text.slice(match.index!+match[0].length-span.start):'');
      span.node.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
    }
  }
}
function setControl(control:XmlElement,value:string):void {
  const content=elements(control,NS,'sdtContent')[0],texts=content?elements(content,NS,'t'):[];
  if(!content||!texts.length||elements(control,NS,'sdt').length) throw new AppError(400,'Struktura kontrolnika DOCX ni podprta.');
  texts.forEach((node,index)=>{node.textContent=index===0?value:'';node.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');});
}
export function fillDocx(pkg:OfficePackage,map:TemplateMap,datasets:TemplateDatasets,units:TemplateUnits):void {
  const inspected=inspectDocx(pkg),documents=parts(pkg),written=new Set<string>();
  for(const {part,xml} of documents) {
    const paragraphs=elements(xml,NS,'p'),contentControls=controls(xml),rows=elements(xml,NS,'tr');
    const repeats=map.regions.filter(region=>region.id.startsWith(`docx:${part}:`));
    for(const field of map.fields) {
      const destination=field.destination;
      if(destination.kind!=='field'||!inspected.fields.some(item=>item.id===destination.id&&!item.readonly)) throw new AppError(400,'Polje DOCX ni bilo pregledano ali ni zapisljivo.');
      if(!destination.id.startsWith(`docx:${part}:`)) continue;
      const match=destination.id.match(/:([pc])(\d+):([^:]+)$/)!;
      const node=match[1]==='p'?paragraphs[Number(match[2])]:contentControls[Number(match[2])]?.node;
      if(!node||repeats.some(region=>inside(node,rows[Number(region.id.match(/:r(\d+)$/)?.[1])]))||written.has(destination.id)) throw new AppError(400,'Polje se prekriva s ponavljajočo vrstico.');
      written.add(destination.id);const value=fieldTemplateValue(field,datasets,units).text;
      if(/[\r\n\t]/.test(value)) throw new AppError(400,'DOCX polje zahteva enovrstično besedilo.');
      if(match[1]==='p') replaceToken(node,match[3],value);else setControl(node,value);
    }
    for(const region of repeats) {
      const info=inspected.regions.find(item=>item.id===region.id),original=rows[Number(region.id.match(/:r(\d+)$/)?.[1])],data=datasets[region.dataset];
      if(region.kind!=='docx-row'||!info||!original||!data||region.fields.some(field=>!info.fields.includes(field.destination))) throw new AppError(400,'Ponavljajoča vrstica DOCX ni podprta.');
      if(data.length>region.maxRows) throw new AppError(400,'DOCX presega potrjeno število vrstic.');
      for(let index=0;index<data.length;index++) {
        const clone=original.cloneNode(true) as XmlElement;
        for(const field of region.fields) {
          const known='column' in field.expression?units[region.dataset]?.[field.expression.column]:undefined;
          const value=formatTemplateValue(templateValue(field.expression,data[index],index),field.format,known).text;
          if(/[\r\n\t]/.test(value)) throw new AppError(400,'DOCX polje zahteva enovrstično besedilo.');
          const [kind,name]=field.destination.split(':');
          if(kind==='text') for(const p of elements(clone,NS,'p')) replaceToken(p,name,value);
          else for(const control of controls(clone).filter(control=>control.tag===name)) setControl(control.node,value);
        }
        // Unmapped placeholders are an incomplete document, not invisible blank defaults.
        if(elements(clone,NS,'p').some(p=>tokens(paragraphText(p)).length)) throw new AppError(400,'V ponavljajoči vrstici ostajajo nepreslikana polja.');
        original.parentNode!.insertBefore(clone,original);
      }
      original.parentNode!.removeChild(original);
    }
    const bytes=serializeOfficeXml(xml);pkg.parts.set(part,bytes);pkg.zip.file(part,bytes);
  }
  if(map.regions.some(region=>!inspected.regions.some(item=>item.id===region.id))) throw new AppError(400,'Neznano območje DOCX.');
}
