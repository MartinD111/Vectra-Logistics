import {z} from 'zod';
import {createHash} from 'crypto';
import {AppError} from '../../core/errors/AppError';
import type {RequestContext} from '../../core/auth/request-context';
import {ownedProcess,parseSourceInput} from './processes.sources';
import {processAssetsService,prepareProcessAsset} from './processes.assets';
import {processTemplateRepository as repository} from './processes.templates.repository';
import {inspectTemplate,fillTemplate} from './processes.template-adapters';
import {TemplateMapSchema} from './processes.template-contract';
import {validateTemplateInputs,templateUnits} from './processes.template-data';
import {formatTemplateValue} from './processes.template-values';
import {fingerprint} from './processes.fingerprint';
import type {SourceOwner} from './processes.source-repository';
import {RunSchema,type ProcessProposal,type ProcessRun} from './processes.contract';
import {processesRepository as designs} from './processes.repository';
import {executeProcess} from './processes.runner';
import {assertCapability} from '../../core/capabilities';

export const processTemplatesService={
  async preview(ctx:RequestContext,process:string,id:string,body:unknown) {
    assertCapability(ctx,'workflow.run');const owned=await ownedProcess(ctx,process,true),owner={company:owned.company,user:owned.user,process};
    const input=parseSourceInput(z.object({revision:z.number().int().nonnegative(),inputs:RunSchema.shape.inputs,catalogs:RunSchema.shape.catalogs}).strict(),body);
    if(owned.process.revision!==input.revision||!owned.process.proposal)throw new AppError(409,'Predogled potrebuje trenutni shranjeni predlog.');
    const map=await this.require(owner,id,false),definition=owned.process.proposal;validateTemplateInputs(map.definition,definition);
    const catalogs:NonNullable<ProcessRun['catalog_versions']>=Object.create(null);
    for(const [source,id]of Object.entries(input.catalogs??{})) {
      const catalog=await designs.catalog(owner.company,owner.user,process,id);if(!catalog||catalog.source_key!==source||Object.hasOwn(input.inputs,source))throw new AppError(400,'Izberite eno natančno različico vsakega šifranta.');
      input.inputs[source]=catalog.definition.rows;catalogs[source]={id:catalog.id,revision:catalog.revision,keyColumn:catalog.definition.keyColumn,weights:catalog.definition.weights};
    }
    // A separate explicit test uses the real declared steps; questions/side effects never become authorized.
    const testDefinition={...definition,questions:[],assumptions:[],missingCapabilities:[],outputs:[],views:[{id:'preview_count',name:'Preizkus predloge',source:definition.sources[0]?.id??'',kind:'count' as const,columns:[]}]};
    if(JSON.stringify(input.inputs).length>800000)throw new AppError(400,'Vzorec predogleda je preobsežen.');
    const results=executeProcess(testDefinition,input.inputs,new Set(definition.sources.filter(source=>source.kind!=='upload').map(source=>source.id)));
    const original=await processAssetsService.download(ctx,process,map.definition.assetId);if(original.content_hash!==map.definition.assetHash)throw new AppError(409,'Izvirnik se je spremenil.');
    const bytes=await fillTemplate(original.original,map.definition,results,templateUnits(definition,catalogs));
    await ownedProcess(ctx,process,true);
    const snapshot={definition,inputs:input.inputs,results,catalogs,mapFingerprint:map.fingerprint,originalHash:map.definition.assetHash,kind:'explicit-unpublished-preview'};
    return repository.preview(owner,map.id,input.revision,fingerprint(snapshot),snapshot,prepareProcessAsset(`preview-${map.id}.${map.definition.format}`,bytes));
  },
  async ready(owner:SourceOwner,proposal:ProcessProposal):Promise<{resolved:Set<string>;issues:string[]}> {
    const resolved=new Set<string>(),issues:string[]=[];
    for(const output of proposal.outputs.filter(output=>output.format==='template'))try {
      const saved=await this.require(owner,output.templateMapId??'');
      const original=await designs.asset(owner.company,owner.user,owner.process,saved.definition.assetId);
      if(!original||original.content_hash!==saved.definition.assetHash||createHash('sha256').update(original.original).digest('hex')!==saved.definition.assetHash)throw new AppError(409,'Odtis izvirnika se je spremenil.');
      validateTemplateInputs(saved.definition,proposal);resolved.add(saved.id);
    }catch(error) {issues.push(`${output.name}: ${error instanceof AppError?error.message:'Predloga ni pripravljena.'}`);}
    return {resolved,issues};
  },
  async inspect(ctx:RequestContext,process:string,asset:string) {const saved=await processAssetsService.download(ctx,process,asset);if((saved.purpose??'evidence')!=='evidence')throw new AppError(400,'Za novo predlogo izberite naloženi izvirnik, ne ustvarjenega predogleda ali izvoza.');return {assetId:saved.id,assetHash:saved.content_hash,...await inspectTemplate(saved.original)};},
  async list(ctx:RequestContext,process:string) {const {company,user}=await ownedProcess(ctx,process);return repository.maps({company,user,process});},
  async create(ctx:RequestContext,process:string,body:unknown) {
    const owned=await ownedProcess(ctx,process,true),definition=parseSourceInput(TemplateMapSchema,body),owner={company:owned.company,user:owned.user,process};
    const template=await this.inspect(ctx,process,definition.assetId);
    if(template.assetHash!==definition.assetHash||template.format!==definition.format)throw new AppError(409,'Izvirna predloga se ne ujema s pregledanim odtisom.');
    if(!owned.process.proposal&&!owned.process.accepted)throw new AppError(400,'Najprej opišite podatke procesa.');
    validateTemplateInputs(definition,owned.process.proposal??owned.process.accepted!);
    const writableIds=new Set(template.fields.filter(field=>!field.readonly).map(field=>field.id));
    for(const field of definition.fields) {
      const destination=field.destination;
      if(destination.kind==='field') {
        const inspected=template.fields.find(item=>item.id===destination.id);
        if(!inspected||inspected.readonly||inspected.type==='unsupported'||(inspected.type==='boolean')!==(field.format.type==='boolean'))throw new AppError(400,'Neznano, zaklenjeno ali nezdružljivo polje predloge.');
      } else {const page=template.pages[destination.page];if(!page||destination.x+destination.width>page.width||destination.y+destination.fontSize>page.height)throw new AppError(400,'Koordinate presegajo izvirno stran PDF.');}
      if(field.input.kind==='literal')formatTemplateValue(field.input.value,field.format);
    }
    for(const region of definition.regions) {
      if(region.kind==='docx-row') {
        const inspected=template.regions.find(item=>item.id===region.id);
        if(!inspected||region.fields.some(field=>!inspected.fields.includes(field.destination)))throw new AppError(400,'Neznana ponavljajoča vrstica DOCX.');
      } else {
        const range=region.range,sheet=template.sheets.find(sheet=>sheet.id===range?.sheetId);
        if(!range||!sheet||(range.lastRow-range.firstRow+1)*region.fields.length>4000||region.id!==`xlsx:rows:${range.sheetId}:${range.firstRow}:${range.lastRow}`||region.fields.some(field=>!(/^[A-Z]{1,3}$/.test(field.destination))||!Array.from({length:range.lastRow-range.firstRow+1},(_,index)=>`xlsx:${sheet.id}:${field.destination}${range.firstRow+index}`).every(id=>writableIds.has(id))))throw new AppError(400,'Vrstice se ne ujemajo s pregledanimi celicami XLSX.');
      }
    }
    return repository.append(owner,definition,fingerprint(definition));
  },
  async approve(ctx:RequestContext,process:string,map:string,body:unknown) {
    const {company,user}=await ownedProcess(ctx,process,true),owner={company,user,process};parseSourceInput(z.string().uuid(),map);
    const input=parseSourceInput(z.object({fingerprint:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),body);
    const saved=await this.require(owner,map,false);const asset=await processAssetsService.download(ctx,process,saved.definition.assetId);
    if(asset.content_hash!==saved.definition.assetHash)throw new AppError(409,'Predloga se je spremenila.');
    const approved=await repository.approve(owner,map,input.fingerprint);if(!approved)throw new AppError(409,'Pred potrditvijo ustvarite in preverite predogled te različice preslikave.');return approved;
  },
  async require(owner:SourceOwner,id:string,approved=true) {
    parseSourceInput(z.string().uuid(),id);const map=await repository.map(owner,id);
    if(!map)throw new AppError(404,'Preslikava predloge ni najdena.');
    if(fingerprint(map.definition)!==map.fingerprint||!TemplateMapSchema.safeParse(map.definition).success)throw new AppError(409,'Preslikava predloge nima veljavnega odtisa.');
    if(approved&&!map.approved_at)throw new AppError(400,'Preslikava izvirne predloge še ni potrjena.');return map;
  },
};
