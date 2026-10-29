import {readFile} from 'fs/promises';
import path from 'path';
import {createHash} from 'crypto';
import fontkit from '@pdf-lib/fontkit';
import {PDFDocument,PDFTextField,PDFCheckBox,PDFDict,PDFArray,PDFName,PDFSignature,PDFStream,type PDFFont} from 'pdf-lib';
import {AppError} from '../../core/errors/AppError';
import {fieldTemplateValue} from './processes.template-values';
import type {TemplateMap,TemplateInspection,TemplateDatasets,TemplateUnits} from './processes.template-contract';

async function load(bytes:Buffer):Promise<PDFDocument> {
  if(bytes.length>10*1024*1024||!/^(?:%PDF-1\.[0-7]|%PDF-2\.0)/.test(bytes.subarray(0,10).toString())||/\/(?:ObjStm|ByteRange)\b/.test(bytes.toString('latin1'))) throw new AppError(400,'PDF z objektnimi tokovi ali podpisom potrebuje drug adapter.');
  let doc:PDFDocument;
  try {doc=await PDFDocument.load(bytes,{throwOnInvalidObject:true,updateMetadata:false});}catch {throw new AppError(400,'PDF je šifriran ali poškodovan.');}
  if(doc.getPageCount()<1||doc.getPageCount()>50) throw new AppError(400,'PDF mora imeti od 1 do 50 strani.');
  const prohibited=new Set(['JS','JavaScript','OpenAction','AA','Launch','EmbeddedFiles','RichMedia','XFA','ByteRange','URI','GoToR','SubmitForm','ImportData']);
  const stack:unknown[]=doc.context.enumerateIndirectObjects().map(([,value])=>value),seen=new Set<unknown>();let count=0;
  while(stack.length) {
    const value=stack.pop();if(!value||seen.has(value)) continue;seen.add(value);
    if(++count>50000) throw new AppError(400,'PDF struktura presega dovoljene meje.');
    const dictionary=value instanceof PDFStream?value.dict:value;
    if(dictionary instanceof PDFDict) for(const [key,child] of dictionary.entries()) {if(prohibited.has(key.decodeText())||(child instanceof PDFName&&prohibited.has(child.decodeText()))) throw new AppError(400,'PDF vsebuje nepodprto aktivno vsebino.');stack.push(child);}
    else if(value instanceof PDFArray) stack.push(...value.asArray());
  }
  const form=doc.getForm(),fields=form.getFields(),names=new Set<string>(),canonical=new Set<PDFDict>();
  if(fields.length>400) throw new AppError(400,'PDF ima preveč polj.');
  for(const field of fields) {
    const name=field.getName();
    if(!name||name.length>240||names.has(name)||field instanceof PDFSignature) throw new AppError(400,'Podvojena, predolga ali podpisna polja PDF niso podprta.');
    names.add(name);const widgets=field.acroField.getWidgets();
    if(!widgets.length) throw new AppError(400,'Polje PDF nima kanoničnega prikaza Widget.');
    for(const widget of widgets) {if(canonical.has(widget.dict)) throw new AppError(400,'Widget pripada več poljem.');canonical.add(widget.dict);}
  }
  const attached=new Set<PDFDict>();
  for(const page of doc.getPages()) for(const annotation of page.node.Annots()?.asArray()??[]) {
    const dict=doc.context.lookup(annotation);
    if(dict instanceof PDFDict&&dict.get(PDFName.of('Subtype'))===PDFName.of('Widget')) {
      if(!canonical.has(dict)||attached.has(dict)) throw new AppError(400,'PDF vsebuje nepovezan ali podvojen Widget.');attached.add(dict);
    }
  }
  if(attached.size!==canonical.size) throw new AppError(400,'Kanonično polje PDF ni pripeto na stran.');
  return doc;
}
function inspection(doc:PDFDocument):TemplateInspection {
  return {format:'pdf',fields:doc.getForm().getFields().map(field=>({id:`pdf:${field.getName()}`,label:field.getName(),type:field instanceof PDFTextField?'text':field instanceof PDFCheckBox?'boolean':'unsupported',readonly:field.isReadOnly()||!(field instanceof PDFTextField||field instanceof PDFCheckBox)})),regions:[],sheets:[],pages:doc.getPages().map(page=>page.getSize())};
}
export async function inspectPdf(bytes:Buffer):Promise<TemplateInspection> {return inspection(await load(bytes));}
async function unicodeFont(doc:PDFDocument):Promise<PDFFont> {
  const bytes=await readFile(path.resolve(__dirname,'../../../assets/fonts/NotoSans-Regular.ttf'));
  if(createHash('sha256').update(bytes).digest('hex')!=='b85c38ecea8a7cfb39c24e395a4007474fa5a4fc864f6ee33309eb4948d232d5') throw new AppError(500,'Pisave za PDF ni mogoče potrditi.');
  doc.registerFontkit(fontkit);return doc.embedFont(bytes,{subset:true});
}
export async function fillPdf(bytes:Buffer,map:TemplateMap,datasets:TemplateDatasets,units:TemplateUnits):Promise<Buffer> {
  const doc=await load(bytes),font=await unicodeFont(doc),characters=new Set(font.getCharacterSet()),form=doc.getForm();
  if(map.regions.length) throw new AppError(400,'PDF podpira posamezna polja ali potrjene koordinate.');
  for(const field of map.fields) {
    const formatted=fieldTemplateValue(field,datasets,units),text=formatted.text;
    if(/[\r\n\t]/.test(text)||[...text].some(character=>!characters.has(character.codePointAt(0)!))) throw new AppError(400,'Besedilo ali znak nima podprtega prikaza PDF.');
    if(field.destination.kind==='pdf-position') {
      const dest=field.destination,page=doc.getPage(dest.page),size=page?.getSize();
      if(!size||dest.x+dest.width>size.width||dest.y+dest.fontSize>size.height||font.widthOfTextAtSize(text,dest.fontSize)>dest.width) throw new AppError(400,'Vrednost presega potrjeno polje ali stran PDF.');
      page.drawText(text,{x:dest.x,y:dest.y,size:dest.fontSize,font});continue;
    }
    if(!field.destination.id.startsWith('pdf:')) throw new AppError(400,'Neznano polje PDF.');
    const target=form.getFieldMaybe(field.destination.id.slice(4));
    if(!target||target.isReadOnly()) throw new AppError(400,'Polje PDF ni zapisljivo.');
    if(target instanceof PDFTextField) {
      if(field.format.type==='boolean'||target.isMultiline()||target.isCombed()||target.isPassword()||(target.getMaxLength()!==undefined&&text.length>target.getMaxLength()!)) throw new AppError(400,'Vrsta ali dolžina polja PDF ni podprta.');
      const fontSize=field.format.fontSize??10;
      for(const widget of target.acroField.getWidgets()) {const rect=widget.getRectangle();if(font.widthOfTextAtSize(text,fontSize)>rect.width-6||fontSize*1.4>rect.height-4) throw new AppError(400,'Besedilo bi bilo odrezano v polju PDF.');}
      target.setText(text);target.setFontSize(fontSize);target.updateAppearances(font);
    } else if(target instanceof PDFCheckBox) {
      if(field.format.type!=='boolean'||typeof formatted.value!=='boolean') throw new AppError(400,'Potrditveno polje zahteva logično vrednost.');
      if(formatted.value) target.check();else target.uncheck();target.updateAppearances();
    } else throw new AppError(400,'Ta tip polja PDF potrebuje drug adapter.');
  }
  const output=Buffer.from(await doc.save({useObjectStreams:false,updateFieldAppearances:false}));
  if(output.length>10*1024*1024) throw new AppError(400,'Ustvarjeni PDF presega 10 MiB.');
  // Reopening checks the same canonical fields and page Widgets instead of flattening the document.
  await load(output);return output;
}
