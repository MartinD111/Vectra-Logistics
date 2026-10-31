// Explicit disposable browser QA harness. Never starts against an operational DB.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(path.join(root,'apps/api/package.json'));
const dotenv=require('dotenv');Object.assign(process.env,dotenv.parse(readFileSync(path.join(root,'.env.test.local'))));
const url=new URL(process.env.DATABASE_URL??'postgres://invalid');if(url.pathname!=='/vectra_test'||!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Only isolated vectra_test is permitted.');
const express=require('express'),cors=require('cors'),{db}=require('./dist/core/db');
const {createProcessFixture}=require('./dist/domains/processes/testing/processes.e2e-fixture');
const {workspacesService}=require('./dist/domains/workspaces/workspaces.service');
const {processesService}=require('./dist/domains/processes/processes.service');
const {processAutomationService}=require('./dist/domains/processes/processes.automation');
const {processAutomationRepository}=require('./dist/domains/processes/processes.automation.repository');
const {processSourceAdapters}=require('./dist/domains/processes/processes.intake');
const {processArtifactsService}=require('./dist/domains/processes/processes.artifacts');
const {errorHandler}=require('./dist/core/errors/errorHandler');
const fixture=await createProcessFixture();process.env.PROCESS_MSG_ROOTS=JSON.stringify(fixture.roots);
const workspace=await workspacesService.createDefaultWorkspace(fixture.company,'Process QA synthetic',fixture.user);
// Fixture-only deterministic author. Product code still uses its configured provider.
Object.defineProperty(processesService,'complete',{value:async()=>({text:JSON.stringify(fixture.proposal),provider:'openai',model:'deterministic-browser-fixture'})});
const app=express();app.use(cors({origin:'http://127.0.0.1:3011'}));app.use(express.json({limit:'4mb'}));
app.use('/api/auth',require('./dist/routes/authRoutes').default);
app.use('/api/v1/workspaces',require('./dist/domains/workspaces/workspaces.routes').default);
app.use('/api/v1/processes',require('./dist/domains/processes/processes.routes').default);
app.use(errorHandler);
const server=app.listen(8085,'127.0.0.1');let active=null;
const owner={company:fixture.company,user:fixture.user,process:fixture.process};
async function tick(){
  const publication=await processAutomationRepository.active(owner);if(!publication||publication.paused)return;
  for(const binding of publication.bindings)if(binding.kind==='receipt')await processSourceAdapters.poll(fixture.ctx,fixture.process,binding.binding.id,{publicationId:publication.id,controlRevision:publication.control_revision});
  for(const receipt of await processAutomationRepository.pendingReceipts(owner,publication))await processAutomationService.bindReceipt(fixture.ctx,fixture.process,publication.id,receipt.id);
  await processAutomationService.runOne(fixture.ctx,fixture.process,publication.id);await processArtifactsService.reconcile(fixture.ctx,fixture.process,publication.id);
}
const interval=setInterval(()=>{if(!active)active=tick().catch(()=>console.error('Owned synthetic fixture tick needs attention.')).finally(()=>{active=null;});},2000);
console.log(JSON.stringify({kind:'ISOLATED SYNTHETIC BROWSER FIXTURE',url:`http://127.0.0.1:3011/w/${workspace.slug}/pipeline`,email:fixture.email,password:fixture.password,process:fixture.process}));
let stopping=false;async function stop(){if(stopping)return;stopping=true;clearInterval(interval);await active;await new Promise(resolve=>server.close(resolve));await fixture.cleanup();await db.end();process.stdin.pause();process.stdin.unref?.();console.log('Owned synthetic fixture cleaned.');process.exitCode=0;}
process.on('SIGINT',()=>void stop());process.on('SIGTERM',()=>void stop());
process.stdin.setEncoding('utf8');process.stdin.on('data',text=>{if(text.trim()==='stop')void stop();});
