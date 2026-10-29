import { constants } from 'fs';
import { createHash } from 'crypto';
import { realpath,lstat,opendir,open } from 'fs/promises';
import path from 'path';
import { z } from 'zod';
import type { SourceConnection } from './processes.contract';
import type { SourceOwner } from './processes.source-repository';
import { parseMsg } from './processes.msg';
import { SourceAdapterError,type SourceEnvelope,type SourcePage } from './processes.source-adapters';

type FolderConfiguration=Extract<SourceConnection,{kind:'folder'}>;
const rootSchema=z.record(z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),z.object({path:z.string().min(1),companyId:z.string().uuid(),userIds:z.array(z.string().uuid()).min(1).max(100)}).strict());
export type FolderRoots=z.infer<typeof rootSchema>;
export function configuredFolderRoots():FolderRoots {
  try {return rootSchema.parse(JSON.parse(process.env.PROCESS_MSG_ROOTS?.trim() || '{}'));}
  catch {throw new SourceAdapterError('Nastavitev dovoljenih map ni veljavna.','needs_connection');}
}
function contained(root:string,target:string):boolean {const relative=path.relative(root,target);return relative===''||(!relative.startsWith(`..${path.sep}`)&&relative!=='..'&&!path.isAbsolute(relative));}
export async function resolveSourceFolder(config:FolderConfiguration,owner:Pick<SourceOwner,'company'|'user'>,roots:FolderRoots):Promise<string> {
  const root=roots[config.rootAlias];
  if(!root || root.companyId!==owner.company || !root.userIds.includes(owner.user) || !path.isAbsolute(root.path)) throw new SourceAdapterError('Dovoljena strežniška mapa ni povezana s tem uporabnikom.','needs_connection');
  try {
    const base=await realpath(root.path),candidate=path.resolve(base,config.relativePath);
    if(!contained(base,candidate)) throw new Error('Escape');
    let current=base;
    for(const part of config.relativePath.split(/[\\/]/).filter(Boolean)) {current=path.join(current,part);if((await lstat(current)).isSymbolicLink()) throw new Error('Symlink');}
    const actual=await realpath(candidate);
    if(!contained(base,actual)||!(await lstat(actual)).isDirectory()) throw new Error('Invalid directory');
    return actual;
  } catch {throw new SourceAdapterError('Strežniška mapa ni dosegljiva ali vsebuje nedovoljeno povezavo.','inaccessible');}
}
export async function fetchFolderPage(config:FolderConfiguration,owner:Pick<SourceOwner,'company'|'user'>,scanState:NonNullable<SourcePage['scanState']>,roots= configuredFolderRoots(),now=Date.now(),afterRead?:()=>Promise<void>,cursor:string|null=null):Promise<SourcePage> {
  const directory=await resolveSourceFolder(config,owner,roots),envelopes:SourceEnvelope[]=[],next:NonNullable<SourcePage['scanState']>={};
  const entries=await opendir(directory);let count=0;
  const files:{name:string;info:Awaited<ReturnType<typeof lstat>>}[]=[];
  for await(const entry of entries) {
    if(++count>200) throw new SourceAdapterError('Mapa presega omejitev 200 vnosov; izberite manjšo vhodno mapo.','unsupported');
    if(!/\.msg$/i.test(entry.name)) continue;
    const candidate=path.join(directory,entry.name),info=await lstat(candidate);
    if(info.isSymbolicLink()||!info.isFile()) throw new SourceAdapterError('Vhodna datoteka ni običajna datoteka MSG.','unsupported');
    next[entry.name]=scanState[entry.name]?.size===info.size&&scanState[entry.name]?.mtime===info.mtimeMs?{...scanState[entry.name]}:{size:info.size,mtime:info.mtimeMs};
    files.push({name:entry.name,info});
  }
  files.sort((a,b)=>a.name.localeCompare(b.name));
  const pivot=files.findIndex(file=>file.name===cursor),ordered=pivot<0?files:[...files.slice(pivot+1),...files.slice(0,pivot+1)];
  let reads=0,readBytes=0,nextCursor=cursor;
  for(const entry of ordered) {
    const info=entry.info,candidate=path.join(directory,entry.name);
    const previous=scanState[entry.name];
    nextCursor=entry.name;
    if(!previous||previous.size!==info.size||previous.mtime!==info.mtimeMs||now-info.mtimeMs<2000) continue;
    if(info.size<1||info.size>10*1024*1024) {
      if(previous.processed) continue;
      envelopes.push({identity:`unparsed:${entry.name}`,subject:'',body:'',receivedAt:new Date(info.mtimeMs).toISOString(),timestampBasis:'file-modified',attachments:[],error:`MSG velikosti ${info.size} bajtov presega dovoljene meje.`});next[entry.name].processed=true;continue;
    }
    if(reads>=10||readBytes+info.size>20*1024*1024) {nextCursor=cursor;break;}
    reads++;readBytes+=info.size;
    const resolved=await realpath(candidate);
    if(!contained(directory,resolved)) throw new SourceAdapterError('Vhodna datoteka ni znotraj dovoljene mape.','unsupported');
    const handle=await open(resolved,constants.O_RDONLY|(constants.O_NOFOLLOW ?? 0));
    let bytes:Buffer;
    try {
      const before=await handle.stat();
      if(before.ino!==info.ino||before.dev!==info.dev||before.size!==info.size) continue;
      bytes=Buffer.alloc(info.size);
      let countRead=0;
      while(countRead<bytes.length) {const part=await handle.read(bytes,countRead,bytes.length-countRead,countRead);if(!part.bytesRead) break;countRead+=part.bytesRead;}
      if(afterRead) await afterRead();
      const after=await handle.stat(),again=await realpath(candidate),current=await lstat(candidate);
      if(countRead!==info.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs||again!==resolved||current.isSymbolicLink()||current.ino!==after.ino) continue;
    } finally {await handle.close();}
    const hash=createHash('sha256').update(bytes!).digest('hex');
    if(previous.hash===hash&&previous.processed) {cursor=entry.name;continue;}
    next[entry.name].hash=hash;cursor=entry.name;
    let parsed;
    try {parsed=await parseMsg(bytes!,config.messageEncoding);}
    catch(failure) {
      if(failure instanceof SourceAdapterError && failure.state==='unsupported') {
        envelopes.push({identity:`unparsed:${entry.name}`,subject:'',body:'',receivedAt:new Date(info.mtimeMs).toISOString(),timestampBasis:'file-modified',attachments:[],original:{name:entry.name,bytes:bytes!},error:failure.message});next[entry.name].processed=true;continue;
      }
      throw failure;
    }
    const receivedAt=config.timeBasis==='file-modified'?new Date(info.mtimeMs).toISOString():parsed.receivedAt;
    if(!receivedAt) throw new SourceAdapterError('MSG nima potrjenega časa prejema; izberite pravilo za časovni obseg.','needs_mapping');
    if(Date.parse(receivedAt)<Date.parse(config.firstSyncAfter)) {next[entry.name].processed=true;continue;}
    const identity=config.identityPolicy==='file-path'?entry.name:parsed.messageId;
    if(!identity) throw new SourceAdapterError('MSG nima potrjenega identifikatorja Message-ID.','needs_mapping');
    envelopes.push({identity,subject:parsed.subject,body:parsed.body,receivedAt,timestampBasis:config.timeBasis,attachments:parsed.attachments,original:{name:entry.name,bytes:bytes!}});
    next[entry.name].processed=true;
  }
  return {envelopes,cursor:nextCursor,scanState:next};
}
