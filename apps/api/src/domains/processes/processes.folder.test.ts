import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'crypto';
import {mkdtemp,writeFile,utimes,mkdir,symlink,rm} from 'fs/promises';
import path from 'path';
import os from 'os';
import * as CFB from 'cfb';
import {parseMsg,inspectMsgContainer} from './processes.msg';
import {fetchFolderPage,resolveSourceFolder,type FolderRoots} from './processes.folder';
import {sourceContentHash} from './processes.source-adapters';
import type {SourceConnection} from './processes.contract';

function fixture(nested=false):Buffer {
  const file=CFB.utils.cfb_new();
  const add=(name:string,bytes:Buffer)=>CFB.utils.cfb_add(file,name,bytes);
  const text=(name:string,value:string)=>add(name,Buffer.from(value+'\0','utf16le'));
  const properties=Buffer.alloc(48);properties.writeUInt32LE(0x0e060040,32);properties.writeUInt32LE(6,36);
  properties.writeBigUInt64LE((BigInt(Date.parse('2026-10-28T10:00:00Z'))+11644473600000n)*10000n,40);
  add('__properties_version1.0',properties);
  text('__substg1.0_0037001F','Owner: Železnice');text('__substg1.0_1000001F','Location: Ljubljana');
  text('__substg1.0_1035001F','<fixture@example.invalid>');
  const prefix='__attach_version1.0_#00000000/';
  const attachmentProps=Buffer.alloc(24);attachmentProps.writeUInt32LE(0x37050003,8);attachmentProps.writeUInt32LE(1,16);
  add(prefix+'__properties_version1.0',attachmentProps);
  text(prefix+'__substg1.0_3707001F','wagons.txt');add(prefix+'__substg1.0_37010102',Buffer.from('WAGON;TYPE\r\n000123;A\r\n'));
  if(nested) text(prefix+'__substg1.0_3701000D/__substg1.0_0037001F','Nested');
  return Buffer.from(CFB.write(file,{type:'buffer',fileType:'cfb'}));
}
test('actual binary MSG parser preserves Unicode body/subject and byte-identical TXT attachment',async()=>{
  const bytes=fixture(),result=await parseMsg(bytes,'unicode-only');
  assert.equal(bytes.subarray(0,8).toString('hex'),'d0cf11e0a1b11ae1');
  assert.equal(result.subject,'Owner: Železnice');assert.equal(result.body,'Location: Ljubljana');
  assert.equal(result.receivedAt,'2026-10-28T10:00:00.000Z');assert.equal(result.messageId,'<fixture@example.invalid>');
  assert.equal(result.attachments[0].name,'wagons.txt');assert.equal(result.attachments[0].bytes.toString(),'WAGON;TYPE\r\n000123;A\r\n');
});
test('MSG preflight rejects corrupt/truncated, nested, oversized and forged allocation headers',async()=>{
  for(const bytes of [Buffer.from('not MSG'),fixture().subarray(0,1024),Buffer.alloc(10*1024*1024+1)]) await assert.rejects(parseMsg(bytes,'unicode-only'));
  assert.throws(()=>inspectMsgContainer(fixture(true),'unicode-only'),/Vgnezdeni/);
  const malicious=fixture();malicious.writeUInt32LE(0x7fffffff,44);assert.throws(()=>inspectMsgContainer(malicious,'unicode-only'));
  const stream=fixture(),at=stream.indexOf(Buffer.from('__substg1.0_1000001F','utf16le'));
  assert.ok(at>0);stream.writeUInt32LE(0x7fffffff,at+120);assert.throws(()=>inspectMsgContainer(stream,'unicode-only'));
});
test('mounted folder requires scoped root permission, stable snapshots and preserves originals on repeated polls',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'vectra-msg-')),company=randomUUID(),user=randomUUID();
  const roots:FolderRoots={inbox:{path:directory,companyId:company,userIds:[user]}};
  const config:Extract<SourceConnection,{kind:'folder'}>={kind:'folder',rootAlias:'inbox',relativePath:'',firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff',identityPolicy:'file-path',timeBasis:'message-received',messageEncoding:'unicode-only'};
  try {
    await writeFile(path.join(directory,'source.msg'),fixture());
    const past=new Date(Date.now()-10000);await utimes(path.join(directory,'source.msg'),past,past);
    const first=await fetchFolderPage(config,{company,user},{},roots);assert.equal(first.envelopes.length,0);
    const second=await fetchFolderPage(config,{company,user},first.scanState!,roots);assert.equal(second.envelopes.length,1);
    assert.equal(second.envelopes[0].original?.bytes.equals(fixture()),true);
    const repeated=await fetchFolderPage(config,{company,user},second.scanState!,roots);
    assert.equal(repeated.envelopes.length,0);
    const replay=await fetchFolderPage(config,{company,user},first.scanState!,roots);
    assert.equal(sourceContentHash(replay.envelopes[0]),sourceContentHash(second.envelopes[0]));
    const altered=Buffer.from(fixture());const originalLocation=Buffer.from('Ljubljana','utf16le'),where=altered.indexOf(originalLocation);assert.ok(where>0);
    Buffer.from('Maribor  ','utf16le').copy(altered,where);
    await writeFile(path.join(directory,'source.msg'),altered);await utimes(path.join(directory,'source.msg'),past,past);
    const corrected=await fetchFolderPage(config,{company,user},second.scanState!,roots);
    assert.equal(corrected.envelopes[0].body,'Location: Maribor  ');
    await assert.rejects(resolveSourceFolder(config,{company,user:randomUUID()},roots),/povezana/);
    await assert.rejects(resolveSourceFolder({...config,relativePath:'../other'},{company,user},roots));
    const changed=await fetchFolderPage(config,{company,user},corrected.scanState!,roots,Date.now(),async()=>{await writeFile(path.join(directory,'source.msg'),Buffer.from('changed mid-read'));});
    assert.equal(changed.envelopes.length,0);
  } finally {assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir())+path.sep));await rm(directory,{recursive:true,force:true});}
});
test('mounted folder rejects a directory symlink/junction escaping its configured root',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'vectra-msg-links-')),root=path.join(directory,'allowed'),outside=path.join(directory,'outside'),company=randomUUID(),user=randomUUID();
  try {
    await mkdir(root);await mkdir(outside);await symlink(outside,path.join(root,'escape'),process.platform==='win32'?'junction':'dir');
    const config:Extract<SourceConnection,{kind:'folder'}>={kind:'folder',rootAlias:'inbox',relativePath:'escape',firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff',identityPolicy:'file-path',timeBasis:'message-received',messageEncoding:'unicode-only'};
    await assert.rejects(resolveSourceFolder(config,{company,user},{inbox:{path:root,companyId:company,userIds:[user]}}),/nedovoljeno/);
  } finally {assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir())+path.sep));await rm(directory,{recursive:true,force:true});}
});
test('corrupt MSG is quarantined while another valid message in the same folder still arrives',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'vectra-msg-poison-')),company=randomUUID(),user=randomUUID();
  try {
    for(const [name,bytes] of [['bad.msg',Buffer.from('corrupt')],['good.msg',fixture()]] as const) {await writeFile(path.join(directory,name),bytes);const past=new Date(Date.now()-10000);await utimes(path.join(directory,name),past,past);}
    const config:Extract<SourceConnection,{kind:'folder'}>={kind:'folder',rootAlias:'inbox',relativePath:'',firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff',identityPolicy:'file-path',timeBasis:'message-received',messageEncoding:'unicode-only'};
    const roots={inbox:{path:directory,companyId:company,userIds:[user]}};
    const observed=await fetchFolderPage(config,{company,user},{},roots),page=await fetchFolderPage(config,{company,user},observed.scanState!,roots);
    assert.equal(page.envelopes.length,2);assert.equal(page.envelopes.filter(row=>!!row.error).length,1);assert.equal(page.envelopes.find(row=>!row.error)?.subject,'Owner: Železnice');
  } finally {assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir())+path.sep));await rm(directory,{recursive:true,force:true});}
});
