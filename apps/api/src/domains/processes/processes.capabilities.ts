import type {RequestContext} from '../../core/auth/request-context';
import {ownedProcess} from './processes.sources';
import {processesRepository} from './processes.repository';
import {processTemplatesService} from './processes.templates';
import {configuredFolderRoots} from './processes.folder';
import {inspectTemplate} from './processes.template-adapters';
import {processTemplateRepository} from './processes.templates.repository';

/** Server inventory contains references/evidence, never credentials or filesystem paths. */
export async function processCapabilityInventory(ctx:RequestContext,process:string,inspect=false) {
  const {company,user}=await ownedProcess(ctx,process),setup=await processesRepository.setup(company,user,process),maps=await processTemplatesService.list(ctx,process);
  let rootAliases:string[]=[];
  try {rootAliases=Object.entries(configuredFolderRoots()).filter(([,root])=>root.companyId===company&&root.userIds.includes(user)).map(([alias])=>alias);}catch { /* UI shows no available mounts, never guesses a root. */ }
  const templates=[];
  if(inspect)for(const asset of setup.assets.filter(asset=>(asset.purpose??'evidence')==='evidence'&&/\.(?:xlsx|docx|pdf)$/i.test(asset.name)).slice(0,4)) {
    try {const original=await processesRepository.asset(company,user,process,asset.id);if(!original)continue;const result=await inspectTemplate(original.original);templates.push({assetId:asset.id,assetHash:asset.content_hash,name:asset.name,...result,fields:result.fields.slice(0,300)});}
    catch {templates.push({assetId:asset.id,assetHash:asset.content_hash,name:asset.name,blocked:'Unsupported original structure; inspect endpoint explains limits.'});}
  }
  return {schemaVersion:1,installed:{manual:true,outlookIncoming:true,mountedMsg:true,originalTemplates:['xlsx','docx','pdf'],outputs:['csv','xlsx'],correlation:true,lifecycle:true},
    unavailable:['outgoing-email','external-submission','arbitrary-code','load-assignment'],rootAliases,
    ...setup,templateMaps:maps,templates,templatePreviews:await processTemplateRepository.previews({company,user,process})};
}

function boundedItems<T>(items:T[],maxChars:number):T[] {const result:T[]=[];let size=0;for(const item of items){const length=JSON.stringify(item).length;if(size+length>maxChars)break;result.push(item);size+=length;}return result;}
export function summarizeProcessInventory(inventory:Awaited<ReturnType<typeof processCapabilityInventory>>) {
  const cell=(row:Record<string,unknown>)=>Object.fromEntries(Object.entries(row).slice(0,20).map(([key,value])=>[key,typeof value==='string'?value.slice(0,120):value]));
  return {schemaVersion:inventory.schemaVersion,installed:inventory.installed,unavailable:inventory.unavailable,rootAliases:inventory.rootAliases,
    assets:inventory.assets.filter(asset=>(asset.purpose??'evidence')==='evidence').slice(0,20),connections:inventory.connections.slice(0,20),bindings:inventory.bindings.slice(0,24),
    catalogs:boundedItems(inventory.catalogs.slice(0,12).map(catalog=>({id:catalog.id,sourceKey:catalog.source_key,revision:catalog.revision,name:catalog.definition.name,keyColumn:catalog.definition.keyColumn,weights:catalog.definition.weights,rowCount:catalog.definition.rows.length,sample:catalog.definition.rows.slice(0,3).map(cell)})),4000),
    mappings:boundedItems(inventory.mappings.slice(0,12).map(map=>({id:map.id,sourceKey:map.source_key,revision:map.revision,definition:map.definition})),5000),
    templateMaps:inventory.templateMaps.slice(0,12).map(map=>({id:map.id,revision:map.revision,name:map.definition.name,format:map.definition.format,assetId:map.definition.assetId,assetHash:map.definition.assetHash,approved:!!map.approved_at})),
    templates:boundedItems(inventory.templates.map(template=>('fields'in template?{...template,fields:boundedItems(template.fields??[],2000)}:template)),9000),
    evidenceNote:'Inventory samples and inspected fields are bounded excerpts. Omitted fields are unknown, never permission to invent a destination or a value.'};
}
