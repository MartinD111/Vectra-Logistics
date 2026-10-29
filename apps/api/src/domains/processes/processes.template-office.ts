import JSZip from 'jszip';
import {inflateRawSync} from 'zlib';
import {DOMParser,XMLSerializer,type Document as XmlDocument,type Element as XmlElement,type Node as XmlNode} from '@xmldom/xmldom';
import {AppError} from '../../core/errors/AppError';

const MAX_ARCHIVE=10*1024*1024,MAX_EXPANDED=20*1024*1024;
const crcTable=Array.from({length:256},(_,value)=>{let crc=value;for(let i=0;i<8;i++) crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;return crc>>>0;});
function crc32(bytes:Buffer):number {let crc=0xffffffff;for(const byte of bytes) crc=crcTable[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
export interface OfficePackage {parts:Map<string,Buffer>;zip:JSZip}
export function readOfficePackage(bytes:Buffer):OfficePackage {
  const fail=()=>{throw new AppError(400,'ZIP predloga je poškodovana, šifrirana ali presega dovoljene meje.');};
  if(bytes.length<22||bytes.length>MAX_ARCHIVE) fail();
  let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--) if(bytes.readUInt32LE(i)===0x06054b50&&i+22+bytes.readUInt16LE(i+20)===bytes.length) {end=i;break;}
  if(end<0||bytes.readUInt16LE(end+4)||bytes.readUInt16LE(end+6)) fail();
  const count=bytes.readUInt16LE(end+10),start=bytes.readUInt32LE(end+16),length=bytes.readUInt32LE(end+12);
  if(!count||count>512||count!==bytes.readUInt16LE(end+8)||start+length!==end) fail();
  const zip=new JSZip(),parts=new Map<string,Buffer>(),names=new Set<string>();let position=start,total=0;
  for(let i=0;i<count;i++) {
    if(position+46>end||bytes.readUInt32LE(position)!==0x02014b50) fail();
    const flags=bytes.readUInt16LE(position+8),method=bytes.readUInt16LE(position+10),crc=bytes.readUInt32LE(position+16),compressed=bytes.readUInt32LE(position+20),size=bytes.readUInt32LE(position+24),nameSize=bytes.readUInt16LE(position+28),extra=bytes.readUInt16LE(position+30),comment=bytes.readUInt16LE(position+32),local=bytes.readUInt32LE(position+42);
    if(flags&1||![0,8].includes(method)||size>10*1024*1024||total+size>MAX_EXPANDED||position+46+nameSize+extra+comment>end||local+30>start||bytes.readUInt32LE(local)!==0x04034b50) fail();
    const rawName=bytes.subarray(position+46,position+46+nameSize);
    if(!(flags&0x800)&&rawName.some(byte=>byte>127)) fail();
    let name:string;
    try {name=new TextDecoder('utf-8',{fatal:true}).decode(rawName);}catch {return fail();}
    if(!name||name.length>300||name.startsWith('/')||name.includes('\\')||name.includes(':')||name.includes('\0')||name.split('/').some(part=>part==='..')||names.has(name.toLowerCase())) fail();
    names.add(name.toLowerCase());
    const localName=bytes.readUInt16LE(local+26),localExtra=bytes.readUInt16LE(local+28),data=local+30+localName+localExtra;
    if(data+compressed>start||bytes.readUInt16LE(local+8)!==method||!bytes.subarray(local+30,local+30+localName).equals(rawName)) fail();
    let content:Buffer;
    try {content=method===0?Buffer.from(bytes.subarray(data,data+compressed)):inflateRawSync(bytes.subarray(data,data+compressed),{maxOutputLength:Math.max(1,size+1)});}catch {return fail();}
    if(content.length!==size||crc32(content)!==crc) fail();total+=size;
    parts.set(name,content);zip.file(name,content,{binary:true,compression:method===8?'DEFLATE':'STORE'});
    position+=46+nameSize+extra+comment;
  }
  if(position!==end||!parts.has('[Content_Types].xml')) fail();
  for(const [name,data] of parts) {
    if(name==='[Content_Types].xml'&&/macroEnabled|vbaProject|activeX|oleObject|digital-signature/i.test(data.toString('utf8'))) throw new AppError(400,'Aktivna ali podpisana Office predloga ni podprta.');
    if(/(?:^|\/)(?:vbaProject\.bin|activeX|embeddings|externalLinks|_xmlsignatures)(?:\/|$)/i.test(name)) throw new AppError(400,'Makri, podpisi in vdelane ali zunanje povezave niso podprti.');
    if(name.endsWith('.rels')) {
      const document=officeXml(data);
      if(elements(document,'http://schemas.openxmlformats.org/package/2006/relationships','Relationship').some(element=>element.getAttribute('TargetMode')?.toLowerCase()==='external'||/vbaProject|activeX|oleObject|digital-signature/i.test(element.getAttribute('Type')??''))) throw new AppError(400,'Predloga vsebuje zunanje ali aktivne povezave.');
    }
  }
  return {parts,zip};
}
export function officeXml(bytes:Buffer):XmlDocument {
  if(bytes.length>2*1024*1024) throw new AppError(400,'XML del predloge presega 2 MiB.');
  let text:string;
  try {text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch {throw new AppError(400,'XML predloga nima veljavnega kodiranja UTF-8.');}
  if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(text)||(/<\?xml[^?]*encoding\s*=\s*["'](?!utf-8["'])/i.test(text))||(text.match(/<[A-Za-z_:]/g)?.length??0)>30000) throw new AppError(400,'XML entitete, drugo kodiranje ali preobsežna struktura niso podprti.');
  let document:XmlDocument;
  try {document=new DOMParser({onError:()=>{throw new Error('Malformed XML');}}).parseFromString(text,'application/xml');}
  catch {throw new AppError(400,'XML predloga je poškodovana.');}
  if(!document.documentElement) throw new AppError(400,'XML nima korenskega elementa.');
  const stack:{node:XmlNode;depth:number}[]=[{node:document.documentElement,depth:0}];let count=0;
  while(stack.length) {const current=stack.pop()!;if(++count>60000||current.depth>64) throw new AppError(400,'XML struktura presega dovoljene meje.');for(let i=0;i<(current.node.childNodes?.length??0);i++) stack.push({node:current.node.childNodes[i],depth:current.depth+1});}
  return document;
}
export function elements(node:XmlDocument|XmlElement,namespace:string,name:string):XmlElement[] {return Array.from(node.getElementsByTagNameNS(namespace,name));}
export function serializeOfficeXml(document:XmlDocument):Buffer {const bytes=Buffer.from(new XMLSerializer().serializeToString(document));if(bytes.length>2*1024*1024) throw new AppError(400,'Ustvarjeni XML presega dovoljeni obseg.');return bytes;}
export async function writeOfficePackage(pkg:OfficePackage):Promise<Buffer> {
  const bytes=await pkg.zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  if(bytes.length>MAX_ARCHIVE) throw new AppError(400,'Ustvarjeni dokument presega 10 MiB.');
  return bytes;
}
