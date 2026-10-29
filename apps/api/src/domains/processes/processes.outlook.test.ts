import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'crypto';
import {readFileSync} from 'fs';
import path from 'path';
import {db} from '../../core/db';
import {buildRequestContext} from '../../core/auth/request-context';
import {processesRepository as designs} from './processes.repository';
import {processSourcesService as sources} from './processes.sources';
import {processSourceRepository as repository} from './processes.source-repository';
import {ProcessSourceAdapters} from './processes.intake';
import {fetchOutlookPage,outlookInitialCursor,probeOutlook} from './processes.outlook';
import {SourceAdapterError} from './processes.source-adapters';
import type {SourceConnection,SourceMapping,ProcessProposal} from './processes.contract';
import {outlookService} from '../outlook/outlook.service';
import {outlookRepository} from '../outlook/outlook.repository';

const config:Extract<SourceConnection,{kind:'outlook'}>={kind:'outlook',mailbox:'fixture@example.invalid',folder:'inbox',firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff'};
const next=outlookInitialCursor(config)+'&$deltatoken=next';
const attachment=Buffer.from('WAGON;TYPE\r\n000123;A\r\n');
const json=(data:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json',...headers}});
function fakeGraph(options:{wagon?:string;deleted?:boolean;hostile?:boolean;attachmentFailure?:number;poison?:boolean}={},requests:string[]=[]):typeof fetch {
  return async(input,init)=>{
    const url=String(input);requests.push(url);
    assert.equal((init?.headers as Record<string,string>).Authorization,'Bearer fixture-token');
    assert.match((init?.headers as Record<string,string>).Prefer,/ImmutableId/);assert.equal(init?.redirect,'error');
    if(url.includes('/messages/delta')) return json({value:[{id:'immutable-1',...(options.deleted?{'@removed':{reason:'deleted'}}:{})}],'@odata.deltaLink':options.hostile?'https://evil.invalid/steal':next});
    if(url.includes('/attachments/attachment-1/$value')) return options.attachmentFailure?json({},options.attachmentFailure):new Response(Buffer.from(attachment.toString().replace('000123',options.wagon??'000123')));
    if(url.includes('/attachments?')) return json({value:[{id:'attachment-1',name:'wagons.txt',size:attachment.length,'@odata.type':options.poison?'#microsoft.graph.itemAttachment':'#microsoft.graph.fileAttachment'}]});
    if(url.includes('/me/messages/')) return json({id:'immutable-1',subject:'Owner: Example',body:{contentType:'text',content:'Location: Ljubljana'},receivedDateTime:'2026-10-29T00:00:00Z',hasAttachments:true});
    if(url.includes('/me?')) return json({mail:config.mailbox});
    if(url.includes('/messages?')) return json({value:[]});
    throw new Error('Unexpected fixture URL');
  };
}
const company=randomUUID(),user=randomUUID(),sibling=randomUUID();
const context=(person=user)=>buildRequestContext({id:person,company_id:company,role:'admin',is_verified:true},randomUUID());
let processId:string,bindingId:string,connectionId:string;
const owner=()=>({company,user,process:processId});
before(async()=>{
  const url=new URL(process.env.DATABASE_URL??'postgres://invalid');assert.equal(url.pathname,'/vectra_test');assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
  await db.query(readFileSync(path.resolve(__dirname,'../../../../../database/migrations/099_process_source_intake.sql'),'utf8'));
  await db.query("INSERT INTO companies(id,name) VALUES($1,'Intake fixture')",[company]);
  for(const id of [user,sibling]) await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role,is_verified) VALUES($1,$2,$3,'fixture','Test','Intake','admin',true)",[id,company,`${id}@intake.invalid`]);
  processId=(await designs.create(company,user)).id;
  const proposal:ProcessProposal={name:'Intake',summary:'Mail fixture',confirmed:[],assumptions:[],questions:[],sources:[{id:'wagons',kind:'outlook',name:'Incoming',description:'Confirmed source',fields:['Wagon']}],steps:[],views:[{id:'table',name:'Wagons',source:'wagons',kind:'table',columns:['Wagon']}],outputs:[],missingCapabilities:[]};
  await designs.save(company,user,processId,0,[],proposal);
  const mapping:SourceMapping={schemaVersion:1,encoding:'utf-8',layout:{kind:'delimited',delimiter:';',header:true,columns:['WAGON','TYPE']},fields:[{field:'Wagon',required:true,trim:true,conversion:'text',source:{kind:'column',column:'WAGON'}}],identity:{fields:['Wagon'],correction:'review'}};
  const map=await sources.mapping(context(),processId,{sourceKey:'wagons',definition:mapping});
  const connection=await sources.connection(context(),processId,config);connectionId=connection.id;
  bindingId=(await sources.binding(context(),processId,{sourceKey:'wagons',kind:'outlook',connectionId,mappingId:map.id})).id;
});
after(async()=>{await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[user,sibling]]);await db.query('DELETE FROM companies WHERE id=$1',[company]);await db.end();});
test('Graph page retains full plain body, immutable message ID and exact attachment bytes',async()=>{
  const page=await fetchOutlookPage(config,'fixture-token',null,fakeGraph());
  assert.equal(page.cursor,next);assert.equal(page.envelopes[0].identity,'immutable-1');assert.equal(page.envelopes[0].body,'Location: Ljubljana');assert.equal(page.envelopes[0].attachments[0].bytes.equals(attachment),true);
  await probeOutlook(config,'fixture-token',fakeGraph());
});
test('nextLink pagination is resumable independently of the eventual deltaLink',async()=>{
  const skip=outlookInitialCursor(config)+'&$skiptoken=page2',base=fakeGraph(),requests:string[]=[];
  const fake:typeof fetch=async(input,init)=>{
    const url=String(input);requests.push(url);
    if(url.includes('/messages/delta')&&!url.includes('$skiptoken=page2')) return json({value:[{id:'immutable-1'}],'@odata.nextLink':skip});
    return base(input,init);
  };
  const first=await fetchOutlookPage(config,'fixture-token',null,fake);assert.equal(first.cursor,skip);
  const second=await fetchOutlookPage(config,'fixture-token',first.cursor,fake);assert.equal(second.cursor,next);assert.ok(requests.includes(skip));
});
test('official OData/case continuation paths and resolved well-known folder IDs remain bound to the selected folder',async()=>{
  const canonical="https://graph.microsoft.com/v1.0/me/mailfolders('canonical-folder')/messages/delta?$deltatoken=x",base=fakeGraph();
  const fake:typeof fetch=async(input,init)=>{
    const url=String(input);
    if(url.includes('/mailFolders/inbox?$select=id')) return json({id:'canonical-folder'});
    if(url.includes('/messages/delta')) return json({value:[],'@odata.deltaLink':canonical});
    return base(input,init);
  };
  assert.equal((await fetchOutlookPage(config,'fixture-token',null,fake)).cursor,canonical);
  assert.equal((await fetchOutlookPage(config,'fixture-token',canonical,fake)).cursor,canonical);
});
test('Graph continuation and redirects cannot send a bearer token to another origin or resource',async()=>{
  for(const cursor of ['https://evil.invalid/steal','https://graph.microsoft.com.evil.invalid/v1.0/me/messages','https://graph.microsoft.com/v1.0/users/another/messages/delta','https://name:password@graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta']) {
    const calls:string[]=[];await assert.rejects(fetchOutlookPage(config,'fixture-token',cursor,fakeGraph({},calls)));assert.equal(calls.length,0);
  }
  const calls:string[]=[];await assert.rejects(fetchOutlookPage(config,'fixture-token',null,fakeGraph({hostile:true},calls)));assert.equal(calls.length,1);
});
test('Graph throttling, revoked credentials and expired cursors expose bounded recovery states',async()=>{
  for(const [status,state,retry,reset] of [[429,'inaccessible',17,false],[401,'needs_connection',60,false],[410,'inaccessible',1,true]] as const) {
    const fake:typeof fetch=async()=>json({},status,{'retry-after':'17'});
    await assert.rejects(fetchOutlookPage(config,'fixture-token',null,fake),(error:unknown)=>error instanceof SourceAdapterError&&error.state===state&&error.retryAfter===retry&&error.resetCursor===reset);
  }
});
test('one unsupported attachment becomes visible quarantined evidence; transient attachment failures preserve the page',async()=>{
  const poison=await fetchOutlookPage(config,'fixture-token',null,fakeGraph({poison:true}));assert.ok(poison.envelopes[0].error);assert.equal(poison.cursor,next);
  await assert.rejects(fetchOutlookPage(config,'fixture-token',null,fakeGraph({attachmentFailure:500})),SourceAdapterError);
});
test('durable page receipts/assets precede cursor advance; stale claims cannot commit, identical replay dedupes',async()=>{
  const binding=(await repository.binding(owner(),bindingId))!;
  const stale=(await repository.claim(owner(),bindingId,randomUUID()))!;assert.equal(stale.cursor,null);
  const page=await fetchOutlookPage(config,'fixture-token',null,fakeGraph());
  // Simulate a fetch crash before commit and a later poller taking the expired lease.
  await db.query("UPDATE process_source_checkpoints SET lease_until=NOW()-INTERVAL '1 second' WHERE binding_id=$1",[bindingId]);
  const current=(await repository.claim(owner(),bindingId,randomUUID()))!;
  await assert.rejects(repository.commit(owner(),binding,stale,page),{status:409});
  assert.equal(await repository.commit(owner(),binding,current,page),1);
  const saved=await db.query('SELECT cursor,version FROM process_source_checkpoints WHERE binding_id=$1',[bindingId]);assert.deepEqual(saved.rows[0],{cursor:next,version:1});
  const receipts=await db.query('SELECT normalized,envelope FROM process_source_receipts WHERE binding_id=$1',[bindingId]);
  assert.deepEqual(receipts.rows[0].normalized,[{Wagon:'000123'}]);
  const original=await designs.asset(company,user,processId,receipts.rows[0].envelope.attachments[0].id);assert.equal(original!.original.equals(attachment),true);
  const replay=(await repository.claim(owner(),bindingId,randomUUID()))!;assert.equal(await repository.commit(owner(),binding,replay,page),0);
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM process_private_assets WHERE process_id=$1',[processId])).rows[0].count,1);
});
test('changed immutable message creates reviewed revision; move/delete never removes prior business evidence',async()=>{
  const binding=(await repository.binding(owner(),bindingId))!;
  for(const options of [{wagon:'000124'},{deleted:true}]) {
    const claim=(await repository.claim(owner(),bindingId,randomUUID()))!;
    assert.equal(await repository.commit(owner(),binding,claim,await fetchOutlookPage(config,'fixture-token',claim.cursor,fakeGraph(options))),1);
  }
  const rows=(await db.query('SELECT status FROM process_source_receipts WHERE binding_id=$1 ORDER BY created_at',[bindingId])).rows;
  assert.deepEqual(rows.map(row=>row.status),['pending','needs_review','deleted']);
});
test('probe is separate from activation, demo/unavailable credentials never say ready, foreign IDs remain private',async()=>{
  const requests:string[]=[],unavailable=new ProcessSourceAdapters(fakeGraph({},requests),async()=>null);
  assert.equal((await unavailable.probe(context(),processId,connectionId)).state,'needs_connection');assert.equal(requests.length,0);
  const available=new ProcessSourceAdapters(fakeGraph({},requests),async()=> 'fixture-token');
  assert.equal((await available.probe(context(),processId,connectionId)).state,'ready');
  await assert.rejects(available.probe(context(sibling),processId,connectionId),{status:404});
  assert.equal((await db.query('SELECT accepted_revision FROM process_designs WHERE id=$1',[processId])).rows[0].accepted_revision,null);
});
test('owner membership/privilege changes while fetching prevent receipt and cursor commits',async()=>{
  const binding=(await repository.binding(owner(),bindingId))!,claim=(await repository.claim(owner(),bindingId,randomUUID()))!;
  const page=await fetchOutlookPage(config,'fixture-token',claim.cursor,fakeGraph({wagon:'000125'}));
  await db.query("UPDATE users SET role='shipper' WHERE id=$1",[user]);
  try {await assert.rejects(repository.commit(owner(),binding,claim,page),{status:403});}
  finally {await db.query("UPDATE users SET role='admin' WHERE id=$1",[user]);await repository.failed(owner(),bindingId,claim,'inaccessible','Fixture claim released',1,false);}
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM process_source_receipts WHERE binding_id=$1',[bindingId])).rows[0].count,3);
});
test('incoming authorization rejects demo, missing Mail.Read, wrong selected mailbox and expired credentials',async()=>{
  for(const credentials of [
    {demo:true,email:config.mailbox,scope:'Mail.Read',access_token:'fixture-token'},
    {demo:false,email:config.mailbox,scope:'Mail.ReadBasic',access_token:'fixture-token'},
    {demo:false,email:'other@example.invalid',scope:'Mail.Read',access_token:'fixture-token'},
    {demo:false,email:config.mailbox,scope:'Mail.Read',access_token:'fixture-token',expires_at:1},
  ]) {await outlookRepository.upsert(company,credentials);assert.equal(await outlookService.getIncomingAccessToken(company,config.mailbox),null);}
  await outlookRepository.upsert(company,{demo:false,email:config.mailbox,scope:'openid Mail.Read',access_token:'fixture-token',expires_at:Date.now()+3600000});
  assert.equal(await outlookService.getIncomingAccessToken(company,config.mailbox),'fixture-token');
});
test('filtered initial sync saturation cannot silently claim full historic coverage',async()=>{
  await db.query('UPDATE process_source_checkpoints SET initial_count=4999,initial_complete=FALSE,retry_after=NULL WHERE binding_id=$1',[bindingId]);
  const binding=(await repository.binding(owner(),bindingId))!,claim=(await repository.claim(owner(),bindingId,randomUUID()))!;
  const page=await fetchOutlookPage(config,'fixture-token',claim.cursor,fakeGraph());
  await assert.rejects(repository.commit(owner(),binding,claim,page),(error:unknown)=>error instanceof SourceAdapterError&&error.state==='needs_mapping');
  await repository.failed(owner(),bindingId,claim,'needs_mapping','Select narrower cutoff',1,false);
});
