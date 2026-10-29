import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import MsgReader from '@kenjiuno/msgreader';
import { SourceAdapterError } from './processes.source-adapters';

type Encoding = 'unicode-only'|'windows-1250'|'windows-1252';
export interface ParsedMsg {subject:string;body:string;receivedAt:string|null;messageId:string|null;attachments:{name:string;bytes:Buffer}[]}
const MAX_BYTES = 10*1024*1024;

/** Bound allocation sizes and directory traversal before the third-party parser. */
export function inspectMsgContainer(bytes:Buffer,encoding:Encoding):void {
  const fail = () => { throw new SourceAdapterError('MSG vsebnik je poškodovan ali presega podprte meje.','unsupported'); };
  if (bytes.length<1536 || bytes.length>MAX_BYTES || !bytes.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex'))) fail();
  const major=bytes.readUInt16LE(26),shift=bytes.readUInt16LE(30);
  if (!((major===3&&shift===9)||(major===4&&shift===12)) || bytes.readUInt16LE(28)!==0xfffe || bytes.readUInt16LE(32)!==6 || bytes.readUInt32LE(56)!==4096) fail();
  const sectorSize=2**shift,sectors=bytes.length/sectorSize-1;
  if (!Number.isInteger(sectors) || sectors<2) fail();
  const offset=(sector:number) => { if (!Number.isInteger(sector)||sector<0||sector>=sectors) fail();return (sector+1)*sectorSize; };
  const fatCount=bytes.readUInt32LE(44),difCount=bytes.readUInt32LE(72);
  if (!fatCount || fatCount>sectors || difCount>sectors || bytes.readUInt32LE(64)>sectors) fail();
  const fat:number[]=[];
  for(let i=0;i<Math.min(109,fatCount);i++) { const n=bytes.readUInt32LE(76+i*4);offset(n);fat.push(n); }
  let dif=bytes.readUInt32LE(68);const seenDif=new Set<number>();
  for(let i=0;i<difCount;i++) {
    if(seenDif.has(dif)) fail();seenDif.add(dif);const base=offset(dif);
    for(let j=0;j<sectorSize/4-1&&fat.length<fatCount;j++) {const n=bytes.readUInt32LE(base+j*4);offset(n);fat.push(n);}
    dif=bytes.readUInt32LE(base+sectorSize-4);
  }
  if(fat.length!==fatCount||new Set(fat).size!==fat.length) fail();
  const next=(sector:number) => {offset(sector);const table=Math.floor(sector/(sectorSize/4));if(table>=fat.length) fail();return bytes.readUInt32LE(offset(fat[table])+(sector%(sectorSize/4))*4);};
  const entries:{name:string;type:number;left:number;right:number;child:number}[]=[];
  const visited=new Set<number>();let sector=bytes.readUInt32LE(48),total=0;
  while(sector!==0xfffffffe) {
    if(visited.has(sector)||entries.length>=1024) fail();visited.add(sector);const base=offset(sector);
    for(let i=0;i<sectorSize;i+=128) {
      const pos=base+i,type=bytes[pos+66],nameSize=bytes.readUInt16LE(pos+64);
      if(![0,1,2,5].includes(type)||nameSize>64||nameSize%2) fail();
      const name=nameSize ? bytes.subarray(pos,pos+nameSize-2).toString('utf16le') : '';
      if(type && bytes.readUInt32LE(pos+124)!==0) fail();
      const size=bytes.readUInt32LE(pos+120);
      if(type===2||type===5) {total+=size;if(size>bytes.length||total>20*1024*1024) fail();}
      if(name==='__substg1.0_3701000D') throw new SourceAdapterError('Vgnezdeni MSG potrebuje ločeno potrjeno obdelavo.','unsupported');
      if(encoding==='unicode-only'&&/^__substg1\.0_[0-9A-F]{4}001E$/i.test(name)) throw new SourceAdapterError('Za ANSI MSG izberite potrjeno kodiranje.','unsupported');
      entries.push({name,type,left:bytes.readUInt32LE(pos+68),right:bytes.readUInt32LE(pos+72),child:bytes.readUInt32LE(pos+76)});
    }
    sector=next(sector);
  }
  if(entries[0]?.type!==5) fail();
  const seen=new Set<number>(),stack=[{index:0,depth:0}];
  while(stack.length) {
    const current=stack.pop()!;
    if(current.index>=entries.length||seen.has(current.index)||current.depth>32) fail();seen.add(current.index);
    const entry=entries[current.index];
    for(const index of [entry.left,entry.right,entry.child]) if(index!==0xffffffff) stack.push({index,depth:current.depth+1});
  }
}
function readMsg(bytes:Buffer,encoding:Encoding):ParsedMsg {
  inspectMsgContainer(bytes,encoding);
  const reader=new MsgReader(new Uint8Array(bytes).buffer);
  reader.parserConfig={includeRawProps:false,...(encoding==='unicode-only'?{}:{ansiEncoding:encoding})};
  const data=reader.getFileData();
  if(data.error || data.dataType!=='msg' || typeof data.subject!=='string' || typeof data.body!=='string' || data.subject.length>2000 || data.body.length>20000 || (data.attachments?.length ?? 0)>6) throw new Error('Unsupported MSG fields');
  let total=0;
  const attachments=(data.attachments ?? []).map(item=>{
    if(item.innerMsgContent || !item.contentLength || item.contentLength>MAX_BYTES) throw new Error('Unsupported MSG attachment');
    const result=reader.getAttachment(item),bytes=Buffer.from(result.content);
    total+=bytes.length;
    if(bytes.length!==item.contentLength || total>20*1024*1024 || !result.fileName || result.fileName.length>240) throw new Error('MSG attachment limit');
    return {name:result.fileName,bytes};
  });
  const received=Date.parse(data.messageDeliveryTime ?? '');
  return {subject:data.subject,body:data.body,receivedAt:Number.isFinite(received)?new Date(received).toISOString():null,messageId:typeof data.messageId==='string'&&data.messageId.length<=500?data.messageId:null,attachments};
}
let active=0;
export async function parseMsg(bytes:Buffer,encoding:Encoding):Promise<ParsedMsg> {
  inspectMsgContainer(bytes,encoding);
  if(active>=2) throw new SourceAdapterError('Bralnik MSG je zaseden; obdelava bo ponovljena.','inaccessible',5);
  active++;
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{bytes,encoding},execArgv:__filename.endsWith('.ts')?['--require','ts-node/register/transpile-only']:[],resourceLimits:{maxOldGenerationSizeMb:128,maxYoungGenerationSizeMb:16,stackSizeMb:4}});
    let done=false;
    const finish=(error:Error|null,value?:ParsedMsg) => {
      if(done) return;done=true;clearTimeout(timer);active--;void worker.terminate();
      if(error) reject(error);else resolve({...value!,attachments:value!.attachments.map(file=>({...file,bytes:Buffer.from(file.bytes)}))});
    };
    const timer=setTimeout(()=>finish(new SourceAdapterError('Bralnik MSG je presegel časovno omejitev.','unsupported')),5000);
    worker.once('message',(result:{ok:boolean;value?:ParsedMsg})=>finish(result.ok?null:new SourceAdapterError('MSG potrebuje drug podprt format ali veljavne priponke.','unsupported'),result.value));
    worker.once('error',()=>finish(new SourceAdapterError('MSG ni mogoče varno obdelati.','unsupported')));
    worker.once('exit',()=>{if(!done) finish(new SourceAdapterError('Bralnik MSG se je nepričakovano ustavil.','unsupported'));});
  });
}
if(!isMainThread) {
  try { const input=workerData as {bytes:Uint8Array;encoding:Encoding};parentPort!.postMessage({ok:true,value:readMsg(Buffer.from(input.bytes),input.encoding)}); }
  catch { parentPort!.postMessage({ok:false}); }
}
