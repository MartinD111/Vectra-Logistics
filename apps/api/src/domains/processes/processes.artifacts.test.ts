import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'crypto';
import {readFileSync} from 'fs';
import path from 'path';
import {db} from '../../core/db';
import {buildRequestContext} from '../../core/auth/request-context';
import {processesRepository as designs} from './processes.repository';
import {ProcessesService} from './processes.service';
import {processAssetsService as assets} from './processes.assets';
import {processTemplatesService as templates} from './processes.templates';
import {processArtifactsService as artifacts} from './processes.artifacts';
import {processTemplateRepository} from './processes.templates.repository';
import {xlsxFixture,baseMap} from './processes.template-fixtures';
import type {ProcessProposal} from './processes.contract';
const company=randomUUID(),otherCompany=randomUUID(),user=randomUUID(),sibling=randomUUID(),foreign=randomUUID();
const ctx=(person=user,tenant=company)=>buildRequestContext({id:person,company_id:tenant,role:'admin',is_verified:true},randomUUID());
const service=new ProcessesService();
before(async()=>{
  const url=new URL(process.env.DATABASE_URL??'postgres://invalid');assert.equal(url.pathname,'/vectra_test');assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
  const sql=readFileSync(path.resolve(__dirname,'../../../../../database/migrations/101_process_template_artifacts.sql'),'utf8');await db.query(sql);await db.query(sql);
  const next=readFileSync(path.resolve(__dirname,'../../../../../database/migrations/102_process_output_retries.sql'),'utf8');await db.query(next);await db.query(next);
  await db.query("INSERT INTO companies(id,name) VALUES($1,'Artifacts'),($2,'Foreign artifacts')",[company,otherCompany]);
  for(const [id,tenant]of[[user,company],[sibling,company],[foreign,otherCompany]])await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role,is_verified) VALUES($1,$2,$3,'fixture','Test','Artifact','admin',true)",[id,tenant,`${id}@artifacts.invalid`]);
});
after(async()=>{await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[user,sibling,foreign]]);await db.query('DELETE FROM companies WHERE id=ANY($1::uuid[])',[[company,otherCompany]]);await db.end();});
async function setup() {
  const proposal:ProcessProposal={name:'Private evidence',summary:'Explicit process for document fixtures',confirmed:[],questions:[],assumptions:[],missingCapabilities:[],sources:[{id:'data',name:'Rows',kind:'upload',description:'Confirmed rows',fields:['code','weight']}],steps:[],views:[{id:'table',name:'Rows',kind:'table',source:'data',columns:['code','weight']}],outputs:[{id:'evidence',name:'Evidence',source:'data',format:'xlsx',columns:[{key:'code',label:'Code'},{key:'weight',label:'Weight'}]}]};
  const process=await designs.create(company,user);await designs.save(company,user,process.id,0,[],proposal);await service.accept(ctx(),process.id,{revision:1});
  const run=await service.run(ctx(),process.id,{requestKey:randomUUID(),acceptedRevision:2,inputs:{data:[{code:'000123',weight:58500}]}});
  const original=await xlsxFixture(),[asset]=await assets.upload(ctx(),process.id,[{name:'Original.xlsx',bytes:original}]);
  const definition=baseMap(original);definition.assetId=asset.id;definition.fields=[{destination:{kind:'field',id:'xlsx:rId1:A2'},input:{kind:'dataset',dataset:'data',row:0,expression:{column:'code'}},format:{type:'text',required:true}},{destination:{kind:'field',id:'xlsx:rId1:B2'},input:{kind:'dataset',dataset:'data',row:0,expression:{column:'weight'}},format:{type:'number',required:true,fromUnit:'kg',toUnit:'t',decimals:3,rounding:'half-up'}}];
  return {process,run,proposal,original,asset,definition};
}
test('template maps validate inspected fields, exact original hash and declared inputs; preview precedes approval',async()=>{
  const f=await setup();
  for(const definition of [{...f.definition,assetHash:'a'.repeat(64)},{...f.definition,fields:[{...f.definition.fields[0],destination:{kind:'field',id:'xlsx:invented:A2'}}]},{...f.definition,fields:[{...f.definition.fields[0],input:{kind:'dataset',dataset:'data',row:0,expression:{column:'Invented'}}}]}])await assert.rejects(templates.create(ctx(),f.process.id,definition));
  const map=await templates.create(ctx(),f.process.id,f.definition);assert.equal(map.approved_at,null);
  await assert.rejects(templates.approve(ctx(),f.process.id,map.id,{fingerprint:map.fingerprint}),{status:409});
  await assert.rejects(templates.require({company,user,process:f.process.id},map.id),{status:400});
  const preview=await artifacts.render(ctx(),f.process.id,{kind:'run',snapshotId:f.run.id,outputId:'evidence',mapId:map.id,preview:true});assert.equal(preview.status,'ready');assert.ok(preview.asset_id);
  assert.equal((await assets.download(ctx(),f.process.id,preview.asset_id!)).purpose,'preview');
  await assert.rejects(templates.inspect(ctx(),f.process.id,preview.asset_id!),{status:400});
  const approved=await templates.approve(ctx(),f.process.id,map.id,{fingerprint:map.fingerprint});assert.ok(approved.approved_at);
  const original=await assets.download(ctx(),f.process.id,f.asset.id);assert.ok(original.original.equals(f.original));
});
test('concurrent render and restart/retry expose one logical private artifact; expired lease recovers atomically',async()=>{
  const f=await setup(),input={kind:'run',snapshotId:f.run.id,outputId:'evidence'};
  const attempts=await Promise.all([artifacts.render(ctx(),f.process.id,input),artifacts.render(ctx(),f.process.id,input)]);assert.equal(attempts[0].id,attempts[1].id);
  const ready=await artifacts.render(ctx(),f.process.id,input);assert.equal(ready.status,'ready');const bytes=await assets.download(ctx(),f.process.id,ready.asset_id!);assert.ok(bytes.original.length>100);
  assert.equal((await artifacts.list(ctx(),f.process.id)).length,1);
  // Simulate a worker crash before finalization; bytes and ready metadata share one transaction.
  const reservation=await processTemplateRepository.reserve({company,user,process:f.process.id},'crash',null,'run',f.run.id,'evidence',false,{test:true});assert.ok(reservation.token);
  await db.query("UPDATE process_document_renders SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[reservation.render.id]);
  const recovered=await processTemplateRepository.reserve({company,user,process:f.process.id},'crash',null,'run',f.run.id,'evidence',false,{test:true});assert.ok(recovered.token);assert.notEqual(recovered.token,reservation.token);
  await assert.rejects(processTemplateRepository.complete({company,user,process:f.process.id},reservation.render.id,reservation.token!,{name:'stale.xlsx',bytes:Buffer.from('stale'),hash:'a'.repeat(64),mediaType:'application/zip'}),{status:409});
  for(const context of [ctx(sibling),ctx(foreign,otherCompany)]) {await assert.rejects(assets.download(context,f.process.id,ready.asset_id!),{status:404});await assert.rejects(artifacts.render(context,f.process.id,input),{status:404});await assert.rejects(templates.list(context,f.process.id),{status:404});}
});
test('approved maps pin output version; failed document output leaves saved calculation intact and retries missing only',async()=>{
  const f=await setup(),map=await templates.create(ctx(),f.process.id,f.definition);await artifacts.render(ctx(),f.process.id,{kind:'run',snapshotId:f.run.id,outputId:'evidence',mapId:map.id,preview:true});await templates.approve(ctx(),f.process.id,map.id,{fingerprint:map.fingerprint});
  const proposal=structuredClone(f.proposal);proposal.outputs=[{id:'evidence',name:'Original evidence',source:'data',format:'template',templateMapId:map.id,columns:[]}];await designs.save(company,user,f.process.id,2,[],proposal);await service.accept(ctx(),f.process.id,{revision:3});
  const run=await service.run(ctx(),f.process.id,{requestKey:randomUUID(),acceptedRevision:4,inputs:{data:[{code:'0007',weight:58500}]}});assert.equal(run.status,'succeeded');
  const input={kind:'run',snapshotId:run.id,outputId:'evidence',mapId:map.id},render=await artifacts.render(ctx(),f.process.id,input);assert.equal(render.status,'ready');assert.equal((await artifacts.render(ctx(),f.process.id,input)).asset_id,render.asset_id);
  await assert.rejects(artifacts.render(ctx(),f.process.id,{...input,mapId:undefined}),{status:400});
  const bad=await service.run(ctx(),f.process.id,{requestKey:randomUUID(),acceptedRevision:4,inputs:{data:[{code:'0008',weight:'not numeric'}]}});assert.equal(bad.status,'succeeded');
  await assert.rejects(artifacts.render(ctx(),f.process.id,{...input,snapshotId:bad.id}),/število/);assert.equal((await artifacts.list(ctx(),f.process.id)).filter(item=>item.status==='failed').length,1);
  assert.equal((await service.runs(ctx(),f.process.id)).find(saved=>saved.id===bad.id)?.status,'succeeded');
});

test('a first unpublished template preview uses explicit data and current draft CAS without accepting or activating sources',async()=>{
  const f=await setup(),map=await templates.create(ctx(),f.process.id,f.definition);
  const proposed=structuredClone(f.proposal);proposed.sources[0].kind='folder';proposed.questions=[{id:'rule',question:'Katera mapa in obseg?',reason:'Še ni potrjeno.'}];
  await designs.save(company,user,f.process.id,2,[],proposed);
  const body={revision:3,inputs:{data:[{code:'000321',weight:58500}]},catalogs:{}};
  const [a,b]=await Promise.all([templates.preview(ctx(),f.process.id,map.id,body),templates.preview(ctx(),f.process.id,map.id,body)]);assert.equal(a.id,b.id);assert.equal(a.asset_id,b.asset_id);
  assert.ok((await templates.approve(ctx(),f.process.id,map.id,{fingerprint:map.fingerprint})).approved_at);
  const current=(await designs.get(company,user,f.process.id))!;assert.equal(current.accepted_revision,2);assert.equal(current.revision,3);assert.equal(current.proposal!.questions.length,1);
  assert.equal((await db.query('SELECT id FROM process_publications WHERE process_id=$1',[f.process.id])).rowCount,0);
  await assert.rejects(templates.preview(ctx(),f.process.id,map.id,{...body,revision:2}),{status:409});
  for(const context of [ctx(sibling),ctx(foreign,otherCompany)])await assert.rejects(templates.preview(context,f.process.id,map.id,body),{status:404});
});
