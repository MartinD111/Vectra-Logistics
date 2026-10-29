import { db } from '../../core/db';
import { processesRepository } from './processes.repository';
import { AppError } from '../../core/errors/AppError';
import { sourceContentHash, SourceAdapterError, type SourcePage, type SourceProbeState } from './processes.source-adapters';
import { prepareProcessAsset } from './processes.assets';
import { previewSourceMapping } from './processes.mapping';
import type { SourceMapping, SourceConnection, ProcessConnectionRecord } from './processes.contract';
import { buildRequestContext,type RequestUser } from '../../core/auth/request-context';
import { assertCapability } from '../../core/capabilities';

export interface SourceOwner {company:string;user:string;process:string}
export interface BoundSource {id:string;source_key:string;kind:'outlook'|'folder';mapping_id:string;definition:SourceMapping;connection_id:string;configuration:SourceConnection}
export interface IntakeClaim {lease_token:string;version:number;cursor:string|null;scan_state:NonNullable<SourcePage['scanState']>;initial_count:number;initial_complete:boolean}
export interface IntakePublication {publicationId:string;controlRevision:number}
const scoped = 'company_id=$1 AND created_by=$2 AND process_id=$3';
const values = (owner:SourceOwner) => [owner.company,owner.user,owner.process];
export const processSourceRepository = {
  async member(company:string,user:string):Promise<RequestUser|null> {
    return (await db.query<RequestUser>('SELECT id,company_id,role,is_verified FROM users WHERE id=$1 AND company_id=$2',[user,company])).rows[0]??null;
  },
  async connection(owner:SourceOwner,id:string):Promise<ProcessConnectionRecord|null> {
    return (await db.query<ProcessConnectionRecord>(`SELECT id,kind,configuration,status,created_at FROM process_source_connections WHERE ${scoped} AND id=$4`,[...values(owner),id])).rows[0] ?? null;
  },
  async binding(owner:SourceOwner,id:string):Promise<BoundSource|null> {
    const result = await db.query<BoundSource>(`SELECT b.id,b.source_key,b.kind,b.mapping_id,b.connection_id,m.definition,c.configuration FROM process_source_bindings b
      JOIN process_source_mappings m ON m.id=b.mapping_id JOIN process_source_connections c ON c.id=b.connection_id
      WHERE b.company_id=$1 AND b.created_by=$2 AND b.process_id=$3 AND b.id=$4`,[...values(owner),id]);
    return result.rows[0] ?? null;
  },
  async claim(owner:SourceOwner,binding:string,token:string):Promise<IntakeClaim|null> {
    const result = await db.query<IntakeClaim>(`INSERT INTO process_source_checkpoints(binding_id,process_id,company_id,created_by,lease_token,lease_until)
      SELECT $4,$3,$1,$2,$5,NOW()+INTERVAL '5 minutes' WHERE EXISTS(SELECT 1 FROM process_source_bindings WHERE ${scoped} AND id=$4)
      AND EXISTS(SELECT 1 FROM users WHERE id=$2 AND company_id=$1)
      ON CONFLICT(binding_id) DO UPDATE SET lease_token=$5,lease_until=NOW()+INTERVAL '5 minutes'
      WHERE process_source_checkpoints.company_id=$1 AND process_source_checkpoints.created_by=$2 AND process_source_checkpoints.process_id=$3
        AND (process_source_checkpoints.lease_until IS NULL OR process_source_checkpoints.lease_until<NOW())
        AND (process_source_checkpoints.retry_after IS NULL OR process_source_checkpoints.retry_after<=NOW())
      RETURNING lease_token,version,cursor,scan_state,initial_count,initial_complete`,[...values(owner),binding,token]);
    return result.rows[0] ?? null;
  },
  async permitted(owner:SourceOwner,binding:string,publication:IntakePublication):Promise<boolean> {
    return !!(await db.query(`SELECT p.id FROM process_publications p JOIN process_publication_bindings b ON b.publication_id=p.id
      WHERE p.company_id=$1 AND p.created_by=$2 AND p.process_id=$3 AND p.id=$4 AND p.control_revision=$5 AND p.active AND NOT p.paused AND b.binding_id=$6`,[...values(owner),publication.publicationId,publication.controlRevision,binding])).rowCount;
  },
  async commit(owner:SourceOwner,binding:BoundSource,claim:IntakeClaim,page:SourcePage,publication?:IntakePublication):Promise<number> {
    return processesRepository.transaction(async client => {
      const locked = await client.query(`SELECT binding_id FROM process_source_checkpoints WHERE ${scoped} AND binding_id=$4 AND lease_token=$5 AND version=$6 AND lease_until>NOW() FOR UPDATE`,[...values(owner),binding.id,claim.lease_token,claim.version]);
      if (!locked.rowCount) throw new AppError(409,'Prevzem vira je potekel.');
      if(publication) {
        const current=await client.query(`SELECT p.id FROM process_publications p JOIN process_publication_bindings b ON b.publication_id=p.id
          WHERE p.company_id=$1 AND p.created_by=$2 AND p.process_id=$3 AND p.id=$4 AND p.control_revision=$5 AND p.active AND NOT p.paused AND b.binding_id=$6 FOR SHARE OF p`,[...values(owner),publication.publicationId,publication.controlRevision,binding.id]);
        if(!current.rowCount) throw new AppError(409,'Objava vira je ustavljena ali spremenjena.');
      }
      const member = await client.query<RequestUser>('SELECT id,company_id,role,is_verified FROM users WHERE id=$1 AND company_id=$2 FOR SHARE',[owner.user,owner.company]);
      if (!member.rowCount) throw new AppError(403,'Članstvo lastnika vira ni več veljavno.');
      const context=buildRequestContext(member.rows[0],'process-source-commit');
      assertCapability(context,'workflow.run');
      if(binding.kind==='outlook') assertCapability(context,'integration.admin');
      const initialCount=claim.initial_count+(binding.kind==='outlook'&&!claim.initial_complete?page.envelopes.length:0);
      if(binding.kind==='outlook'&&!claim.initial_complete&&initialCount>=5000) throw new SourceAdapterError('Začetni poštni obseg dosega omejitev 5000 sporočil; izberite novejši časovni začetek ali ožjo mapo.','needs_mapping');
      const initialComplete=claim.initial_complete||(binding.kind==='outlook'&&!!page.cursor&&new URL(page.cursor).searchParams.has('$deltatoken'));
      let inserted = 0;
      for (const envelope of page.envelopes) {
        if (!envelope.identity || envelope.identity.length>500 || envelope.subject.length>2000 || envelope.body.length>20000 || envelope.attachments.length>6) throw new AppError(400,'Sporočilo presega dovoljene meje.');
        const hash = sourceContentHash(envelope);
        const previous = await client.query<{content_hash:string}>(`SELECT content_hash FROM process_source_receipts WHERE binding_id=$1 AND provider_identity=$2`,[binding.id,envelope.identity]);
        if (previous.rows.some(row=>row.content_hash===hash)) continue;
        const assets: {id:string|null;name:string;originalName:string;contentHash:string}[] = [];
        let evidenceError=envelope.error ?? null;
        for (const [index,attachment] of [...envelope.attachments,...(envelope.original ? [envelope.original] : [])].entries()) {
          if(!attachment.bytes.length || attachment.bytes.length>10*1024*1024) {
            evidenceError='Priponka je prazna ali presega dovoljene meje.';
            assets.push({id:null,name:'unavailable',originalName:attachment.name.slice(0,240),contentHash:sourceContentHash({...envelope,attachments:[],original:undefined})});continue;
          }
          let file;
          try {file=prepareProcessAsset(attachment.name,attachment.bytes);}
          catch {
            evidenceError='Ime priponke potrebuje pregled; izvirni bajti so zasebno ohranjeni.';
            file=prepareProcessAsset(`untrusted-attachment-${index+1}.bin`,attachment.bytes);
          }
          const result = await client.query<{id:string}>(`INSERT INTO process_private_assets(process_id,company_id,created_by,name,media_type,content_hash,byte_size,original)
            VALUES($3,$1,$2,$4,$5,$6,$7,$8) RETURNING id`,[...values(owner),file.name,file.mediaType,file.hash,file.bytes.length,file.bytes]);
          assets.push({id:result.rows[0].id,name:file.name,originalName:attachment.name.slice(0,240),contentHash:file.hash});
        }
        let status = envelope.deleted ? 'deleted' : evidenceError ? 'quarantined' : previous.rowCount && binding.definition.identity.correction==='review' ? 'needs_review' : 'pending';
        let normalized = null, provenance: unknown[] = [], error = evidenceError;
        if (!envelope.deleted && !error) {
          const textFiles = envelope.attachments.map((file,index)=>({...file,index})).filter(file=>/\.txt$/i.test(file.name));
          try {
            if (textFiles.length!==1) throw new AppError(400,'Izberite enolično TXT priponko za potrjeno preslikavo.');
            const file = textFiles[0],assetId=assets[file.index].id;
            if(!assetId) throw new AppError(400,'Izvirna priponka ni na voljo.');
            const mapped = previewSourceMapping(binding.definition,file.bytes,envelope,assetId);
            normalized = mapped.rows;provenance = mapped.provenance;
          } catch (failure) { status='quarantined';error=failure instanceof AppError ? failure.message : 'Preslikava vira ni uspela.'; }
        }
        await client.query(`INSERT INTO process_source_receipts(process_id,company_id,created_by,binding_id,provider_identity,content_hash,status,envelope,normalized,provenance,error)
          VALUES($3,$1,$2,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11)`,[...values(owner),binding.id,envelope.identity,hash,status,
          JSON.stringify({identity:envelope.identity,subject:envelope.subject,body:envelope.body,receivedAt:envelope.receivedAt,timestampBasis:envelope.timestampBasis ?? 'message-received',deleted:!!envelope.deleted,attachments:assets.slice(0,envelope.attachments.length),originalAssetId:envelope.original ? assets.at(-1)!.id : null,mappingId:binding.mapping_id}),JSON.stringify(normalized),JSON.stringify(provenance),error]);
        inserted++;
      }
      await client.query(`UPDATE process_source_checkpoints SET cursor=$7,scan_state=$8::jsonb,initial_count=$9,initial_complete=$10,version=version+1,lease_token=NULL,lease_until=NULL,retry_after=NULL,last_poll_at=NOW(),state='ready',last_error=NULL
        WHERE ${scoped} AND binding_id=$4 AND lease_token=$5 AND version=$6`,[...values(owner),binding.id,claim.lease_token,claim.version,page.cursor,JSON.stringify(page.scanState ?? {}),initialCount,initialComplete]);
      return inserted;
    });
  },
  async failed(owner:SourceOwner,binding:string,claim:IntakeClaim,state:SourceProbeState,message:string,retryAfter:number,resetCursor:boolean):Promise<void> {
    await db.query(`UPDATE process_source_checkpoints SET state=$7,last_error=$8,retry_after=NOW()+($9 * INTERVAL '1 second'),lease_token=NULL,lease_until=NULL,cursor=CASE WHEN $10 THEN NULL ELSE cursor END,initial_count=CASE WHEN $10 THEN 0 ELSE initial_count END,initial_complete=CASE WHEN $10 THEN FALSE ELSE initial_complete END
      WHERE ${scoped} AND binding_id=$4 AND lease_token=$5 AND version=$6`,[...values(owner),binding,claim.lease_token,claim.version,state,message.slice(0,1000),Math.min(3600,Math.max(1,retryAfter)),resetCursor]);
  },
};
