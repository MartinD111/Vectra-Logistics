import {randomUUID} from 'crypto';
import {db} from '../../core/db';
import {AppError} from '../../core/errors/AppError';
import {processesRepository as designs} from './processes.repository';
import type {SourceOwner} from './processes.source-repository';
import type {TemplateMap,TemplateMapRecord} from './processes.template-contract';
import type {ProcessRun,ProcessProposal} from './processes.contract';
import type {AutomationJob,ProcessPublication} from './processes.automation';

const scope='company_id=$1 AND created_by=$2 AND process_id=$3',params=(owner:SourceOwner)=>[owner.company,owner.user,owner.process];
const mapFields='id,revision,definition,fingerprint,approved_at,created_at';
export interface DocumentRender {id:string;status:string;asset_id:string|null;map_id:string|null;output_id:string;preview:boolean;manifest:Record<string,unknown>;error:string|null;created_at:string;lease_token:string|null}
export interface DocumentSnapshot {definition:ProcessProposal;results:ProcessRun['results'];catalogs:NonNullable<ProcessRun['catalog_versions']>;provenance:Record<string,unknown>}
export const processTemplateRepository={
  async maps(owner:SourceOwner):Promise<TemplateMapRecord[]> {return (await db.query<TemplateMapRecord>(`SELECT ${mapFields} FROM process_template_maps WHERE ${scope} ORDER BY created_at DESC LIMIT 100`,params(owner))).rows;},
  async map(owner:SourceOwner,id:string):Promise<TemplateMapRecord|null> {return (await db.query<TemplateMapRecord>(`SELECT ${mapFields} FROM process_template_maps WHERE ${scope} AND id=$4`,[...params(owner),id])).rows[0]??null;},
  async append(owner:SourceOwner,definition:TemplateMap,fingerprint:string):Promise<TemplateMapRecord> {
    return designs.transaction(async client=>{
      const lock=await client.query(`SELECT id FROM process_designs WHERE company_id=$1 AND created_by=$2 AND id=$3 FOR UPDATE`,params(owner));if(!lock.rowCount)throw new AppError(404,'Proces ni najden.');
      return (await client.query<TemplateMapRecord>(`INSERT INTO process_template_maps(company_id,created_by,process_id,asset_id,revision,definition,fingerprint)
        SELECT $1,$2,$3,$4,COALESCE(MAX(revision),0)+1,$5::jsonb,$6 FROM process_template_maps WHERE ${scope} AND asset_id=$4 RETURNING ${mapFields}`,[...params(owner),definition.assetId,JSON.stringify(definition),fingerprint])).rows[0];
    });
  },
  async approve(owner:SourceOwner,id:string,fingerprint:string):Promise<TemplateMapRecord|null> {
    return (await db.query<TemplateMapRecord>(`UPDATE process_template_maps SET approved_at=COALESCE(approved_at,NOW()) WHERE ${scope} AND id=$4 AND fingerprint=$5
      AND EXISTS(SELECT 1 FROM process_document_renders r WHERE r.map_id=$4 AND r.status='ready' AND r.preview) RETURNING ${mapFields}`,[...params(owner),id,fingerprint])).rows[0]??null;
  },
  async snapshot(owner:SourceOwner,kind:'run'|'job',id:string):Promise<DocumentSnapshot> {
    if(kind==='run') {
      const run=(await db.query<ProcessRun>(`SELECT definition,results,catalog_versions,status FROM process_design_runs WHERE ${scope} AND id=$4`,[...params(owner),id])).rows[0];
      if(!run||run.status!=='succeeded')throw new AppError(404,'Uspešen shranjeni zagon ni najden.');
      return {definition:run.definition,results:run.results,catalogs:run.catalog_versions??{},provenance:{kind,id}};
    }
    const job=(await db.query<AutomationJob>(`SELECT definition,results,status,publication_id,provenance FROM process_automation_jobs WHERE ${scope} AND id=$4`,[...params(owner),id])).rows[0];
    if(!job||job.status!=='succeeded')throw new AppError(404,'Uspešen samodejni zagon ni najden.');
    const publication=(await db.query<Pick<ProcessPublication,'bindings'>>(`SELECT bindings FROM process_publications WHERE ${scope} AND id=$4`,[...params(owner),job.publication_id])).rows[0];
    const catalogs:DocumentSnapshot['catalogs']=Object.create(null);
    for(const binding of publication?.bindings??[])if(binding.kind==='catalog')catalogs[binding.sourceId]={id:binding.catalog.id,revision:binding.catalog.revision,keyColumn:binding.catalog.definition.keyColumn,weights:binding.catalog.definition.weights};
    return {definition:job.definition,results:job.results,catalogs,provenance:{kind,id,publicationId:job.publication_id,receipts:job.provenance}};
  },
  async renders(owner:SourceOwner):Promise<DocumentRender[]> {return (await db.query<DocumentRender>(`SELECT id,status,asset_id,map_id,output_id,preview,manifest,error,created_at FROM process_document_renders WHERE ${scope} ORDER BY created_at DESC LIMIT 100`,params(owner))).rows;},
  async reserve(owner:SourceOwner,logical:string,map:string|null,kind:'run'|'job',snapshot:string,output:string,preview:boolean,manifest:Record<string,unknown>):Promise<{render:DocumentRender;token:string|null}> {
    return designs.transaction(async client=>{
      await client.query(`INSERT INTO process_document_renders(company_id,created_by,process_id,logical_key,map_id,manual_run_id,job_id,output_id,preview,manifest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) ON CONFLICT(process_id,logical_key) DO NOTHING`,[...params(owner),logical,map,kind==='run'?snapshot:null,kind==='job'?snapshot:null,output,preview,JSON.stringify(manifest)]);
      const token=randomUUID(),claimed=(await client.query<DocumentRender>(`UPDATE process_document_renders SET status='rendering',lease_token=$5,lease_until=NOW()+INTERVAL '30 seconds',error=NULL,updated_at=NOW() WHERE ${scope} AND logical_key=$4 AND (status IN ('pending','failed') OR (status='rendering' AND lease_until<NOW())) RETURNING *`,[...params(owner),logical,token])).rows[0];
      if(claimed)return {render:claimed,token};
      const existing=(await client.query<DocumentRender>(`SELECT id,status,asset_id,map_id,output_id,preview,manifest,error,created_at FROM process_document_renders WHERE ${scope} AND logical_key=$4`,[...params(owner),logical])).rows[0];return {render:existing,token:null};
    });
  },
  async complete(owner:SourceOwner,id:string,token:string,file:{name:string;bytes:Buffer;hash:string;mediaType:string}):Promise<DocumentRender> {
    return designs.transaction(async client=>{
      const lock=await client.query(`SELECT id FROM process_document_renders WHERE ${scope} AND id=$4 AND lease_token=$5 AND status='rendering' AND lease_until>NOW() FOR UPDATE`,[...params(owner),id,token]);if(!lock.rowCount)throw new AppError(409,'Izvoz je prevzel drug obdelovalnik.');
      const asset=(await client.query<{id:string}>(`INSERT INTO process_private_assets(company_id,created_by,process_id,name,media_type,content_hash,byte_size,original) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[...params(owner),file.name,file.mediaType,file.hash,file.bytes.length,file.bytes])).rows[0];
      return (await client.query<DocumentRender>(`UPDATE process_document_renders SET status='ready',asset_id=$6,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE ${scope} AND id=$4 AND lease_token=$5 RETURNING id,status,asset_id,map_id,output_id,preview,manifest,error,created_at`,[...params(owner),id,token,asset.id])).rows[0];
    });
  },
  async fail(owner:SourceOwner,id:string,token:string,error:string):Promise<void> {await db.query(`UPDATE process_document_renders SET status='failed',error=$6,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE ${scope} AND id=$4 AND lease_token=$5`,[...params(owner),id,token,error.slice(0,1000)]);},
};
