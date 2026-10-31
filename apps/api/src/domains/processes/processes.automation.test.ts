import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'crypto';
import {readFileSync} from 'fs';
import path from 'path';
import {db} from '../../core/db';
import {buildRequestContext} from '../../core/auth/request-context';
import {processesRepository as designs} from './processes.repository';
import {processSourcesService as sources} from './processes.sources';
import {ProcessesService} from './processes.service';
import {ProcessAutomationService} from './processes.automation';
import {fingerprint} from './processes.fingerprint';
import {processSourceRepository} from './processes.source-repository';
import type {ProcessProposal,SourceMapping} from './processes.contract';
import {processAssetsService} from './processes.assets';
import {processTemplatesService} from './processes.templates';
import {processArtifactsService} from './processes.artifacts';
import {processTemplateRepository} from './processes.templates.repository';
import {xlsxFixture,pdfFixture,baseMap} from './processes.template-fixtures';
import {readOfficePackage} from './processes.template-office';

const company=randomUUID(),otherCompany=randomUUID(),user=randomUUID(),sibling=randomUUID(),foreign=randomUUID();
const context=(person=user,tenant=company)=>buildRequestContext({id:person,company_id:tenant,role:'admin',is_verified:true},randomUUID());
const readyAdapters={probe:async()=>({state:'ready' as const,message:'Fixture mount ready'}),poll:async()=>({state:'ready' as const,inserted:0})};
const automation=new ProcessAutomationService(readyAdapters);
before(async()=>{
  const url=new URL(process.env.DATABASE_URL??'postgres://invalid');assert.equal(url.pathname,'/vectra_test');assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
  const sql=readFileSync(path.resolve(__dirname,'../../../../../database/migrations/100_process_automation_runs.sql'),'utf8');await db.query(sql);await db.query(sql);
  for(const file of ['101_process_template_artifacts.sql','102_process_output_retries.sql'])await db.query(readFileSync(path.resolve(__dirname,'../../../../../database/migrations',file),'utf8'));
  await db.query("INSERT INTO companies(id,name) VALUES($1,'Automation'),($2,'Foreign')",[company,otherCompany]);
  for(const [id,tenant] of [[user,company],[sibling,company],[foreign,otherCompany]]) await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role,is_verified) VALUES($1,$2,$3,'fixture','Test','Automation','admin',true)",[id,tenant,`${id}@automation.invalid`]);
});
after(async()=>{await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[user,sibling,foreign]]);await db.query('DELETE FROM companies WHERE id=ANY($1::uuid[])',[[company,otherCompany]]);await db.end();});
async function setup() {
  const proposal:ProcessProposal={name:'Configured wagon process',summary:'Join configured type weights',confirmed:[],questions:[],assumptions:[],
    sources:[{id:'wagons',kind:'folder',name:'Announcements',description:'Received data',fields:['Wagon','TYPE','State']},{id:'catalog',kind:'upload',name:'Weights',description:'Named approved weights',fields:['TYPE','TARA']}],
    steps:[{id:'weighted',label:'Join configured tare',kind:'lookup',source:'wagons',reference:'catalog',leftKey:'TYPE',rightKey:'TYPE',normalization:'exact',columns:[{from:'TARA',into:'TARA'}],unmatched:'error',statusColumn:'match'}],
    views:[{id:'table',name:'Current wagons',source:'weighted',kind:'table',columns:['Wagon','TARA','State']}],
    outputs:[{id:'export',name:'Wagon evidence',source:'weighted',format:'xlsx',columns:[{key:'Wagon',label:'Wagon'},{key:'TARA',label:'Tara'}]}],missingCapabilities:[]};
  const process=await designs.create(company,user);await designs.save(company,user,process.id,0,[],proposal);
  const mapping:SourceMapping={schemaVersion:1,encoding:'utf-8',layout:{kind:'delimited',delimiter:';',header:true,columns:['ID','TYPE','STATE']},fields:[{field:'Wagon',required:true,trim:true,conversion:'text',source:{kind:'column',column:'ID'}},{field:'TYPE',required:true,trim:true,conversion:'text',source:{kind:'column',column:'TYPE'}},{field:'State',required:true,trim:true,conversion:'text',source:{kind:'column',column:'STATE'}}],identity:{fields:['Wagon'],correction:'revision'}};
  const map=await sources.mapping(context(),process.id,{sourceKey:'wagons',definition:mapping});
  const connection=await sources.connection(context(),process.id,{kind:'folder',rootAlias:'fixture',relativePath:'',firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff',identityPolicy:'file-path',timeBasis:'message-received',messageEncoding:'unicode-only'});
  const binding=await sources.binding(context(),process.id,{sourceKey:'wagons',kind:'folder',connectionId:connection.id,mappingId:map.id});
  const catalog=await sources.catalog(context(),process.id,{schemaVersion:1,sourceKey:'catalog',name:'Tare',keyColumn:'TYPE',weights:[{column:'TARA',meaning:'User-confirmed tare',unit:'kg'}],rows:[{TYPE:'A',TARA:29900}]});
  proposal.automation={schemaVersion:1,bindings:[{kind:'receipt',sourceId:'wagons',bindingId:binding.id},{kind:'catalog',sourceId:'catalog',catalogId:catalog.id}],assembly:{mode:'single'}};
  await designs.save(company,user,process.id,1,[],proposal);
  const service=new ProcessesService(undefined,automation.resolve.bind(automation));await service.accept(context(),process.id,{revision:2});
  return {process,proposal,binding,catalog,service,body:{requestKey:randomUUID(),acceptedRevision:3,previousPublicationId:null,activateAfter:'2026-10-01T00:00:00Z'}};
}
test('acceptance never schedules; publication freezes explicit bindings/catalog and idempotently protects CAS',async()=>{
  const f=await setup();assert.equal((await automation.status(context(),f.process.id)).publications.length,0);
  const published=await automation.publish(context(),f.process.id,f.body);assert.equal(published.revision,1);assert.equal(published.bindings.length,2);
  assert.equal((await automation.publish(context(),f.process.id,f.body)).id,published.id);
  await assert.rejects(automation.publish(context(),f.process.id,{...f.body,activateAfter:'2026-10-02T00:00:00Z'}),{status:409});
  await assert.rejects(automation.publish(context(),f.process.id,{...f.body,requestKey:randomUUID(),acceptedRevision:4}),{status:409});
  await assert.rejects(automation.publish(context(),f.process.id,{...f.body,requestKey:randomUUID()}),{status:409});
  for(const ctx of [context(sibling),context(foreign,otherCompany)]) await assert.rejects(automation.publish(ctx,f.process.id,f.body),{status:404});
});
test('unready connections, unanswered rules, foreign dependencies and unconfirmed cutoff prevent publication',async()=>{
  const f=await setup();
  await assert.rejects(automation.publish(context(),f.process.id,{...f.body,activateAfter:'2026-09-01T00:00:00Z'}),{status:400});
  const blocked=new ProcessAutomationService({...readyAdapters,probe:async()=>({state:'needs_connection' as const,message:'Not mounted'})});
  await assert.rejects(blocked.publish(context(),f.process.id,f.body),{status:400});
  const changed=structuredClone(f.proposal);changed.questions=[{id:'q',question:'How are corrections handled?',reason:'Must be confirmed'}];
  assert.ok((await automation.resolve(context(),f.process.id,changed)).issues.length);
  changed.questions=[];changed.automation!.bindings[1]={kind:'catalog',sourceId:'catalog',catalogId:randomUUID()};
  assert.ok((await automation.resolve(context(),f.process.id,changed)).issues.length);
});
test('pause/resume CAS preserves snapshot versions and rejects a stale state change',async()=>{
  const f=await setup(),published=await automation.publish(context(),f.process.id,f.body);
  const paused=await automation.pause(context(),f.process.id,{publicationId:published.id,controlRevision:1,paused:true});assert.equal(paused.paused,true);assert.equal(paused.control_revision,2);
  await assert.rejects(automation.pause(context(),f.process.id,{publicationId:published.id,controlRevision:1,paused:false}),{status:409});
  const resumed=await automation.pause(context(),f.process.id,{publicationId:published.id,controlRevision:2,paused:false});assert.equal(resumed.paused,false);assert.deepEqual(resumed.bindings,published.bindings);
});
async function receipt(process:string,binding:string,rows:Record<string,unknown>[],observed='2026-10-29T10:00:00Z') {
  const id=randomUUID();
  await db.query(`INSERT INTO process_source_receipts(id,process_id,company_id,created_by,binding_id,provider_identity,content_hash,status,envelope,normalized,provenance)
    VALUES($1,$2,$3,$4,$5,$6,$7,'pending',$8::jsonb,$9::jsonb,'[]')`,[id,process,company,user,binding,id,fingerprint({id,rows}),JSON.stringify({receivedAt:observed,attachments:[]}),JSON.stringify(rows)]);
  return id;
}
test('concurrent receipt binding and worker claims create one saved calculation and output intent',async()=>{
  const f=await setup(),p=await automation.publish(context(),f.process.id,f.body);
  const r=await receipt(f.process.id,f.binding.id,[{Wagon:'000123',TYPE:'A',State:'arrived'}]);
  await Promise.all([automation.bindReceipt(context(),f.process.id,p.id,r),automation.bindReceipt(context(),f.process.id,p.id,r)]);
  const claims=await Promise.all([automation.claim(context(),f.process.id,p.id),automation.claim(context(),f.process.id,p.id)]);
  assert.equal(claims.filter(Boolean).length,1);
  const result=await automation.executeClaim(context(),f.process.id,claims.find(Boolean)!);
  assert.equal(result.status,'succeeded');assert.equal(result.results.weighted[0].TARA,29900);assert.equal(result.results.weighted[0].Wagon,'000123');
  await assert.rejects(automation.executeClaim(context(),f.process.id,claims.find(Boolean)!),{status:409});
  const status=await automation.status(context(),f.process.id);assert.equal(status.jobs.length,1);assert.equal(status.outputs.length,1);
  assert.equal(await automation.runOne(context(),f.process.id,p.id),null);
  for(const ctx of [context(sibling),context(foreign,otherCompany)]) {
    await assert.rejects(automation.job(ctx,f.process.id,result.id),{status:404});
    await assert.rejects(automation.retry(ctx,f.process.id,result.id),{status:404});
  }
});
test('expired claims are fenced; a crash after result commit/before queue ack replays saved evidence',async()=>{
  const f=await setup(),p=await automation.publish(context(),f.process.id,f.body);
  await automation.bindReceipt(context(),f.process.id,p.id,await receipt(f.process.id,f.binding.id,[{Wagon:'000124',TYPE:'A',State:'arrived'}]));
  const old=(await automation.claim(context(),f.process.id,p.id))!;
  await db.query("UPDATE process_automation_jobs SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[old.id]);
  const replacement=(await automation.claim(context(),f.process.id,p.id))!;assert.equal(replacement.id,old.id);assert.notEqual(replacement.lease_token,old.lease_token);
  await assert.rejects(automation.executeClaim(context(),f.process.id,old),{status:409});
  await assert.rejects(automation.executeClaim(context(),f.process.id,replacement,{afterCommit:async()=>{throw new Error('queue ack lost');}}),/queue ack lost/);
  assert.equal((await automation.job(context(),f.process.id,old.id)).status,'succeeded');
  assert.equal(await new ProcessAutomationService(readyAdapters).runOne(context(),f.process.id,p.id),null);
  assert.equal((await automation.status(context(),f.process.id)).outputs.length,1);
});
test('pause and membership changes during compute cannot commit results or materialized outputs',async()=>{
  const f=await setup(),p=await automation.publish(context(),f.process.id,f.body);
  await automation.bindReceipt(context(),f.process.id,p.id,await receipt(f.process.id,f.binding.id,[{Wagon:'000125',TYPE:'A',State:'arrived'}]));
  const claimed=(await automation.claim(context(),f.process.id,p.id))!;
  await automation.pause(context(),f.process.id,{publicationId:p.id,controlRevision:1,paused:true});
  await assert.rejects(automation.executeClaim(context(),f.process.id,claimed),{status:409});
  assert.deepEqual((await automation.job(context(),f.process.id,claimed.id)).results,{});
  await automation.pause(context(),f.process.id,{publicationId:p.id,controlRevision:2,paused:false});
  await db.query('UPDATE process_automation_jobs SET retry_after=NULL WHERE id=$1',[claimed.id]);
  const next=(await automation.claim(context(),f.process.id,p.id))!;
  try {
    await assert.rejects(automation.executeClaim(context(),f.process.id,next,{beforeCommit:async()=>{await db.query('UPDATE users SET company_id=NULL WHERE id=$1',[user]);}}),{status:403});
  } finally {await db.query('UPDATE users SET company_id=$2 WHERE id=$1',[user,company]);}
  assert.deepEqual((await automation.job(context(),f.process.id,next.id)).results,{});assert.equal((await automation.status(context(),f.process.id)).outputs.length,0);
});
test('failed retries preserve original pinned catalog inputs; only a new accepted publication reprocesses changed rules',async()=>{
  const f=await setup(),p=await automation.publish(context(),f.process.id,f.body);
  const r=await receipt(f.process.id,f.binding.id,[{Wagon:'000126',TYPE:'Z',State:'arrived'}]);await automation.bindReceipt(context(),f.process.id,p.id,r);
  let result=(await automation.runOne(context(),f.process.id,p.id))!;assert.equal(result.status,'pending');assert.match(result.error!,/No reference match/);
  const original=structuredClone(result.inputs);
  const updated=await sources.catalog(context(),f.process.id,{schemaVersion:1,sourceKey:'catalog',name:'Tare',keyColumn:'TYPE',weights:[{column:'TARA',meaning:'Confirmed tare',unit:'kg'}],rows:[{TYPE:'Z',TARA:31000}]});
  for(let i=0;i<2;i++) {await db.query('UPDATE process_automation_jobs SET retry_after=NULL WHERE id=$1',[result.id]);result=(await automation.runOne(context(),f.process.id,p.id))!;}
  assert.equal(result.status,'quarantined');assert.deepEqual(result.inputs,original);
  const retry=await automation.retry(context(),f.process.id,result.id);assert.deepEqual(retry.inputs,original);assert.equal(retry.publication_id,p.id);
  f.proposal.automation!.bindings[1]={kind:'catalog',sourceId:'catalog',catalogId:updated.id};
  await designs.save(company,user,f.process.id,3,[],f.proposal);await f.service.accept(context(),f.process.id,{revision:4});
  const newer=await automation.publish(context(),f.process.id,{...f.body,requestKey:randomUUID(),acceptedRevision:5,previousPublicationId:p.id});
  await automation.bindReceipt(context(),f.process.id,newer.id,r);
  const corrected=(await automation.runOne(context(),f.process.id,newer.id))!;assert.equal(corrected.status,'succeeded');assert.equal(corrected.results.weighted[0].TARA,31000);
  assert.deepEqual((await automation.job(context(),f.process.id,result.id)).inputs,original);
});
test('invalid lifecycle transitions roll back the entire calculation, all heads and artifact intents',async()=>{
  const f=await setup();f.proposal.automation!.lifecycle={dataset:'weighted',identityColumns:['Wagon'],stateColumn:'State',transitions:[{from:null,to:'arrived'},{from:'arrived',to:'departed'}]};
  await designs.save(company,user,f.process.id,3,[],f.proposal);await f.service.accept(context(),f.process.id,{revision:4});
  const p=await automation.publish(context(),f.process.id,{...f.body,acceptedRevision:5});
  await automation.bindReceipt(context(),f.process.id,p.id,await receipt(f.process.id,f.binding.id,[{Wagon:'0001',TYPE:'A',State:'arrived'},{Wagon:'0002',TYPE:'A',State:'invented'}]));
  const result=(await automation.runOne(context(),f.process.id,p.id))!;assert.equal(result.status,'pending');assert.match(result.error!,/ni potrjen/);assert.deepEqual(result.results,{});
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM process_lifecycle_heads WHERE publication_id=$1',[p.id])).rows[0].count,0);
  assert.equal((await automation.status(context(),f.process.id)).outputs.length,0);
});
async function orders(options:{selection?:'latest-observed'|'as-of-primary';updates?:'replace'|'review'}={}) {
  const proposal:ProcessProposal={name:'Orders and prices',summary:'Correlate by confirmed product code',confirmed:[],assumptions:[],questions:[],
    sources:[{id:'orders',kind:'folder',name:'Order lines',description:'Orders',fields:['Order','SKU','Quantity']},{id:'prices',kind:'folder',name:'Price list',description:'Explicit prices',fields:['SKU','Price']}],
    steps:[{id:'priced',label:'Join price',kind:'lookup',source:'orders',reference:'prices',leftKey:'SKU',rightKey:'SKU',normalization:'exact',columns:[{from:'Price',into:'Price'}],unmatched:'error',statusColumn:'match'},
      {id:'amounts',label:'Amount',kind:'process',source:'priced',operation:{op:'derive',fields:[{into:'Amount',expr:{op:'multiply',args:[{column:'Quantity'},{column:'Price'}]}}]}}],
    views:[{id:'view',name:'Order totals',kind:'table',source:'amounts',columns:['Order','SKU','Amount']}],outputs:[],missingCapabilities:[]};
  const process=await designs.create(company,user);await designs.save(company,user,process.id,0,[],proposal);
  const ids:Record<string,string>={};
  for(const source of proposal.sources) {
    const definition:SourceMapping={schemaVersion:1,encoding:'utf-8',layout:{kind:'delimited',delimiter:';',header:true,columns:source.fields},fields:source.fields.map(field=>({field,required:true,trim:true,conversion:['Quantity','Price'].includes(field)?'number':'text',source:{kind:'column',column:field}})),identity:{fields:['SKU'],correction:'revision'}};
    const mapping=await sources.mapping(context(),process.id,{sourceKey:source.id,definition});
    const connection=await sources.connection(context(),process.id,{kind:'folder',rootAlias:'fixture',relativePath:source.id,firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff',identityPolicy:'file-path',timeBasis:'message-received',messageEncoding:'unicode-only'});
    ids[source.id]=(await sources.binding(context(),process.id,{sourceKey:source.id,kind:'folder',connectionId:connection.id,mappingId:mapping.id})).id;
  }
  proposal.automation={schemaVersion:1,bindings:proposal.sources.map(source=>({kind:'receipt',sourceId:source.id,bindingId:ids[source.id]})),
    assembly:{mode:'correlated',primarySource:'orders',selection:options.selection??'latest-observed',updates:options.updates??'replace',duplicates:'collapse-identical',keys:[{sourceId:'orders',columns:['SKU']},{sourceId:'prices',columns:['SKU']}]}};
  await designs.save(company,user,process.id,1,[],proposal);const service=new ProcessesService(undefined,automation.resolve.bind(automation));await service.accept(context(),process.id,{revision:2});
  const publication=await automation.publish(context(),process.id,{requestKey:randomUUID(),acceptedRevision:3,previousPublicationId:null,activateAfter:'2026-10-01T00:00:00Z'});
  return {process,publication,ids};
}
test('unrelated orders assemble in either delivery order, explicitly dedupe identical rows and never form cartesian joins',async()=>{
  for(const first of ['orders','prices']) {
    const f=await orders(),rows={orders:[{Order:'0001',SKU:'001',Quantity:2},{Order:'0001',SKU:'001',Quantity:2},{Order:'0002',SKU:'001',Quantity:3}],prices:[{SKU:'001',Price:12.5}]};
    const second=first==='orders'?'prices':'orders';
    for(const source of [first,second]) {
      const id=await receipt(f.process.id,f.ids[source],rows[source as keyof typeof rows]);await automation.bindReceipt(context(),f.process.id,f.publication.id,id);
      if(source===first) {assert.equal(await automation.runOne(context(),f.process.id,f.publication.id),null);assert.equal((await automation.status(context(),f.process.id)).jobs[0].status,'waiting');}
    }
    const result=(await automation.runOne(context(),f.process.id,f.publication.id))!;assert.equal(result.status,'succeeded');
    assert.deepEqual(result.results.amounts.map(row=>[row.Order,row.SKU,row.Amount]),[['0001','001',25],['0002','001',37.5]]);
    assert.equal((await automation.status(context(),f.process.id)).jobs.filter(job=>job.status==='succeeded').length,1);
  }
});
test('as-of correlation waits for a matching historical input instead of using future information',async()=>{
  const f=await orders({selection:'as-of-primary'});
  for(const [source,rows,time] of [['prices',[{SKU:'001',Price:99}],'2026-10-30T10:00:00Z'],['orders',[{Order:'0003',SKU:'001',Quantity:2}],'2026-10-29T10:00:00Z']] as const) {
    const r=await receipt(f.process.id,f.ids[source],[...rows],time);await automation.bindReceipt(context(),f.process.id,f.publication.id,r);
  }
  assert.equal(await automation.runOne(context(),f.process.id,f.publication.id),null);
  await automation.bindReceipt(context(),f.process.id,f.publication.id,await receipt(f.process.id,f.ids.prices,[{SKU:'001',Price:12.5}],'2026-10-28T10:00:00Z'));
  const result=(await automation.runOne(context(),f.process.id,f.publication.id))!;assert.equal(result.results.amounts[0].Amount,25);
});
test('record replacement requiring review preserves earlier results until explicit scoped acceptance',async()=>{
  const f=await orders({updates:'review'});
  await automation.bindReceipt(context(),f.process.id,f.publication.id,await receipt(f.process.id,f.ids.orders,[{Order:'0004',SKU:'001',Quantity:2}]));
  await automation.bindReceipt(context(),f.process.id,f.publication.id,await receipt(f.process.id,f.ids.prices,[{SKU:'001',Price:12.5}],'2026-10-28T10:00:00Z'));
  const original=(await automation.runOne(context(),f.process.id,f.publication.id))!;
  const correction=await receipt(f.process.id,f.ids.prices,[{SKU:'001',Price:15}],'2026-10-29T11:00:00Z');
  await automation.bindReceipt(context(),f.process.id,f.publication.id,correction);
  assert.equal((await automation.status(context(),f.process.id)).reviews.length,1);assert.equal(await automation.runOne(context(),f.process.id,f.publication.id),null);
  await automation.review(context(),f.process.id,correction,{publicationId:f.publication.id,action:'accept'});await automation.bindReceipt(context(),f.process.id,f.publication.id,correction);
  const changed=(await automation.runOne(context(),f.process.id,f.publication.id))!;assert.equal(changed.results.amounts[0].Amount,30);
  assert.equal((await automation.job(context(),f.process.id,original.id)).results.amounts[0].Amount,25);
});
test('a newly constructed worker service recovers pending SQL work without an enqueue or open browser',async()=>{
  const f=await setup(),p=await automation.publish(context(),f.process.id,f.body);
  await receipt(f.process.id,f.binding.id,[{Wagon:'000999',TYPE:'A',State:'arrived'}]);
  await new ProcessAutomationService(readyAdapters).sweep();
  const jobs=(await automation.status(context(),f.process.id)).jobs;assert.equal(jobs.length,1);assert.equal(jobs[0].status,'succeeded');
  assert.equal((await automation.job(context(),f.process.id,jobs[0].id)).results.weighted[0].Wagon,'000999');
});
test('pause fences intake cursor/assets as well as computations; resume uses a new publication control version',async()=>{
  const f=await setup(),publication=await automation.publish(context(),f.process.id,f.body),owner={company,user,process:f.process.id};
  const binding=(await processSourceRepository.binding(owner,f.binding.id))!,claim=(await processSourceRepository.claim(owner,binding.id,randomUUID()))!;
  const page={cursor:null,envelopes:[{identity:'fixture-msg',subject:'',body:'',receivedAt:'2026-10-29T00:00:00Z',attachments:[{name:'wagons.txt',bytes:Buffer.from('ID;TYPE;STATE\n000888;A;arrived')}]}]};
  await automation.pause(context(),f.process.id,{publicationId:publication.id,controlRevision:1,paused:true});
  await assert.rejects(processSourceRepository.commit(owner,binding,claim,page,{publicationId:publication.id,controlRevision:1}),{status:409});
  assert.equal((await automation.status(context(),f.process.id)).receipts.length,0);
  await processSourceRepository.failed(owner,binding.id,claim,'inaccessible','Paused fixture',1,false);
  await db.query('UPDATE process_source_checkpoints SET retry_after=NULL WHERE binding_id=$1',[binding.id]);
  const resumed=await automation.pause(context(),f.process.id,{publicationId:publication.id,controlRevision:2,paused:false});
  const current=(await processSourceRepository.claim(owner,binding.id,randomUUID()))!;
  assert.equal(await processSourceRepository.commit(owner,binding,current,page,{publicationId:publication.id,controlRevision:resumed.control_revision}),1);
  const received=(await automation.status(context(),f.process.id)).receipts[0];await automation.bindReceipt(context(),f.process.id,publication.id,received.id);
  assert.equal((await automation.runOne(context(),f.process.id,publication.id))!.results.weighted[0].Wagon,'000888');
});

test('committed receipt/catalog calculation reconciles one original-template output across worker restart and retries',async()=>{
  const f=await setup(),original=await xlsxFixture(),[asset]=await processAssetsService.upload(context(),f.process.id,[{name:'Original.xlsx',bytes:original}]);
  const definition=baseMap(original);definition.assetId=asset.id;definition.fields=[{destination:{kind:'field',id:'xlsx:rId1:A2'},input:{kind:'dataset',dataset:'weighted',row:0,expression:{column:'Wagon'}},format:{type:'text',required:true}},{destination:{kind:'field',id:'xlsx:rId1:B2'},input:{kind:'dataset',dataset:'weighted',row:0,expression:{column:'TARA'}},format:{type:'number',required:true,fromUnit:'kg',toUnit:'t',decimals:3,rounding:'half-up'}}];
  const map=await processTemplatesService.create(context(),f.process.id,definition);
  await processTemplatesService.preview(context(),f.process.id,map.id,{revision:3,inputs:{wagons:[{Wagon:'000111',TYPE:'A',State:'arrived'}]},catalogs:{catalog:f.catalog.id}});await processTemplatesService.approve(context(),f.process.id,map.id,{fingerprint:map.fingerprint});
  f.proposal.outputs=[{id:'original',name:'Original evidence',source:'weighted',format:'template',templateMapId:map.id,columns:[]}];await designs.save(company,user,f.process.id,3,[],f.proposal);await f.service.accept(context(),f.process.id,{revision:4});
  const publication=await automation.publish(context(),f.process.id,{...f.body,acceptedRevision:5}),received=await receipt(f.process.id,f.binding.id,[{Wagon:'000777',TYPE:'A',State:'arrived'}]);await automation.bindReceipt(context(),f.process.id,publication.id,received);
  const job=(await automation.runOne(context(),f.process.id,publication.id))!;assert.equal(job.status,'succeeded');assert.equal((await automation.status(context(),f.process.id)).outputs[0].status,'pending');
  await new ProcessAutomationService(readyAdapters).sweep();let outputs=(await automation.status(context(),f.process.id)).outputs;assert.equal(outputs[0].status,'succeeded');assert.equal(outputs.length,1);
  const bytes=await processAssetsService.download(context(),f.process.id,outputs[0].asset_id!);const sheet=readOfficePackage(bytes.original).parts.get('xl/worksheets/sheet1.xml')!.toString();assert.match(sheet,/000777/);assert.match(sheet,/29\.900/);
  const before=outputs[0].asset_id;await automation.retry(context(),f.process.id,job.id);await processArtifactsService.reconcile(context(),f.process.id,publication.id);outputs=(await automation.status(context(),f.process.id)).outputs;assert.equal(outputs[0].asset_id,before);
  assert.equal((await automation.job(context(),f.process.id,job.id)).results.weighted[0].TARA,29900);
  // A pause between rendering bytes and commit fences materialization.
  const owner={company,user,process:f.process.id},reservation=await processTemplateRepository.reserve(owner,'paused-output',map.id,'job',job.id,'original',false,{publicationControlRevision:1});
  await automation.pause(context(),f.process.id,{publicationId:publication.id,controlRevision:1,paused:true});
  assert.equal((await processArtifactsService.render(context(),f.process.id,{kind:'job',snapshotId:job.id,outputId:'original',mapId:map.id})).asset_id,before);
  await assert.rejects(processTemplateRepository.complete(owner,reservation.render.id,reservation.token!,{name:'fenced.xlsx',bytes:bytes.original,hash:bytes.content_hash,mediaType:bytes.media_type}),{status:409});
  assert.equal((await processArtifactsService.list(context(),f.process.id)).find(render=>render.id===reservation.render.id)?.asset_id,null);
});

test('document failures exhaust bounded output retries without changing the successful calculation or its snapshot',async()=>{
  const f=await setup(),original=await pdfFixture(),[asset]=await processAssetsService.upload(context(),f.process.id,[{name:'Original.pdf',bytes:original}]),definition=baseMap(original,'pdf');definition.assetId=asset.id;
  definition.fields=[{destination:{kind:'field',id:'pdf:Client'},input:{kind:'dataset',dataset:'weighted',row:0,expression:{column:'Wagon'}},format:{type:'text',required:true}}];
  const map=await processTemplatesService.create(context(),f.process.id,definition);await processTemplatesService.preview(context(),f.process.id,map.id,{revision:3,inputs:{wagons:[{Wagon:'000123',TYPE:'A',State:'arrived'}]},catalogs:{catalog:f.catalog.id}});await processTemplatesService.approve(context(),f.process.id,map.id,{fingerprint:map.fingerprint});
  f.proposal.outputs=[{id:'form',name:'Canonical form',source:'weighted',format:'template',templateMapId:map.id,columns:[]}];await designs.save(company,user,f.process.id,3,[],f.proposal);await f.service.accept(context(),f.process.id,{revision:4});const publication=await automation.publish(context(),f.process.id,{...f.body,acceptedRevision:5});
  const received=await receipt(f.process.id,f.binding.id,[{Wagon:'🧪',TYPE:'A',State:'arrived'}]);await automation.bindReceipt(context(),f.process.id,publication.id,received);const job=(await automation.runOne(context(),f.process.id,publication.id))!;assert.equal(job.status,'succeeded');
  for(let attempt=1;attempt<=3;attempt++) {await db.query('UPDATE process_artifact_intents SET next_attempt_at=NULL WHERE job_id=$1',[job.id]);await processArtifactsService.reconcile(context(),f.process.id,publication.id);const output=(await db.query<{status:string;attempts:number;asset_id:string|null}>('SELECT status,attempts,asset_id FROM process_artifact_intents WHERE job_id=$1',[job.id])).rows[0];assert.equal(output.status,'failed');assert.equal(output.attempts,attempt);assert.equal(output.asset_id,null);}
  await processArtifactsService.reconcile(context(),f.process.id,publication.id);assert.equal((await db.query('SELECT attempts FROM process_artifact_intents WHERE job_id=$1',[job.id])).rows[0].attempts,3);
  await automation.retry(context(),f.process.id,job.id);await processArtifactsService.reconcile(context(),f.process.id,publication.id);assert.equal((await db.query('SELECT attempts FROM process_artifact_intents WHERE job_id=$1',[job.id])).rows[0].attempts,1);
  const unchanged=await automation.job(context(),f.process.id,job.id);assert.equal(unchanged.status,'succeeded');assert.equal(unchanged.attempts,1);assert.equal(unchanged.results.weighted[0].Wagon,'🧪');assert.ok((await processAssetsService.download(context(),f.process.id,asset.id)).original.equals(original));
});
