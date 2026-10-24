import { db } from '../../core/db';

export interface ExecutionSnapshotMeta { id: string; label: string; status: 'draft' | 'final'; created_at: string }
export interface ExecutionSnapshot extends ExecutionSnapshotMeta { definition: Record<string, unknown>; state: Record<string, unknown>; results: Record<string, unknown> }
const activeProgram = `EXISTS (SELECT 1 FROM programs p WHERE p.id = s.program_id AND p.company_id = s.company_id AND p.archived_at IS NULL
  AND (p.project_id IS NULL OR EXISTS (SELECT 1 FROM projects pr WHERE pr.id = p.project_id AND pr.company_id = s.company_id AND pr.archived_at IS NULL)))`;
export const programSnapshotsRepository = {
  async list(company: string, user: string, program: string): Promise<ExecutionSnapshotMeta[]> {
    const { rows } = await db.query<ExecutionSnapshotMeta>(`SELECT s.id,s.label,s.status,s.created_at FROM program_execution_snapshots s
      WHERE s.company_id=$1 AND s.created_by=$2 AND s.program_id=$3 AND s.deleted_at IS NULL AND ${activeProgram} ORDER BY s.created_at DESC,s.id DESC LIMIT 100`, [company, user, program]);
    return rows;
  },
  async get(company: string, user: string, program: string, id: string): Promise<ExecutionSnapshot | null> {
    const { rows } = await db.query<ExecutionSnapshot>(`SELECT s.id,s.label,s.status,s.created_at,s.definition,s.state,s.results FROM program_execution_snapshots s
      WHERE s.company_id=$1 AND s.created_by=$2 AND s.program_id=$3 AND s.id=$4 AND s.deleted_at IS NULL AND ${activeProgram}`, [company, user, program, id]);
    return rows[0] ?? null;
  },
  async save(company: string, user: string, program: string, data: { requestKey: string; label: string; status: string; definition: unknown; state: unknown; results: unknown }): Promise<ExecutionSnapshotMeta | null> {
    const { rows } = await db.query<ExecutionSnapshotMeta>(`INSERT INTO program_execution_snapshots AS s
      (company_id,created_by,program_id,request_key,label,status,definition,state,results)
      SELECT $1,$2,p.id,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb FROM programs p
      WHERE p.id=$3 AND p.company_id=$1 AND p.archived_at IS NULL
      AND (p.project_id IS NULL OR EXISTS (SELECT 1 FROM projects pr WHERE pr.id=p.project_id AND pr.company_id=$1 AND pr.archived_at IS NULL))
      ON CONFLICT (program_id,created_by,request_key) DO UPDATE SET request_key=EXCLUDED.request_key
      WHERE s.company_id=$1 AND s.deleted_at IS NULL
      RETURNING id,label,status,created_at`, [company, user, program, data.requestKey, data.label, data.status, JSON.stringify(data.definition), JSON.stringify(data.state), JSON.stringify(data.results)]);
    return rows[0] ?? null;
  },
  async remove(company: string, user: string, program: string, id: string): Promise<boolean> {
    const { rowCount } = await db.query(`UPDATE program_execution_snapshots s SET deleted_at=NOW()
      WHERE s.company_id=$1 AND s.created_by=$2 AND s.program_id=$3 AND s.id=$4 AND s.deleted_at IS NULL AND ${activeProgram}`, [company, user, program, id]);
    return !!rowCount;
  },
};
