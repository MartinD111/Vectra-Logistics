import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import { db } from '../../core/db';
import { buildRequestContext } from '../../core/auth/request-context';
import { processesRepository as repository } from './processes.repository';
import { processSourcesService as sources } from './processes.sources';
import { SourceMappingSchema, ConnectionSchema, versionedProposal, type ProcessProposal, type SourceMapping } from './processes.contract';
import { processAssetsService as assets } from './processes.assets';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import router from './processes.routes';
import { errorHandler } from '../../core/errors/errorHandler';
import { ProcessesService } from './processes.service';

const company = randomUUID(), other = randomUUID(), user = randomUUID(), sibling = randomUUID(), foreign = randomUUID();
const ctx = (tenant = company, person = user) => buildRequestContext({ id:person,company_id:tenant,role:'shipper',is_verified:true },randomUUID());
const mapping = (): SourceMapping => ({ schemaVersion:1,encoding:'utf-8',layout:{kind:'delimited',delimiter:';',header:true,columns:['WAGON','TYPE']},
  fields:[{field:'Wagon',required:true,trim:true,conversion:'text',source:{kind:'column',column:'WAGON'}}],identity:{fields:['Wagon'],correction:'review'} });
const proposal = (): ProcessProposal => ({ name:'Process',summary:'Explicit sources',confirmed:[],assumptions:[],questions:[],
  sources:[{id:'wagons',name:'Mail',description:'Confirmed example',kind:'outlook',fields:['Wagon']},{id:'catalog',name:'Catalog',description:'Configured weights',kind:'upload',fields:['TYPE','TARA']}],
  steps:[],views:[{id:'table',name:'Rows',source:'wagons',kind:'table',columns:['Wagon']}],outputs:[],missingCapabilities:[] });
const migration = (number: string) => readFileSync(path.resolve(__dirname,`../../../../../database/migrations/${number}`),'utf8');
let id: string, siblingId: string;
before(async () => {
  const url = new URL(process.env.DATABASE_URL ?? 'postgres://invalid');
  assert.equal(url.pathname,'/vectra_test'); assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
  await db.query(migration('098_process_sources_and_assets.sql'));
  await db.query(migration('098_process_sources_and_assets.sql'));
  await db.query("INSERT INTO companies(id,name) VALUES($1,'Sources'),($2,'Other')",[company,other]);
  for (const [person,tenant] of [[user,company],[sibling,company],[foreign,other]]) await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role,is_verified) VALUES($1,$2,$3,'fixture','Test','Sources','shipper',true)",[person,tenant,`${person}@source.invalid`]);
  id = (await repository.create(company,user)).id;
  siblingId = (await repository.create(company,sibling)).id;
  await repository.save(company,user,id,0,[],proposal());
  await repository.save(company,sibling,siblingId,0,[],proposal());
});
after(async () => {
  await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[user,sibling,foreign]]);
  await db.query('DELETE FROM companies WHERE id=ANY($1::uuid[])',[[company,other]]);
  await db.end();
});
test('098 upgrades a seeded 097-only schema twice without rewriting historical definitions or runs', async () => {
  const client = await db.connect(), schema = `process_upgrade_${randomUUID().replaceAll('-','')}`;
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}, public`);
    await client.query('CREATE TABLE companies(id UUID PRIMARY KEY); CREATE TABLE users(id UUID PRIMARY KEY)');
    await client.query(migration('097_ai_process_designs.sql'));
    await client.query('INSERT INTO companies VALUES($1);',[company]); await client.query('INSERT INTO users VALUES($1)',[user]);
    const p = randomUUID(), r = randomUUID();
    await client.query("INSERT INTO process_designs(id,company_id,created_by,accepted,accepted_revision) VALUES($1,$2,$3,$4,2)",[p,company,user,proposal()]);
    await client.query("INSERT INTO process_design_runs(id,process_id,company_id,created_by,accepted_revision,request_key,fingerprint,status,definition,inputs,results) VALUES($1,$2,$3,$4,2,$5,'original','succeeded',$6,'{}','{}')",[r,p,company,user,randomUUID(),proposal()]);
    await client.query(migration('098_process_sources_and_assets.sql')); await client.query(migration('098_process_sources_and_assets.sql'));
    const saved = await client.query('SELECT definition,catalog_versions FROM process_design_runs WHERE id=$1',[r]);
    assert.deepEqual(saved.rows[0],{definition:proposal(),catalog_versions:{}});
    const accepted = await client.query('SELECT accepted FROM process_designs WHERE id=$1',[p]); assert.deepEqual(accepted.rows[0].accepted,proposal());
  } finally { await client.query('SET search_path TO public'); await client.query(`DROP SCHEMA ${schema} CASCADE`); client.release(); }
});
test('mapping revisions are serialized, immutable and owner/process scoped', async () => {
  const results = await Promise.all([sources.mapping(ctx(),id,{sourceKey:'wagons',definition:mapping()}),sources.mapping(ctx(),id,{sourceKey:'wagons',definition:{...mapping(),encoding:'windows-1250'}})]);
  assert.equal(new Set(results.map(row=>row.revision)).size,2);
  assert.deepEqual((await sources.setup(ctx(),id)).mappings.find(row=>row.id===results[0].id)?.definition,mapping());
  for (const context of [ctx(company,sibling),ctx(other,foreign)]) await assert.rejects(sources.mapping(context,id,{sourceKey:'wagons',definition:mapping()}),{status:404});
  await assert.rejects(sources.mapping(ctx(),id,{sourceKey:'missing',definition:mapping()}),{status:400});
});
test('connections and mappings cannot cross creator, company, process, adapter or source', async () => {
  const definition = {kind:'outlook',mailbox:'test@example.invalid',folder:'inbox',firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff'};
  const connection = await sources.connection(ctx(),id,definition), map = await sources.mapping(ctx(),id,{sourceKey:'wagons',definition:mapping()});
  const foreignConnection = await sources.connection(ctx(company,sibling),siblingId,definition);
  assert.equal(connection.status,'needs_connection');
  assert.equal((await sources.binding(ctx(),id,{sourceKey:'wagons',kind:'outlook',connectionId:connection.id,mappingId:map.id})).connection_id,connection.id);
  await assert.rejects(sources.binding(ctx(),id,{sourceKey:'wagons',kind:'outlook',connectionId:foreignConnection.id,mappingId:map.id}),{status:404});
  await assert.rejects(db.query("INSERT INTO process_source_bindings(process_id,company_id,created_by,source_key,kind,connection_id,mapping_id) VALUES($1,$2,$3,'wagons','outlook',$4,$5)",[id,company,user,foreignConnection.id,map.id]),{code:'23503'});
  await assert.rejects(sources.setup(ctx(company,sibling),id),{status:404});
  assert.deepEqual((await db.query('SELECT * FROM process_source_receipts WHERE process_id=$1',[id])).rows,[]);
});
test('source contracts reject executable selectors, duplicate fields and filesystem escape configuration', () => {
  assert.equal(SourceMappingSchema.safeParse({...mapping(),code:'eval(1)'}).success,false);
  assert.equal(SourceMappingSchema.safeParse({...mapping(),fields:[...mapping().fields,...mapping().fields]}).success,false);
  assert.equal(SourceMappingSchema.safeParse({...mapping(),fields:[{...mapping().fields[0],source:{kind:'regex',expression:'.*'}}]}).success,false);
  for (const relativePath of ['../secret','C:\\Users\\secret','/etc/passwd','\\server\\share']) assert.equal(ConnectionSchema.safeParse({kind:'folder',rootAlias:'inbox',relativePath,firstSyncAfter:'2026-10-01T00:00:00Z',backfill:'since-cutoff'}).success,false);
  assert.deepEqual(versionedProposal(proposal()),{schemaVersion:1,definition:proposal()});
  assert.ok(!('schemaVersion' in proposal()));
});
test('original bytes and previews stay private across companies, creators and processes, including HTTP downloads', async () => {
  const bytes = Buffer.from('WAGON;TYPE\r\n000123;A\r\n');
  const [asset] = await assets.upload(ctx(),id,[{name:'original.txt',bytes}]);
  assert.equal((await assets.download(ctx(),id,asset.id)).original.equals(bytes),true);
  const map = await sources.mapping(ctx(),id,{sourceKey:'wagons',definition:mapping()});
  const preview = await assets.preview(ctx(),id,{mappingId:map.id,assetId:asset.id,messageIdentity:'msg-001',subject:'',body:'',receivedAt:'2026-10-29T00:00:00Z'});
  assert.deepEqual(preview.rows,[{Wagon:'000123'}]);
  assert.equal(preview.provenance[0].row,2);
  for (const context of [ctx(company,sibling),ctx(other,foreign)]) await assert.rejects(assets.download(context,id,asset.id),{status:404});
  await assert.rejects(assets.download(ctx(company,sibling),siblingId,asset.id),{status:404});
  process.env.JWT_SECRET='private-assets-fixture-only';
  const app = express();app.use(express.json());app.use('/processes',router);app.use(errorHandler);
  const server = app.listen(0);await new Promise<void>(resolve=>server.on('listening',resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/processes/${id}/assets/${asset.id}`;
  const token = (person: string) => jwt.sign({id:person},process.env.JWT_SECRET!,{algorithm:'HS256'});
  try {
    assert.equal((await fetch(url)).status,401);
    for (const person of [sibling,foreign]) assert.equal((await fetch(url,{headers:{Authorization:`Bearer ${token(person)}`}})).status,404);
    const response = await fetch(url,{headers:{Authorization:`Bearer ${token(user)}`}});
    assert.equal(response.status,200);assert.equal(response.headers.get('x-content-type-options'),'nosniff');
    assert.match(response.headers.get('cache-control')!,/no-store/);
    assert.equal(Buffer.from(await response.arrayBuffer()).equals(bytes),true);
    const payload = new FormData();payload.append('files',new Blob([bytes]),'uploaded.txt');
    const uploaded = await fetch(url.slice(0,url.lastIndexOf('/')),{method:'POST',headers:{Authorization:`Bearer ${token(user)}`},body:payload});
    assert.equal(uploaded.status,201);
    const metadata = await uploaded.json() as {assets:{id:string;original?:string}[]};
    assert.equal(metadata.assets[0].original,undefined);
  } finally { await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve())); }
});
test('catalog versions pin explicit named weights and units; edits never change earlier run/retry snapshots', async () => {
  const p = proposal();p.sources[0].kind='upload';p.sources[0].fields=['Wagon','TYPE'];
  p.steps=[{id:'weighted',label:'Configured weight',kind:'lookup',source:'wagons',reference:'catalog',leftKey:'TYPE',rightKey:'TYPE',normalization:'exact',columns:[{from:'TARA',into:'TARA'}],unmatched:'error',statusColumn:'match'}];
  p.views=[{id:'table',name:'Weights',source:'weighted',kind:'table',columns:['Wagon','TARA']}];
  const process = await repository.create(company,user);await repository.save(company,user,process.id,0,[],p);
  const service = new ProcessesService();await service.accept(ctx(),process.id,{revision:1});
  const definition = {schemaVersion:1,sourceKey:'catalog',name:'Company weights',keyColumn:'TYPE',weights:[{column:'TARA',meaning:'Confirmed tare weight',unit:'kg'}],rows:[{TYPE:'A',TARA:'29,9'}]};
  const first = await sources.catalog(ctx(),process.id,definition);
  const body = {requestKey:randomUUID(),acceptedRevision:2,inputs:{wagons:[{Wagon:'000007',TYPE:'A'}]},catalogs:{catalog:first.id}};
  const old = await service.run(ctx(),process.id,body);assert.equal(old.results.weighted[0].TARA,29.9);
  const second = await sources.catalog(ctx(),process.id,{...definition,rows:[{TYPE:'A',TARA:500}]});
  assert.equal(second.revision,2);assert.notEqual(second.id,first.id);
  const latest = await service.run(ctx(),process.id,{...body,requestKey:randomUUID(),catalogs:{catalog:second.id}});
  assert.equal(latest.results.weighted[0].TARA,500);
  const replay = await service.run(ctx(),process.id,body);assert.equal(replay.id,old.id);assert.equal(replay.results.weighted[0].TARA,29.9);
  assert.deepEqual(replay.catalog_versions?.catalog,{id:first.id,revision:1,keyColumn:'TYPE',weights:definition.weights});
  await assert.rejects(service.run(ctx(),process.id,{...body,catalogs:{catalog:second.id}}),{status:409});
  const missingType = await service.run(ctx(),process.id,{...body,requestKey:randomUUID(),inputs:{wagons:[{Wagon:'000008',TYPE:'UNKNOWN'}]}});
  assert.equal(missingType.status,'failed');assert.match(missingType.error!,/No reference match/);
  for (const bad of [{...definition,weights:[{column:'TARA',meaning:'Weight'}]}, {...definition,rows:[{TYPE:'A',TARA:1},{TYPE:'A',TARA:2}]},{...definition,rows:[{TARA:1}]},{...definition,rows:[{TYPE:'A',TARA:null}]}]) await assert.rejects(sources.catalog(ctx(),process.id,bad),{status:400});
  await assert.rejects(service.run(ctx(company,sibling),siblingId,{...body,requestKey:randomUUID()}),{status:404});
});
test('unrelated orders use the same immutable catalog contract and row lookup without rail assumptions', async () => {
  const p = proposal();p.sources=[{id:'orders',kind:'upload',name:'Orders',description:'Orders by item',fields:['Order','SKU']},{id:'catalog',kind:'upload',name:'Item weights',description:'Maintained product weights',fields:['SKU','ItemMass']}];
  p.steps=[{id:'joined',label:'Item weight',kind:'lookup',source:'orders',reference:'catalog',leftKey:'SKU',rightKey:'SKU',normalization:'exact',columns:[{from:'ItemMass',into:'ItemMass'}],unmatched:'error',statusColumn:'match'}];
  p.views=[{id:'table',name:'Orders',source:'joined',kind:'table',columns:['Order','ItemMass']}];
  const process = await repository.create(company,user);await repository.save(company,user,process.id,0,[],p);
  const service = new ProcessesService();await service.accept(ctx(),process.id,{revision:1});
  const catalog = await sources.catalog(ctx(),process.id,{schemaVersion:1,sourceKey:'catalog',name:'Items',keyColumn:'SKU',weights:[{column:'ItemMass',meaning:'Net item mass',unit:'g'}],rows:[{SKU:'001',ItemMass:125}]});
  const run = await service.run(ctx(),process.id,{requestKey:randomUUID(),acceptedRevision:2,inputs:{orders:[{Order:'0003',SKU:'001'}]},catalogs:{catalog:catalog.id}});
  assert.equal(run.status,'succeeded');assert.deepEqual(run.results.joined,[{Order:'0003',SKU:'001',ItemMass:125,match:'matched'}]);
});
