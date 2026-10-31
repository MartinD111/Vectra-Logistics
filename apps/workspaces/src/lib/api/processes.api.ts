import { apiFetch } from './client';
export type { ProcessRecord, ProcessProposal, ProcessAttachment, ProcessRun } from '../../../../api/src/domains/processes/processes.contract';
import type { ProcessRecord, ProcessAttachment, ProcessRun } from '../../../../api/src/domains/processes/processes.contract';
import type {ProcessMappingRecord,ProcessCatalogRecord,ProcessConnectionRecord,ProcessBindingRecord,ProcessAsset,SourceMapping,SourceConnection,ReferenceCatalog} from '../../../../api/src/domains/processes/processes.contract';
import type {TemplateMap,TemplateMapRecord,TemplateInspection} from '../../../../api/src/domains/processes/processes.template-contract';
import {getToken,getStoredUser,sessionIdentity} from '@vectra/auth';
export type {TemplateMap,TemplateMapRecord,TemplateInspection,SourceMapping,SourceConnection,ReferenceCatalog,ProcessCatalogRecord};
export interface ProcessSetup {mappings:ProcessMappingRecord[];catalogs:ProcessCatalogRecord[];connections:ProcessConnectionRecord[];bindings:ProcessBindingRecord[];assets:ProcessAsset[];rootAliases:string[];templateMaps:TemplateMapRecord[];templatePreviews:{id:string;map_id:string;asset_id:string;draft_revision:number;created_at:string}[]}
export interface Publication {id:string;accepted_revision:number;revision:number;active:boolean;paused:boolean;control_revision:number;activation_cutoff:string}
export interface ProcessJob {id:string;accepted_revision?:number;publication_id:string;definition:ProcessRun['definition'];results:ProcessRun['results'];status:string;error:string|null;attempts:number;created_at:string;provenance:Record<string,unknown>}
export interface ProcessArtifact {id:string;status:string;asset_id:string|null;map_id:string|null;output_id:string;preview:boolean;manifest:Record<string,unknown>;error:string|null;created_at:string}
export interface AutomationStatus {publications:Publication[];jobs:Pick<ProcessJob,'id'|'publication_id'|'status'|'error'|'attempts'|'created_at'>[];receipts:{id:string;status:string;processing_status:string|null;error:string|null;provider_identity:string}[];checkpoints:{binding_id:string;state:string;last_error:string|null}[];reviews:{publication_id:string;receipt_id:string;status:string;error:string|null}[];outputs:{id:string;job_id:string;output_id:string;status:string;asset_id:string|null;error:string|null}[]}
export interface ProcessSummary { id: string; name: string; revision: number; accepted_revision: number | null; updated_at: string }
export interface ProcessEnvelope { process: ProcessRecord; issues?: string[] }
const base = '/api/v1/processes';
export const processesApi = {
  list: () => apiFetch<{ processes: ProcessSummary[] }>(base),
  create: () => apiFetch<ProcessEnvelope>(base, 'POST', {}),
  get: (id: string) => apiFetch<ProcessEnvelope>(`${base}/${encodeURIComponent(id)}`),
  discuss: (id: string, revision: number, message: string, attachments: ProcessAttachment[]) =>
    apiFetch<ProcessEnvelope>(`${base}/${encodeURIComponent(id)}/discuss`, 'POST', { revision, message, attachments }),
  accept: (id: string, revision: number) => apiFetch<ProcessEnvelope>(`${base}/${encodeURIComponent(id)}/accept`, 'POST', { revision }),
  runs: (id: string) => apiFetch<{ runs: ProcessRun[] }>(`${base}/${encodeURIComponent(id)}/runs`),
  run: (id: string, acceptedRevision: number, requestKey: string, inputs: Record<string, Record<string, unknown>[]>) =>
    apiFetch<{ run: ProcessRun }>(`${base}/${encodeURIComponent(id)}/runs`, 'POST', { acceptedRevision, requestKey, inputs }),
  setup:(id:string,signal?:AbortSignal)=>apiFetch<ProcessSetup>(`${base}/${id}/capabilities`,'GET',undefined,{signal}),
  mapping:(id:string,sourceKey:string,definition:SourceMapping)=>apiFetch<{mapping:ProcessMappingRecord}>(`${base}/${id}/mappings`,'POST',{sourceKey,definition}),
  connection:(id:string,body:SourceConnection)=>apiFetch<{connection:ProcessConnectionRecord}>(`${base}/${id}/connections`,'POST',body),
  binding:(id:string,body:{sourceKey:string;kind:'outlook'|'folder';connectionId:string;mappingId:string})=>apiFetch<{binding:ProcessBindingRecord}>(`${base}/${id}/bindings`,'POST',body),
  probe:(id:string,connection:string)=>apiFetch<{state:string;message:string}>(`${base}/${id}/connections/${connection}/probe`,'POST',{}),
  catalog:(id:string,body:Omit<ReferenceCatalog,'rows'>&{rows:Record<string,unknown>[]})=>apiFetch<{catalog:ProcessCatalogRecord}>(`${base}/${id}/catalogs`,'POST',body),
  upload:(id:string,files:File[])=>{const form=new FormData();for(const file of files)form.append('files',file);return apiFetch<{assets:ProcessAsset[]}>(`${base}/${id}/assets`,'POST',form);},
  previewMapping:(id:string,body:{mappingId:string;assetId:string;messageIdentity:string;subject:string;body:string;receivedAt:string})=>apiFetch<{rows:Record<string,unknown>[];provenance:unknown[]}>(`${base}/${id}/mappings/preview`,'POST',body),
  inspect:(id:string,asset:string)=>apiFetch<TemplateInspection&{assetId:string;assetHash:string}>(`${base}/${id}/assets/${asset}/template`),
  template:(id:string,body:TemplateMap)=>apiFetch<{map:TemplateMapRecord}>(`${base}/${id}/templates`,'POST',body),
  approveTemplate:(id:string,map:TemplateMapRecord)=>apiFetch<{map:TemplateMapRecord}>(`${base}/${id}/templates/${map.id}/approve`,'POST',{fingerprint:map.fingerprint}),
  previewTemplate:(id:string,mapId:string,body:{revision:number;inputs:Record<string,Record<string,unknown>[]>;catalogs:Record<string,string>})=>apiFetch<{preview:{id:string;asset_id:string}}>(`${base}/${id}/templates/${mapId}/preview`,'POST',body),
  artifacts:(id:string,signal?:AbortSignal)=>apiFetch<{artifacts:ProcessArtifact[]}>(`${base}/${id}/artifacts`,'GET',undefined,{signal}),
  render:(id:string,body:{kind:'run'|'job';snapshotId:string;outputId:string;mapId?:string;preview?:boolean})=>apiFetch<{artifact:ProcessArtifact}>(`${base}/${id}/artifacts`,'POST',body),
  automation:(id:string,signal?:AbortSignal)=>apiFetch<AutomationStatus>(`${base}/${id}/automation`,'GET',undefined,{signal}),
  job:(id:string,job:string)=>apiFetch<{job:ProcessJob}>(`${base}/${id}/automation/jobs/${job}`),
  receipt:(id:string,receipt:string)=>apiFetch<{receipt:{id:string;status:string;envelope:unknown;normalized:Record<string,unknown>[];provenance:unknown;error:string|null}}>(`${base}/${id}/receipts/${receipt}`),
  retry:(id:string,job:string)=>apiFetch<{job:ProcessJob}>(`${base}/${id}/automation/jobs/${job}/retry`,'POST',{}),
  review:(id:string,receipt:string,action:'accept'|'ignore',publicationId?:string)=>apiFetch<{ok:true}>(`${base}/${id}/receipts/${receipt}/review`,'POST',{action,publicationId}),
  publish:(id:string,body:{requestKey:string;acceptedRevision:number;previousPublicationId:string|null;activateAfter:string})=>apiFetch<{publication:Publication}>(`${base}/${id}/publish`,'POST',body),
  pause:(id:string,p:Publication,paused:boolean)=>apiFetch<{publication:Publication}>(`${base}/${id}/pause`,'POST',{publicationId:p.id,controlRevision:p.control_revision,paused}),
  async download(id:string,asset:string,name:string) {
    const token=getToken(),identity=sessionIdentity(getStoredUser<{id:string;company_id:string|null}>());if(!token)throw new Error('Ponovno se prijavite.');
    const apiBase=process.env.NEXT_PUBLIC_API_URL||'http://localhost:8080';
    const response=await fetch(`${apiBase}${base}/${encodeURIComponent(id)}/assets/${encodeURIComponent(asset)}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store'});
    if(!response.ok)throw new Error('Prenos zasebne datoteke ni uspel.');
    const blob=await response.blob();if(getToken()!==token||sessionIdentity(getStoredUser<{id:string;company_id:string|null}>())!==identity)throw new Error('Seja se je spremenila.');
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name.replace(/[\\/:<>"|?*]/g,'_');link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  },
};
