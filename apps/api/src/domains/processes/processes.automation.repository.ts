import type {PoolClient} from 'pg';
import {db} from '../../core/db';
import type {RequestUser} from '../../core/auth/request-context';
import type {SourceOwner} from './processes.source-repository';
import type {FrozenBinding,ProcessPublication,AutomationJob,AutomationReceipt,RecordEvent} from './processes.automation';
import type {ProcessProposal} from './processes.contract';

const scope='company_id=$1 AND created_by=$2 AND process_id=$3';
const params=(owner:SourceOwner)=>[owner.company,owner.user,owner.process];
export const processAutomationRepository={
  async installed():Promise<boolean> {
    return !!(await db.query<{ready:boolean}>("SELECT to_regclass('public.process_template_previews') IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='process_artifact_intents' AND column_name='attempts') AS ready")).rows[0]?.ready;
  },
  async member(client:PoolClient|typeof db,owner:SourceOwner):Promise<RequestUser|null> {
    return (await client.query<RequestUser>('SELECT id,company_id,role,is_verified FROM users WHERE id=$1 AND company_id=$2 FOR SHARE',[owner.user,owner.company])).rows[0]??null;
  },
  async outlookConnected(client:PoolClient,owner:SourceOwner):Promise<boolean> {
    return !!(await client.query("SELECT id FROM connections WHERE tenant_id=$1 AND connector_id='outlook' AND status='connected' AND enabled=TRUE AND credentials_json IS NOT NULL",[owner.company])).rowCount;
  },
  async lockDesign(client:PoolClient,owner:SourceOwner):Promise<number|null> {
    const row=(await client.query<{accepted_revision:number}>(`SELECT accepted_revision FROM process_designs WHERE company_id=$1 AND created_by=$2 AND id=$3 FOR UPDATE`,params(owner))).rows[0];return row?.accepted_revision??null;
  },
  async request(owner:SourceOwner,key:string,client:PoolClient|typeof db=db):Promise<ProcessPublication|null> {
    return (await client.query<ProcessPublication>(`SELECT * FROM process_publications WHERE ${scope} AND request_key=$4`,[...params(owner),key])).rows[0]??null;
  },
  async publication(owner:SourceOwner,id:string,client:PoolClient|typeof db=db):Promise<ProcessPublication|null> {
    return (await client.query<ProcessPublication>(`SELECT * FROM process_publications WHERE ${scope} AND id=$4`,[...params(owner),id])).rows[0]??null;
  },
  async active(owner:SourceOwner,client:PoolClient|typeof db=db):Promise<ProcessPublication|null> {
    return (await client.query<ProcessPublication>(`SELECT * FROM process_publications WHERE ${scope} AND active`,params(owner))).rows[0]??null;
  },
  async supersede(client:PoolClient,owner:SourceOwner):Promise<void> {
    await client.query(`UPDATE process_publications SET active=FALSE,control_revision=control_revision+1 WHERE ${scope} AND active`,params(owner));
    await client.query(`UPDATE process_automation_jobs SET status='cancelled',lease_token=NULL,lease_until=NULL WHERE ${scope} AND status IN ('waiting','pending','running')`,params(owner));
  },
  async append(client:PoolClient,owner:SourceOwner,input:{acceptedRevision:number;requestKey:string;activateAfter:string},hash:string,definition:ProcessProposal,bindings:FrozenBinding[]):Promise<ProcessPublication> {
    return (await client.query<ProcessPublication>(`INSERT INTO process_publications(process_id,company_id,created_by,revision,accepted_revision,request_key,fingerprint,definition,bindings,activation_cutoff)
      SELECT $3,$1,$2,COALESCE(MAX(revision),0)+1,$4,$5,$6,$7::jsonb,$8::jsonb,$9 FROM process_publications WHERE ${scope} RETURNING *`,[...params(owner),input.acceptedRevision,input.requestKey,hash,JSON.stringify(definition),JSON.stringify(bindings),input.activateAfter])).rows[0];
  },
  async link(client:PoolClient,owner:SourceOwner,publication:string,binding:FrozenBinding):Promise<void> {
    await client.query(`INSERT INTO process_publication_bindings(publication_id,process_id,company_id,created_by,source_key,binding_id,catalog_id) VALUES($4,$3,$1,$2,$5,$6,$7)`,[...params(owner),publication,binding.sourceId,binding.kind==='receipt'?binding.binding.id:null,binding.kind==='catalog'?binding.catalog.id:null]);
  },
  async pause(client:PoolClient,owner:SourceOwner,input:{publicationId:string;controlRevision:number;paused:boolean}):Promise<ProcessPublication|null> {
    return (await client.query<ProcessPublication>(`UPDATE process_publications SET paused=$6,control_revision=control_revision+1 WHERE ${scope} AND id=$4 AND control_revision=$5 AND active RETURNING *`,[...params(owner),input.publicationId,input.controlRevision,input.paused])).rows[0]??null;
  },
  async status(owner:SourceOwner) {
    const [publications,jobs,receipts,checkpoints,reviews,outputs]=await Promise.all([
      db.query<Pick<ProcessPublication,'id'|'revision'|'accepted_revision'|'activation_cutoff'|'active'|'paused'|'control_revision'|'created_at'>>(`SELECT id,revision,accepted_revision,activation_cutoff,active,paused,control_revision,created_at FROM process_publications WHERE ${scope} ORDER BY revision DESC LIMIT 20`,params(owner)),
      db.query<Pick<AutomationJob,'id'|'order_key'|'publication_id'|'identity'|'status'|'error'|'attempts'|'created_at'|'completed_at'>>(`SELECT id,order_key,publication_id,identity,status,error,attempts,created_at,completed_at FROM process_automation_jobs WHERE ${scope} ORDER BY order_key DESC LIMIT 20`,params(owner)),
      db.query(`SELECT r.id,r.binding_id,r.provider_identity,r.status,r.error,r.created_at,
        (SELECT p.status FROM process_publication_receipts p WHERE p.receipt_id=r.id ORDER BY p.created_at DESC LIMIT 1) AS processing_status
        FROM process_source_receipts r WHERE ${scope} ORDER BY r.created_at DESC LIMIT 50`,params(owner)),
      db.query(`SELECT binding_id,state,last_error,retry_after,last_poll_at FROM process_source_checkpoints WHERE ${scope}`,params(owner)),
      db.query(`SELECT publication_id,receipt_id,status,error FROM process_publication_receipts WHERE ${scope} AND status='needs_review' LIMIT 100`,params(owner)),
      db.query(`SELECT id,job_id,output_id,status,asset_id,error FROM process_artifact_intents WHERE ${scope} ORDER BY created_at DESC LIMIT 100`,params(owner)),
    ]);
    return {publications:publications.rows,jobs:jobs.rows,receipts:receipts.rows,checkpoints:checkpoints.rows,reviews:reviews.rows,outputs:outputs.rows};
  },
  async duePublications():Promise<ProcessPublication[]> {
    return (await db.query<ProcessPublication>('SELECT * FROM process_publications WHERE active AND NOT paused ORDER BY last_sweep_at ASC NULLS FIRST,created_at,id LIMIT 20')).rows;
  },
  async touchSweep(owner:SourceOwner,id:string):Promise<void> {
    await db.query(`UPDATE process_publications SET last_sweep_at=NOW() WHERE ${scope} AND id=$4`,[...params(owner),id]);
  },
  async lockedPublication(client:PoolClient,owner:SourceOwner,id:string):Promise<ProcessPublication|null> {
    return (await client.query<ProcessPublication>(`SELECT * FROM process_publications WHERE ${scope} AND id=$4 AND active AND NOT paused FOR UPDATE`,[...params(owner),id])).rows[0]??null;
  },
  async pendingReceipts(owner:SourceOwner,publication:ProcessPublication):Promise<AutomationReceipt[]> {
    return (await db.query<AutomationReceipt>(`SELECT r.* FROM process_source_receipts r JOIN process_publication_bindings b ON b.binding_id=r.binding_id AND b.publication_id=$4
      LEFT JOIN process_publication_receipts p ON p.receipt_id=r.id AND p.publication_id=$4
      WHERE r.company_id=$1 AND r.created_by=$2 AND r.process_id=$3 AND r.status='pending' AND (p.receipt_id IS NULL OR p.status='approved')
        AND (r.envelope->>'receivedAt')::timestamptz >= $5 ORDER BY r.created_at,r.id LIMIT 20`,[...params(owner),publication.id,publication.activation_cutoff])).rows;
  },
  async lockedReceipt(client:PoolClient,owner:SourceOwner,id:string):Promise<AutomationReceipt|null> {
    return (await client.query<AutomationReceipt>(`SELECT * FROM process_source_receipts WHERE ${scope} AND id=$4 FOR UPDATE`,[...params(owner),id])).rows[0]??null;
  },
  async receiptAcknowledgement(client:PoolClient,publication:string,receipt:string):Promise<{status:string}|null> {
    return (await client.query<{status:string}>('SELECT status FROM process_publication_receipts WHERE publication_id=$1 AND receipt_id=$2',[publication,receipt])).rows[0]??null;
  },
  async acknowledge(client:PoolClient,owner:SourceOwner,publication:string,receipt:string,status:string,error:string|null):Promise<void> {
    await client.query(`INSERT INTO process_publication_receipts(publication_id,receipt_id,process_id,company_id,created_by,status,error) VALUES($4,$5,$3,$1,$2,$6,$7)
      ON CONFLICT(publication_id,receipt_id) DO UPDATE SET status=EXCLUDED.status,error=EXCLUDED.error`,[...params(owner),publication,receipt,status,error]);
  },
  async quarantineReceipt(client:PoolClient,owner:SourceOwner,receipt:string,error:string):Promise<void> {
    await client.query(`UPDATE process_source_receipts SET status='quarantined',error=$5 WHERE ${scope} AND id=$4`,[...params(owner),receipt,error]);
  },
  async appendEvents(client:PoolClient,owner:SourceOwner,publication:string,receipt:AutomationReceipt,source:string,groups:{identity:string;identity_values:unknown[];rows:Record<string,unknown>[];content_hash:string}[]):Promise<void> {
    await client.query(`INSERT INTO process_record_events(publication_id,receipt_id,binding_id,process_id,company_id,created_by,source_key,identity,identity_values,rows,observed_at,content_hash)
      SELECT $4,$5,$6,$3,$1,$2,$7,x.identity,x.identity_values,x.rows,$8,x.content_hash FROM jsonb_to_recordset($9::jsonb) AS x(identity TEXT,identity_values JSONB,rows JSONB,content_hash TEXT)
      ON CONFLICT(publication_id,receipt_id,source_key,identity) DO NOTHING`,[...params(owner),publication,receipt.id,receipt.binding_id,source,receipt.envelope.receivedAt,JSON.stringify(groups)]);
  },
  async heads(client:PoolClient,publication:string,identities:string[],primary:string|null=null,asOf=false):Promise<RecordEvent[]> {
    return (await client.query<RecordEvent>(`WITH primary_heads AS (
      SELECT DISTINCT ON(e.identity) e.identity,e.observed_at FROM process_record_events e JOIN process_publication_receipts p ON p.publication_id=e.publication_id AND p.receipt_id=e.receipt_id
      JOIN process_source_receipts r ON r.id=e.receipt_id WHERE e.publication_id=$1 AND e.identity=ANY($2::text[]) AND e.source_key=$3 AND p.status='bound'
      ORDER BY e.identity,e.observed_at DESC,r.created_at DESC,e.id DESC)
      SELECT DISTINCT ON(e.identity,e.source_key) e.* FROM process_record_events e JOIN process_publication_receipts p ON p.publication_id=e.publication_id AND p.receipt_id=e.receipt_id
      JOIN process_source_receipts r ON r.id=e.receipt_id LEFT JOIN primary_heads h ON h.identity=e.identity
      WHERE e.publication_id=$1 AND e.identity=ANY($2::text[]) AND p.status='bound' AND (NOT $4 OR e.source_key=$3 OR h.observed_at IS NULL OR e.observed_at<=h.observed_at)
      ORDER BY e.identity,e.source_key,e.observed_at DESC,r.created_at DESC,e.id DESC`,[publication,identities,primary,asOf])).rows;
  },
  async ensureJob(client:PoolClient,owner:SourceOwner,publication:ProcessPublication,identity:string,logicalKey:string,inputs:Record<string,Record<string,unknown>[]>,provenance:Record<string,unknown>,status:'waiting'|'pending'|'quarantined',error:string|null):Promise<AutomationJob|null> {
    return (await client.query<AutomationJob>(`INSERT INTO process_automation_jobs(publication_id,process_id,company_id,created_by,identity,logical_key,definition,inputs,provenance,status,error)
      VALUES($4,$3,$1,$2,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11) ON CONFLICT(publication_id,logical_key) DO UPDATE SET provenance=EXCLUDED.provenance,error=EXCLUDED.error
      WHERE process_automation_jobs.status='waiting' AND EXCLUDED.status='waiting' RETURNING *`,[...params(owner),publication.id,identity,logicalKey,JSON.stringify(publication.definition),JSON.stringify(inputs),JSON.stringify(provenance),status,error])).rows[0]??null;
  },
  async supersedeWaiting(client:PoolClient,publication:string,identity:string):Promise<void> {
    await client.query("UPDATE process_automation_jobs SET status='superseded' WHERE publication_id=$1 AND identity=$2 AND status='waiting'",[publication,identity]);
  },
  async claimJob(client:PoolClient,owner:SourceOwner,publication:ProcessPublication,token:string):Promise<AutomationJob|null> {
    await client.query(`UPDATE process_automation_jobs SET status='quarantined',error='Prevzem je potekel po največjem številu poskusov.',lease_token=NULL,lease_until=NULL WHERE ${scope} AND publication_id=$4 AND status='running' AND lease_until<NOW() AND attempts>=3`,[...params(owner),publication.id]);
    const result=await client.query<AutomationJob>(`WITH candidate AS (
      SELECT j.id FROM process_automation_jobs j WHERE j.company_id=$1 AND j.created_by=$2 AND j.process_id=$3 AND j.publication_id=$4
      AND (j.status='pending' OR (j.status='running' AND j.lease_until<NOW())) AND j.attempts<3 AND (j.retry_after IS NULL OR j.retry_after<=NOW())
      AND NOT EXISTS(SELECT 1 FROM process_automation_jobs earlier WHERE earlier.publication_id=j.publication_id AND earlier.identity=j.identity AND earlier.order_key<j.order_key AND earlier.status IN ('pending','running'))
      ORDER BY j.order_key FOR UPDATE SKIP LOCKED LIMIT 1)
      UPDATE process_automation_jobs j SET status='running',attempts=attempts+1,lease_token=$5,lease_until=NOW()+INTERVAL '2 minutes',control_revision=$6
      FROM candidate WHERE j.id=candidate.id RETURNING j.*`,[...params(owner),publication.id,token,publication.control_revision]);return result.rows[0]??null;
  },
  async job(owner:SourceOwner,id:string,client:PoolClient|typeof db=db):Promise<AutomationJob|null> {
    return (await client.query<AutomationJob>(`SELECT * FROM process_automation_jobs WHERE ${scope} AND id=$4`,[...params(owner),id])).rows[0]??null;
  },
  async finish(client:PoolClient,owner:SourceOwner,job:AutomationJob,results:Record<string,Record<string,unknown>[]>):Promise<AutomationJob|null> {
    return (await client.query<AutomationJob>(`UPDATE process_automation_jobs SET status='succeeded',results=$6::jsonb,error=NULL,completed_at=NOW(),lease_token=NULL,lease_until=NULL
      WHERE ${scope} AND id=$4 AND lease_token=$5 AND status='running' AND lease_until>NOW() RETURNING *`,[...params(owner),job.id,job.lease_token,JSON.stringify(results)])).rows[0]??null;
  },
  async fail(owner:SourceOwner,job:AutomationJob,error:string):Promise<void> {
    await db.query(`UPDATE process_automation_jobs SET status=CASE WHEN attempts>=3 THEN 'quarantined' ELSE 'pending' END,error=$6,lease_token=NULL,lease_until=NULL,retry_after=NOW()+(LEAST(300,5*power(2,attempts)) * INTERVAL '1 second')
      WHERE ${scope} AND id=$4 AND lease_token=$5 AND status='running'`,[...params(owner),job.id,job.lease_token,error.slice(0,2000)]);
  },
  async defer(owner:SourceOwner,publication:string,error:string):Promise<void> {
    await db.query(`UPDATE process_automation_jobs SET error=$5,retry_after=NOW()+INTERVAL '30 seconds' WHERE ${scope} AND publication_id=$4 AND status='pending'`,[...params(owner),publication,error.slice(0,1000)]);
  },
  async retry(client:PoolClient,owner:SourceOwner,id:string):Promise<AutomationJob|null> {
    return (await client.query<AutomationJob>(`UPDATE process_automation_jobs SET status='pending',attempts=0,retry_after=NULL,error=NULL,lease_token=NULL,lease_until=NULL WHERE ${scope} AND id=$4 AND status='quarantined' RETURNING *`,[...params(owner),id])).rows[0]??null;
  },
  async intents(client:PoolClient,owner:SourceOwner,job:AutomationJob):Promise<void> {
    for(const output of job.definition.outputs) await client.query(`INSERT INTO process_artifact_intents(job_id,process_id,company_id,created_by,output_id,definition,provenance) VALUES($4,$3,$1,$2,$5,$6::jsonb,$7::jsonb) ON CONFLICT(job_id,output_id) DO NOTHING`,[...params(owner),job.id,output.id,JSON.stringify(output),JSON.stringify(job.provenance)]);
  },
  async lifecycleHead(client:PoolClient,publication:string,identity:string):Promise<{state:string;order_key:string}|null> {
    return (await client.query<{state:string;order_key:string}>('SELECT state,order_key FROM process_lifecycle_heads WHERE publication_id=$1 AND identity=$2 FOR UPDATE',[publication,identity])).rows[0]??null;
  },
  async lifecycle(client:PoolClient,job:AutomationJob,identity:string,before:string|null,state:string):Promise<void> {
    await client.query('INSERT INTO process_lifecycle_events(publication_id,job_id,identity,previous_state,state) VALUES($1,$2,$3,$4,$5) ON CONFLICT(job_id,identity) DO NOTHING',[job.publication_id,job.id,identity,before,state]);
    await client.query(`INSERT INTO process_lifecycle_heads(publication_id,identity,state,job_id,order_key) VALUES($1,$2,$3,$4,$5) ON CONFLICT(publication_id,identity) DO UPDATE SET state=EXCLUDED.state,job_id=EXCLUDED.job_id,order_key=EXCLUDED.order_key WHERE process_lifecycle_heads.order_key<EXCLUDED.order_key`,[job.publication_id,identity,state,job.id,job.order_key]);
  },
  async review(client:PoolClient,owner:SourceOwner,receipt:string,publication:string|undefined,decision:'accept'|'ignore'):Promise<void> {
    await client.query(`INSERT INTO process_receipt_reviews(process_id,company_id,created_by,receipt_id,publication_id,decision) VALUES($3,$1,$2,$4,$5,$6)`,[...params(owner),receipt,publication??null,decision]);
    if(publication) await client.query(`UPDATE process_publication_receipts SET status=$6,error=NULL WHERE ${scope} AND publication_id=$4 AND receipt_id=$5 AND status='needs_review'`,[...params(owner),publication,receipt,decision==='accept'?'approved':'ignored']);
    else await client.query(`UPDATE process_source_receipts SET status=$5,error=NULL WHERE ${scope} AND id=$4 AND status='needs_review'`,[...params(owner),receipt,decision==='accept'?'pending':'quarantined']);
  },
};
