import type { PoolClient } from 'pg';
import type { CollectionRecordRow } from '../records/records.types';

export const dispatchPlanningRepository = {
  async lockRecord(client: PoolClient, companyId: string, id: string, kind: string): Promise<CollectionRecordRow | null> {
    const { rows } = await client.query<CollectionRecordRow>(
      `SELECT r.* FROM collection_records r JOIN data_collections c ON c.id = r.collection_id AND c.company_id = r.company_id
       WHERE r.id = $1 AND r.company_id = $2 AND lower(c.name) = $3 FOR UPDATE OF r`, [id, companyId, kind],
    );
    return rows[0] ?? null;
  },
  async relatedRecords(client: PoolClient, companyId: string, loadId: string, ids: string[], kind: string): Promise<CollectionRecordRow[]> {
    const { rows } = await client.query<CollectionRecordRow>(
      `SELECT r.* FROM collection_records r JOIN data_collections c ON c.id = r.collection_id AND c.company_id = r.company_id
       WHERE r.company_id = $1 AND lower(c.name) = $2
         AND (r.props->>'load' = $3 OR r.props->'load' @> to_jsonb(ARRAY[$3]::text[]) OR r.id::text = ANY($4::text[]))
       ORDER BY r.id FOR UPDATE OF r`, [companyId, kind, loadId, ids],
    );
    return rows;
  },
  async findCollectionId(client: PoolClient, companyId: string, kind: string): Promise<string | null> {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM data_collections WHERE company_id = $1 AND lower(name) = $2 AND archived_at IS NULL ORDER BY created_at LIMIT 1`,
      [companyId, kind],
    );
    return rows[0]?.id ?? null;
  },
};
