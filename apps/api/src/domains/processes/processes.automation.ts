import {z} from 'zod';
import {randomUUID} from 'crypto';
import type {PoolClient} from 'pg';
import {AppError} from '../../core/errors/AppError';
import {assertCapability} from '../../core/capabilities';
import {buildRequestContext,requireCompanyId,requireUserId,type RequestContext} from '../../core/auth/request-context';
import {db} from '../../core/db';
import type {Row} from '../../core/program-runtime/types';
import {processesRepository as designs} from './processes.repository';
import {processSourceRepository,type BoundSource,type SourceOwner} from './processes.source-repository';
import {ProcessSourceAdapters} from './processes.intake';
import {ownedProcess,parseSourceInput} from './processes.sources';
import {ProposalSchema,RowsSchema,SourceMappingSchema,CatalogSchema,proposalIssues,type ProcessProposal,type ProcessCatalogRecord} from './processes.contract';
import {fingerprint} from './processes.fingerprint';
import {executeProcess} from './processes.runner';
import {processTemplatesService} from './processes.templates';
import {processArtifactsService} from './processes.artifacts';
import {processTemplateRepository} from './processes.templates.repository';
import {processAutomationRepository as repository} from './processes.automation.repository';

export type FrozenBinding={kind:'receipt';sourceId:string;binding:BoundSource}|{kind:'catalog';sourceId:string;catalog:ProcessCatalogRecord};
export interface ProcessPublication {id:string;process_id:string;company_id:string;created_by:string;revision:number;accepted_revision:number;definition:ProcessProposal;bindings:FrozenBinding[];activation_cutoff:string;active:boolean;paused:boolean;control_revision:number;created_at:string;fingerprint:string}
export interface AutomationJob {id:string;order_key:string;publication_id:string;process_id:string;company_id:string;created_by:string;identity:string;logical_key:string;definition:ProcessProposal;inputs:Record<string,Row[]>;provenance:Record<string,unknown>;status:string;results:Record<string,Row[]>;error:string|null;attempts:number;lease_token:string|null;control_revision:number;created_at:string;completed_at:string|null}
export interface AutomationReceipt {id:string;binding_id:string;status:string;normalized:Row[];envelope:{receivedAt:string;attachments:{id:string;name:string}[];originalAssetId?:string};provenance:unknown[];created_at:string}
export interface RecordEvent {id:string;source_key:string;identity:string;identity_values:unknown[];rows:Row[];observed_at:string;receipt_id:string;content_hash:string}
const PublishSchema=z.object({requestKey:z.string().uuid(),acceptedRevision:z.number().int().positive(),previousPublicationId:z.string().uuid().nullable(),activateAfter:z.iso.datetime()}).strict();
const PauseSchema=z.object({publicationId:z.string().uuid(),controlRevision:z.number().int().positive(),paused:z.boolean()}).strict();
const ReviewSchema=z.object({publicationId:z.string().uuid().optional(),action:z.enum(['accept','ignore'])}).strict();
function ownerOf(ctx:RequestContext,process:string):SourceOwner {return {company:requireCompanyId(ctx),user:requireUserId(ctx),process};}

async function checkMember(client:PoolClient,owner:SourceOwner,bindings:FrozenBinding[]):Promise<RequestContext> {
  const member=await repository.member(client,owner);
  if(!member) throw new AppError(403,'Članstvo lastnika procesa ni več veljavno.');
  const ctx=buildRequestContext(member,'process-automation');assertCapability(ctx,'workflow.run');
  if(bindings.some(binding=>binding.kind==='receipt'&&binding.binding.kind==='outlook')) {
    assertCapability(ctx,'integration.admin');
    if(!await repository.outlookConnected(client,owner)) throw new AppError(403,'Poštna povezava ni več aktivna.');
  }
  return ctx;
}

export class ProcessAutomationService {
  constructor(private readonly adapters:Pick<ProcessSourceAdapters,'probe'|'poll'>=new ProcessSourceAdapters()) {}

  async resolve(ctx:RequestContext,process:string,proposal:ProcessProposal):Promise<{bindings:FrozenBinding[];issues:string[]}> {
    const templates=await processTemplatesService.ready(ownerOf(ctx,process),proposal);
    if(!proposal.automation) return {bindings:[],issues:[...proposalIssues(proposal,new Set(),templates.resolved),...templates.issues]};
    const owner=ownerOf(ctx,process),bindings:FrozenBinding[]=[],issues:string[]=[],sources=new Map(proposal.sources.map(source=>[source.id,source]));
    const available=new Set<string>();
    for(const ref of proposal.automation.bindings) {
      const source=sources.get(ref.sourceId);
      if(!source||available.has(ref.sourceId)) {issues.push('Vsak vir mora imeti eno potrjeno vezavo.');continue;}
      available.add(ref.sourceId);
      if(ref.kind==='catalog') {
        const catalog=await designs.catalog(owner.company,owner.user,process,ref.catalogId);
        if(!catalog||catalog.source_key!==source.id||source.kind!=='upload'||!CatalogSchema.safeParse(catalog.definition).success) {issues.push(`Šifrant vira ${source.name} ni veljaven.`);continue;}
        if(catalog.definition.rows.some(row=>source.fields.some(field=>!Object.hasOwn(row,field)))) issues.push(`Šifrant vira ${source.name} nima vseh polj.`);
        bindings.push({kind:'catalog',sourceId:source.id,catalog});
      } else {
        const binding=await processSourceRepository.binding(owner,ref.bindingId);
        if(!binding||binding.source_key!==source.id||binding.kind!==source.kind||!SourceMappingSchema.safeParse(binding.definition).success) {issues.push(`Vezava vira ${source.name} ni veljavna.`);continue;}
        const mapped=new Set(binding.definition.fields.map(field=>field.field));
        if(source.fields.some(field=>!mapped.has(field))) issues.push(`Preslikava vira ${source.name} nima vseh polj.`);
        const probe=await this.adapters.probe(ctx,process,binding.connection_id);
        if(probe.state!=='ready') issues.push(`${source.name}: ${probe.message}`);
        bindings.push({kind:'receipt',sourceId:source.id,binding});
      }
    }
    if(available.size!==sources.size||bindings.length!==sources.size) issues.push('Določite vse samodejne vire in natančne različice šifrantov.');
    const receipts=bindings.filter((binding):binding is Extract<FrozenBinding,{kind:'receipt'}>=>binding.kind==='receipt');
    if(!receipts.length) issues.push('Objava potrebuje vsaj en vhodni vir sporočil.');
    const assembly=proposal.automation.assembly;
    if(assembly.mode==='single'&&receipts.length!==1) issues.push('Za več vhodnih virov potrdite pravila povezovanja.');
    if(assembly.mode==='correlated') {
      const keys=new Map(assembly.keys.map(key=>[key.sourceId,key.columns]));
      if(keys.size!==assembly.keys.length||keys.size!==receipts.length||!receipts.some(binding=>binding.sourceId===assembly.primarySource)||receipts.some(binding=>!keys.has(binding.sourceId))) issues.push('Potrdite primarni vir in ključe vseh povezanih virov.');
      const lengths=new Set(assembly.keys.map(key=>key.columns.length));
      if(lengths.size!==1||assembly.keys.some(key=>new Set(key.columns).size!==key.columns.length||key.columns.some(column=>!sources.get(key.sourceId)?.fields.includes(column)))) issues.push('Ključi virov potrebujejo usklajena, deklarirana polja.');
    }
    const lifecycle=proposal.automation.lifecycle;
    if(lifecycle&&(!new Set([...sources.keys(),...proposal.steps.map(step=>step.id)]).has(lifecycle.dataset)||lifecycle.identityColumns.includes(lifecycle.stateColumn)||new Set(lifecycle.identityColumns).size!==lifecycle.identityColumns.length||new Set(lifecycle.transitions.map(rule=>JSON.stringify([rule.from,rule.to]))).size!==lifecycle.transitions.length)) issues.push('Pravila stanj potrebujejo veljaven vir, identiteto in enolične prehode.');
    issues.push(...proposalIssues(proposal,new Set(receipts.map(binding=>binding.sourceId)),templates.resolved),...templates.issues);
    if(JSON.stringify(bindings).length>2000000) issues.push('Vezave in šifranti presegajo dovoljeni obseg objave.');
    return {bindings,issues:[...new Set(issues)]};
  }

  async publish(ctx:RequestContext,process:string,body:unknown):Promise<ProcessPublication> {
    assertCapability(ctx,'workflow.build');assertCapability(ctx,'workflow.run');
    await ownedProcess(ctx,process);
    const input=parseSourceInput(PublishSchema,body),owner=ownerOf(ctx,process),hash=fingerprint(input);
    const replay=await repository.request(owner,input.requestKey);
    if(replay) {if(replay.fingerprint!==hash) throw new AppError(409,'Ključ objave je uporabljen z drugačnimi podatki.');return replay;}
    const current=await designs.get(owner.company,owner.user,process);
    if(!current?.accepted||current.accepted_revision!==input.acceptedRevision) throw new AppError(409,'Sprejeta različica se je spremenila.');
    const definition=ProposalSchema.parse(current.accepted);
    if(!definition.automation) throw new AppError(400,'Najprej potrdite samodejne vire in pravila procesa.');
    const ready=await this.resolve(ctx,process,definition);
    if(ready.issues.length) throw new AppError(400,ready.issues.join(' '));
    for(const source of ready.bindings) if(source.kind==='receipt'&&Date.parse(input.activateAfter)<Date.parse(source.binding.configuration.firstSyncAfter)) throw new AppError(400,'Čas objave ne more biti pred potrjenim obsegom vira.');
    return designs.transaction(async client=>{
      if(await repository.lockDesign(client,owner)!==input.acceptedRevision) throw new AppError(409,'Sprejeta različica se je spremenila.');
      await checkMember(client,owner,ready.bindings);
      const duplicate=await repository.request(owner,input.requestKey,client);
      if(duplicate) {if(duplicate.fingerprint!==hash) throw new AppError(409,'Ključ objave je že uporabljen.');return duplicate;}
      const active=await repository.active(owner,client);
      if((active?.id??null)!==input.previousPublicationId) throw new AppError(409,'Aktivna objava se je spremenila. Osvežite pregled.');
      await repository.supersede(client,owner);
      const saved=await repository.append(client,owner,input,hash,definition,ready.bindings);
      for(const binding of ready.bindings) await repository.link(client,owner,saved.id,binding);
      return saved;
    });
  }

  async status(ctx:RequestContext,process:string) {
    await ownedProcess(ctx,process);return repository.status(ownerOf(ctx,process));
  }

  async pause(ctx:RequestContext,process:string,body:unknown) {
    assertCapability(ctx,'workflow.build');assertCapability(ctx,'workflow.run');await ownedProcess(ctx,process);
    const input=parseSourceInput(PauseSchema,body),owner=ownerOf(ctx,process);
    const publication=await repository.publication(owner,input.publicationId);
    if(!publication) throw new AppError(404,'Objava ni najdena.');
    if(!input.paused) {const ready=await this.resolve(ctx,process,publication.definition);if(ready.issues.length) throw new AppError(400,ready.issues.join(' '));}
    return designs.transaction(async client=>{
      await checkMember(client,owner,input.paused?[]:publication.bindings);
      const saved=await repository.pause(client,owner,input);
      if(!saved) throw new AppError(409,'Stanje objave se je spremenilo.');
      return saved;
    });
  }

  async job(ctx:RequestContext,process:string,id:string):Promise<AutomationJob> {
    await ownedProcess(ctx,process);parseSourceInput(z.string().uuid(),id);
    const job=await repository.job(ownerOf(ctx,process),id);
    if(!job) throw new AppError(404,'Zagon ni najden.');
    return job;
  }
  async receipt(ctx:RequestContext,process:string,id:string) {
    await ownedProcess(ctx,process);parseSourceInput(z.string().uuid(),id);
    const owner=ownerOf(ctx,process),saved=(await db.query(`SELECT id,status,envelope,normalized,provenance,error FROM process_source_receipts WHERE company_id=$1 AND created_by=$2 AND process_id=$3 AND id=$4`,[owner.company,owner.user,process,id])).rows[0];
    if(!saved)throw new AppError(404,'Prejem ni najden.');return saved;
  }

  async bindReceipt(ctx:RequestContext,process:string,publicationId:string,receiptId:string):Promise<void> {
    assertCapability(ctx,'workflow.run');const owner=ownerOf(ctx,process);
    await designs.transaction(async client=>{
      const publication=await repository.lockedPublication(client,owner,publicationId);
      if(!publication) return;
      await checkMember(client,owner,publication.bindings);
      const receipt=await repository.lockedReceipt(client,owner,receiptId);
      const bound=publication.bindings.find((binding):binding is Extract<FrozenBinding,{kind:'receipt'}>=>binding.kind==='receipt'&&binding.binding.id===receipt?.binding_id);
      if(!receipt||!bound) throw new AppError(404,'Prejem ali vezava ni najdena.');
      if(receipt.status!=='pending'||new Date(receipt.envelope.receivedAt).getTime()<new Date(publication.activation_cutoff).getTime()) return;
      const previous=await repository.receiptAcknowledgement(client,publication.id,receipt.id);
      if(previous&&previous.status!=='approved') return;
      const automation=publication.definition.automation!;
      const validated=RowsSchema.safeParse(receipt.normalized);
      const source=publication.definition.sources.find(source=>source.id===bound.sourceId)!;
      if(!validated.success||!validated.data.length||validated.data.some(row=>source.fields.some(field=>!Object.hasOwn(row,field)))) {
        await repository.quarantineReceipt(client,owner,receipt.id,'Prejem nima vseh deklariranih normaliziranih polj.');return;
      }
      const groups=new Map<string,{identity:string;identity_values:unknown[];rows:Row[];content_hash:string}>();
      const seenRows=new Set<string>();
      for(const row of validated.data) {
        const assembly=automation.assembly;
        const fields=assembly.mode==='correlated'?assembly.keys.find(key=>key.sourceId===bound.sourceId)!.columns:[];
        const values=assembly.mode==='single'?[receipt.id]:fields.map(field=>row[field]);
        if(values.some(value=>value===null||value===undefined||(typeof value==='string'&&!value.trim()))) {
          await repository.quarantineReceipt(client,owner,receipt.id,'Manjka potrjeni ključ za povezovanje virov.');return;
        }
        const rowHash=fingerprint(row);
        if(assembly.mode==='correlated'&&seenRows.has(rowHash)) {
          if(assembly.duplicates==='collapse-identical') continue;
          await repository.quarantineReceipt(client,owner,receipt.id,'Podvojene vrstice potrebujejo potrjeno pravilo.');return;
        }
        seenRows.add(rowHash);
        const identity=fingerprint(values);
        if(!groups.has(identity)) groups.set(identity,{identity,identity_values:values,rows:[],content_hash:''});
        groups.get(identity)!.rows.push(row);
      }
      for(const group of groups.values()) group.content_hash=fingerprint(group.rows);
      const identities=[...groups.keys()];
      if(automation.assembly.mode==='correlated'&&automation.assembly.updates==='review'&&previous?.status!=='approved') {
        const heads=await repository.heads(client,publication.id,identities);
        if(heads.some(event=>event.source_key===bound.sourceId&&event.content_hash!==groups.get(event.identity)?.content_hash)) {
          await repository.acknowledge(client,owner,publication.id,receipt.id,'needs_review','Spremenjeni zapis potrebuje pregled pred zamenjavo.');
          await repository.appendEvents(client,owner,publication.id,receipt,bound.sourceId,[...groups.values()]);return;
        }
      }
      await repository.acknowledge(client,owner,publication.id,receipt.id,'bound',null);
      await repository.appendEvents(client,owner,publication.id,receipt,bound.sourceId,[...groups.values()]);
      const assembly=automation.assembly;
      const heads=await repository.heads(client,publication.id,identities,assembly.mode==='correlated'?assembly.primarySource:null,assembly.mode==='correlated'&&assembly.selection==='as-of-primary');
      for(const identity of identities) {
        const selected=heads.filter(event=>event.identity===identity),inputs:Record<string,Row[]>=Object.create(null),references:Record<string,unknown>={},catalogs:Record<string,unknown>={},missing:string[]=[];
        for(const binding of publication.bindings) {
          if(binding.kind==='catalog') {
            inputs[binding.sourceId]=binding.catalog.definition.rows;
            catalogs[binding.sourceId]={id:binding.catalog.id,revision:binding.catalog.revision,weights:binding.catalog.definition.weights};
          } else {
            const event=selected.find(event=>event.source_key===binding.sourceId);
            if(!event) {missing.push(binding.sourceId);continue;}
            inputs[binding.sourceId]=event.rows;
            references[binding.sourceId]={eventId:event.id,receiptId:event.receipt_id,mappingId:binding.binding.mapping_id,observedAt:event.observed_at};
          }
        }
        if(missing.length) {
          await repository.ensureJob(client,owner,publication,identity,fingerprint({publication:publication.id,identity,waiting:true}),{},{waitingFor:missing},'waiting',`Čakanje na vire: ${missing.join(', ')}`);continue;
        }
        const provenance={identityValues:groups.get(identity)!.identity_values,sources:references,catalogs};
        const logicalKey=fingerprint({publication:publication.id,identity,provenance});
        if(JSON.stringify(inputs).length>800000) {
          await repository.ensureJob(client,owner,publication,identity,logicalKey,{},provenance,'quarantined','Povezani podatki presegajo dovoljeni obseg. Prilagodite proces.');continue;
        }
        await repository.supersedeWaiting(client,publication.id,identity);
        await repository.ensureJob(client,owner,publication,identity,logicalKey,inputs,provenance,'pending',null);
      }
    });
  }

  private async probesReady(ctx:RequestContext,publication:ProcessPublication):Promise<string|null> {
    const member=await repository.member(db,ownerOf(ctx,publication.process_id));
    if(!member) return 'Članstvo lastnika procesa ni več veljavno.';
    const current=buildRequestContext(member,'process-source-probe');
    assertCapability(current,'workflow.run');
    for(const binding of publication.bindings) if(binding.kind==='receipt') {
      const result=await this.adapters.probe(current,publication.process_id,binding.binding.connection_id);
      if(result.state!=='ready') return result.message;
    }
    return null;
  }

  async claim(ctx:RequestContext,process:string,publicationId:string):Promise<AutomationJob|null> {
    assertCapability(ctx,'workflow.run');const owner=ownerOf(ctx,process);
    const publication=await repository.publication(owner,publicationId);
    if(!publication||!publication.active||publication.paused) return null;
    const blocked=await this.probesReady(ctx,publication);
    if(blocked) {await repository.defer(owner,publicationId,blocked);return null;}
    return designs.transaction(async client=>{
      const current=await repository.lockedPublication(client,owner,publicationId);
      if(!current) return null;
      await checkMember(client,owner,current.bindings);
      return repository.claimJob(client,owner,current,randomUUID());
    });
  }

  async executeClaim(ctx:RequestContext,process:string,job:AutomationJob,hooks:{beforeCommit?:()=>Promise<void>;afterCommit?:()=>Promise<void>}={}):Promise<AutomationJob> {
    const owner=ownerOf(ctx,process);
    try {
      const publication=await repository.publication(owner,job.publication_id);
      if(!publication||fingerprint(job.definition)!==fingerprint(publication.definition)) throw new AppError(409,'Posnetek zagona se ne ujema z objavo.');
      const definition=ProposalSchema.parse(job.definition);
      for(const rows of Object.values(job.inputs)) if(!RowsSchema.safeParse(rows).success) throw new AppError(400,'Posnetek vhodnih podatkov ni veljaven.');
      const resolved=new Set(publication.bindings.filter(binding=>binding.kind==='receipt').map(binding=>binding.sourceId));
      const templates=await processTemplatesService.ready(owner,definition);if(templates.issues.length)throw new AppError(400,templates.issues.join(' '));
      const results=executeProcess(definition,job.inputs,resolved,templates.resolved);
      await hooks.beforeCommit?.();
      const blocked=await this.probesReady(ctx,publication);
      if(blocked) throw new AppError(403,blocked);
      const saved=await designs.transaction(async client=>{
        const active=await repository.lockedPublication(client,owner,job.publication_id);
        if(!active||active.control_revision!==job.control_revision) throw new AppError(409,'Objava je ustavljena ali spremenjena.');
        await checkMember(client,owner,active.bindings);
        const finished=await repository.finish(client,owner,job,results);
        if(!finished) throw new AppError(409,'Prevzem zagona je potekel.');
        const lifecycle=definition.automation?.lifecycle;
        if(lifecycle) {
          const seen=new Set<string>();
          for(const row of results[lifecycle.dataset]) {
            const values=lifecycle.identityColumns.map(column=>row[column]),state=row[lifecycle.stateColumn];
            if(values.some(value=>value===null||value===undefined||value==='')||typeof state!=='string'||!state||state.length>80) throw new AppError(400,'Manjka identiteta ali stanje zapisa.');
            const identity=fingerprint(values);
            if(seen.has(identity)) throw new AppError(400,'Več stanj iste identitete potrebuje potrjeno pravilo.');seen.add(identity);
            const head=await repository.lifecycleHead(client,active.id,identity);
            if(head&&BigInt(head.order_key)>=BigInt(job.order_key)) continue;
            const before=head?.state??null;
            if(before!==state&&!lifecycle.transitions.some(rule=>rule.from===before&&rule.to===state)) throw new AppError(400,`Prehod stanja ${before??'začetek'} → ${state} ni potrjen.`);
            await repository.lifecycle(client,job,identity,before,state);
          }
        }
        await repository.intents(client,owner,job);
        return finished;
      });
      await hooks.afterCommit?.();return saved;
    } catch(failure) {
      const message=failure instanceof AppError?failure.message:failure instanceof Error?failure.message.slice(0,2000):'Strežniška obdelava ni uspela.';
      await repository.fail(owner,job,message);
      throw failure;
    }
  }

  async runOne(ctx:RequestContext,process:string,publication:string):Promise<AutomationJob|null> {
    const job=await this.claim(ctx,process,publication);
    if(!job) return null;
    try {return await this.executeClaim(ctx,process,job);}
    catch {return repository.job(ownerOf(ctx,process),job.id);}
  }

  async retry(ctx:RequestContext,process:string,id:string):Promise<AutomationJob> {
    assertCapability(ctx,'workflow.run');const job=await this.job(ctx,process,id),owner=ownerOf(ctx,process);
    if(job.status==='succeeded') {
      await designs.transaction(async client=>{const active=await repository.lockedPublication(client,owner,job.publication_id);if(!active)throw new AppError(409,'Najprej nadaljujte izvirno objavo.');await checkMember(client,owner,active.bindings);});
      await processTemplateRepository.retryOutputs(owner,id);return job;
    }
    return designs.transaction(async client=>{
      const publication=await repository.lockedPublication(client,owner,job.publication_id);
      if(!publication) throw new AppError(409,'Najprej nadaljujte izvirno objavo. Ponovna obdelava z drugo različico je ločeno dejanje.');
      await checkMember(client,owner,publication.bindings);
      const saved=await repository.retry(client,owner,id);
      if(!saved) throw new AppError(409,'Ponoviti je mogoče le neuspešen zaključen zagon.');
      return saved;
    });
  }

  async review(ctx:RequestContext,process:string,id:string,body:unknown):Promise<void> {
    assertCapability(ctx,'workflow.build');await ownedProcess(ctx,process);parseSourceInput(z.string().uuid(),id);
    const input=parseSourceInput(ReviewSchema,body),owner=ownerOf(ctx,process);
    await designs.transaction(async client=>{
      const receipt=await repository.lockedReceipt(client,owner,id);
      if(!receipt) throw new AppError(404,'Prejem ni najden.');
      if(input.publicationId) {
        const publication=await repository.publication(owner,input.publicationId,client);
        if(!publication) throw new AppError(404,'Objava ni najdena.');
        const ack=await repository.receiptAcknowledgement(client,publication.id,id);
        if(ack?.status!=='needs_review') throw new AppError(409,'Ta prejem ne čaka na pregled.');
      } else if(receipt.status!=='needs_review') throw new AppError(409,'Ta prejem ne čaka na pregled.');
      await repository.review(client,owner,id,input.publicationId,input.action);
    });
  }

  async sweep():Promise<{publications:number;completed:number;errors:number}> {
    const publications=await repository.duePublications();let completed=0,errors=0;
    for(const publication of publications) {
      const owner={company:publication.company_id,user:publication.created_by,process:publication.process_id};
      try {
        await repository.touchSweep(owner,publication.id);
        const member=await repository.member(db,owner);
        if(!member) continue;
        const ctx=buildRequestContext(member,'process-worker');assertCapability(ctx,'workflow.run');
        for(const binding of publication.bindings) if(binding.kind==='receipt') await this.adapters.poll(ctx,owner.process,binding.binding.id,{publicationId:publication.id,controlRevision:publication.control_revision});
        for(const receipt of await repository.pendingReceipts(owner,publication)) await this.bindReceipt(ctx,owner.process,publication.id,receipt.id);
        for(let n=0;n<5;n++) {const job=await this.runOne(ctx,owner.process,publication.id);if(!job) break;if(job.status==='succeeded') completed++;}
        await processArtifactsService.reconcile(ctx,owner.process,publication.id);
      } catch {errors++;console.error('[ProcessAutomation] Publication needs attention:',publication.id);}
    }
    return {publications:publications.length,completed,errors};
  }
}
export const processAutomationService=new ProcessAutomationService();
