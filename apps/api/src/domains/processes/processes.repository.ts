import { db } from '../../core/db';
import type { PoolClient } from 'pg';
import type { ProcessRecord, ProcessProposal, ProcessMessage, ProcessRun, ProcessMappingRecord, ProcessCatalogRecord, ProcessConnectionRecord, ProcessBindingRecord, SourceMapping, SourceConnection, ReferenceCatalog, ProcessAsset } from './processes.contract';
import { AppError } from '../../core/errors/AppError';

const fields = 'id,name,revision,messages,proposal,accepted,accepted_revision,created_at,updated_at';
const scope = 'company_id=$1 AND created_by=$2';
export const processesRepository = {
  async list(company: string, user: string) {
    const { rows } = await db.query<Pick<ProcessRecord, 'id' | 'name' | 'revision' | 'accepted_revision' | 'updated_at'>>(
      `SELECT id,name,revision,accepted_revision,updated_at FROM process_designs WHERE ${scope} ORDER BY updated_at DESC,id DESC LIMIT 100`, [company, user]);
    return rows;
  },
  async create(company: string, user: string): Promise<ProcessRecord> {
    const { rows } = await db.query<ProcessRecord>(`INSERT INTO process_designs(company_id,created_by) VALUES($1,$2) RETURNING ${fields}`, [company, user]);
    return rows[0];
  },
  async get(company: string, user: string, id: string): Promise<ProcessRecord | null> {
    const { rows } = await db.query<ProcessRecord>(`SELECT ${fields} FROM process_designs WHERE ${scope} AND id=$3`, [company, user, id]);
    return rows[0] ?? null;
  },
  async save(company: string, user: string, id: string, revision: number, messages: ProcessMessage[], proposal: ProcessProposal): Promise<ProcessRecord | null> {
    const { rows } = await db.query<ProcessRecord>(`UPDATE process_designs SET name=$5,messages=$6::jsonb,proposal=$7::jsonb,revision=revision+1,updated_at=NOW()
      WHERE ${scope} AND id=$3 AND revision=$4 RETURNING ${fields}`, [company,user,id,revision,proposal.name,JSON.stringify(messages),JSON.stringify(proposal)]);
    return rows[0] ?? null;
  },
  async accept(company: string, user: string, id: string, revision: number): Promise<ProcessRecord | null> {
    const { rows } = await db.query<ProcessRecord>(`UPDATE process_designs SET accepted=proposal,accepted_revision=revision+1,revision=revision+1,updated_at=NOW()
      WHERE ${scope} AND id=$3 AND revision=$4 AND proposal IS NOT NULL RETURNING ${fields}`, [company,user,id,revision]);
    return rows[0] ?? null;
  },
  async runs(company: string, user: string, id: string): Promise<ProcessRun[]> {
    const { rows } = await db.query<ProcessRun>(`SELECT id,process_id,accepted_revision,status,definition,inputs,results,error,created_at,catalog_versions FROM process_design_runs
      WHERE ${scope} AND process_id=$3 ORDER BY created_at DESC,id DESC LIMIT 20`, [company,user,id]);
    return rows;
  },
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await db.connect();
    try { await client.query('BEGIN'); const result = await work(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  },
  async setup(company: string, user: string, process: string) {
    const values = [company, user, process];
    const filter = `${scope} AND process_id=$3`;
    const [mappings, catalogs, connections, bindings, assets] = await Promise.all([
      db.query<ProcessMappingRecord>(`SELECT id,source_key,revision,definition,created_at FROM process_source_mappings WHERE ${filter} ORDER BY revision DESC`, values),
      db.query<ProcessCatalogRecord>(`SELECT id,source_key,revision,definition,created_at FROM process_reference_catalogs WHERE ${filter} ORDER BY revision DESC`, values),
      db.query<ProcessConnectionRecord>(`SELECT id,kind,configuration,status,created_at FROM process_source_connections WHERE ${filter} ORDER BY created_at DESC`, values),
      db.query<ProcessBindingRecord>(`SELECT id,source_key,kind,connection_id,mapping_id,created_at FROM process_source_bindings WHERE ${filter} ORDER BY created_at DESC`, values),
      db.query<ProcessAsset>(`SELECT id,name,media_type,content_hash,byte_size,created_at,purpose FROM process_private_assets WHERE ${filter} ORDER BY created_at DESC LIMIT 200`, values),
    ]);
    return { mappings: mappings.rows, catalogs: catalogs.rows, connections: connections.rows, bindings: bindings.rows, assets: assets.rows };
  },
  async appendMapping(company: string, user: string, process: string, source: string, definition: SourceMapping): Promise<ProcessMappingRecord> {
    return this.transaction(async client => {
      await lockProcess(client, company, user, process);
      const result = await client.query<ProcessMappingRecord>(`INSERT INTO process_source_mappings(process_id,company_id,created_by,source_key,revision,definition)
        SELECT $3,$1,$2,$4,COALESCE(MAX(revision),0)+1,$5::jsonb FROM process_source_mappings WHERE ${scope} AND process_id=$3 AND source_key=$4
        RETURNING id,source_key,revision,definition,created_at`, [company,user,process,source,JSON.stringify(definition)]);
      return result.rows[0];
    });
  },
  async appendCatalog(company: string, user: string, process: string, definition: ReferenceCatalog): Promise<ProcessCatalogRecord> {
    return this.transaction(async client => {
      await lockProcess(client, company, user, process);
      if (definition.sourceAssetId) {
        const asset = await client.query(`SELECT id FROM process_private_assets WHERE ${scope} AND process_id=$3 AND id=$4`, [company,user,process,definition.sourceAssetId]);
        if (!asset.rowCount) throw new AppError(404, 'Izvirna datoteka ni najdena.');
      }
      const result = await client.query<ProcessCatalogRecord>(`INSERT INTO process_reference_catalogs(process_id,company_id,created_by,source_key,revision,definition,source_asset_id)
        SELECT $3,$1,$2,$4,COALESCE(MAX(revision),0)+1,$5::jsonb,$6 FROM process_reference_catalogs WHERE ${scope} AND process_id=$3 AND source_key=$4
        RETURNING id,source_key,revision,definition,created_at`, [company,user,process,definition.sourceKey,JSON.stringify(definition),definition.sourceAssetId ?? null]);
      return result.rows[0];
    });
  },
  async createConnection(company: string, user: string, process: string, definition: SourceConnection): Promise<ProcessConnectionRecord> {
    const result = await db.query<ProcessConnectionRecord>(`INSERT INTO process_source_connections(process_id,company_id,created_by,kind,configuration)
      VALUES($3,$1,$2,$4,$5::jsonb) RETURNING id,kind,configuration,status,created_at`, [company,user,process,definition.kind,JSON.stringify(definition)]);
    return result.rows[0];
  },
  async createBinding(company: string, user: string, process: string, source: string, kind: string, connection: string, mapping: string): Promise<ProcessBindingRecord> {
    const result = await db.query<ProcessBindingRecord>(`INSERT INTO process_source_bindings(process_id,company_id,created_by,source_key,kind,connection_id,mapping_id)
      SELECT $3,$1,$2,$4,$5,$6,$7 WHERE EXISTS(SELECT 1 FROM process_source_connections WHERE ${scope} AND process_id=$3 AND id=$6 AND kind=$5)
      AND EXISTS(SELECT 1 FROM process_source_mappings WHERE ${scope} AND process_id=$3 AND id=$7 AND source_key=$4)
      ON CONFLICT(process_id,source_key,connection_id,mapping_id) DO UPDATE SET source_key=EXCLUDED.source_key
      RETURNING id,source_key,kind,connection_id,mapping_id,created_at`, [company,user,process,source,kind,connection,mapping]);
    if (!result.rows[0]) throw new AppError(404, 'Povezava ali preslikava ni najdena.');
    return result.rows[0];
  },
  async mapping(company: string, user: string, process: string, id: string): Promise<ProcessMappingRecord | null> {
    const result = await db.query<ProcessMappingRecord>(`SELECT id,source_key,revision,definition,created_at FROM process_source_mappings WHERE ${scope} AND process_id=$3 AND id=$4`, [company,user,process,id]);
    return result.rows[0] ?? null;
  },
  async catalog(company: string, user: string, process: string, id: string): Promise<ProcessCatalogRecord | null> {
    const result = await db.query<ProcessCatalogRecord>(`SELECT id,source_key,revision,definition,created_at FROM process_reference_catalogs WHERE ${scope} AND process_id=$3 AND id=$4`, [company,user,process,id]);
    return result.rows[0] ?? null;
  },
  async assets(company: string, user: string, process: string, files: { name: string; mediaType: string; hash: string; bytes: Buffer }[]): Promise<ProcessAsset[]> {
    return this.transaction(async client => {
      await lockProcess(client,company,user,process);
      const saved: ProcessAsset[] = [];
      for (const file of files) {
        const result = await client.query<ProcessAsset>(`INSERT INTO process_private_assets(process_id,company_id,created_by,name,media_type,content_hash,byte_size,original)
          VALUES($3,$1,$2,$4,$5,$6,$7,$8) RETURNING id,name,media_type,content_hash,byte_size,created_at`, [company,user,process,file.name,file.mediaType,file.hash,file.bytes.length,file.bytes]);
        saved.push(result.rows[0]);
      }
      return saved;
    });
  },
  async asset(company: string, user: string, process: string, id: string): Promise<(ProcessAsset & { original: Buffer }) | null> {
    const result = await db.query<ProcessAsset & { original: Buffer }>(`SELECT id,name,media_type,content_hash,byte_size,created_at,original,purpose FROM process_private_assets WHERE ${scope} AND process_id=$3 AND id=$4`, [company,user,process,id]);
    return result.rows[0] ?? null;
  },
};

async function lockProcess(client: PoolClient, company: string, user: string, process: string): Promise<void> {
  const result = await client.query(`SELECT id FROM process_designs WHERE ${scope} AND id=$3 FOR UPDATE`, [company,user,process]);
  if (!result.rowCount) throw new AppError(404, 'Proces ni najden.');
}
