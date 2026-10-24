import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import type { WorkflowRow, WorkflowRunRow } from './workflows.types';

export interface ProgramExecution {
  run_id: string; tenant_id: string; workflow_id: string; created_by: string;
  program_id: string; input_snapshot_id: string; result_snapshot_id: string | null;
  node_id: string; definition: Record<string, unknown>; state: Record<string, unknown>;
}
export interface ProgramExecutionDetail { execution: ProgramExecution; run: WorkflowRunRow }
const available = `EXISTS (SELECT 1 FROM programs p WHERE p.id=e.program_id AND p.company_id=e.tenant_id AND p.archived_at IS NULL
  AND (p.project_id IS NULL OR EXISTS (SELECT 1 FROM projects pr WHERE pr.id=p.project_id AND pr.company_id=e.tenant_id AND pr.archived_at IS NULL)))
  AND EXISTS (SELECT 1 FROM program_execution_snapshots s WHERE s.id=e.input_snapshot_id AND s.company_id=e.tenant_id AND s.program_id=e.program_id AND s.created_by=e.created_by AND s.deleted_at IS NULL)`;

export const workflowProgramRepository = {
  async findRunByKey(client: PoolClient, tenant: string, workflow: string, key: string) {
    const { rows } = await client.query<{ id: string }>('SELECT id FROM workflow_runs WHERE tenant_id=$1 AND workflow_id=$2 AND idempotency_key=$3', [tenant, workflow, key]);
    return rows[0];
  },
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await db.connect();
    try { await client.query('BEGIN'); const result = await work(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  },
  async workflow(client: PoolClient, tenant: string, id: string) {
    const { rows } = await client.query<WorkflowRow>('SELECT * FROM workflows WHERE id=$1 AND tenant_id=$2 FOR UPDATE', [id, tenant]);
    return rows[0];
  },
  async source(client: PoolClient, tenant: string, user: string, program: string, snapshot: string) {
    const { rows } = await client.query<{ definition: Record<string, unknown>; state: Record<string, unknown> }>(`SELECT s.definition,s.state FROM program_execution_snapshots s
      JOIN programs p ON p.id=s.program_id AND p.company_id=s.company_id AND p.archived_at IS NULL
      WHERE s.id=$1 AND s.company_id=$2 AND s.created_by=$3 AND s.program_id=$4 AND s.deleted_at IS NULL
      AND (p.project_id IS NULL OR EXISTS (SELECT 1 FROM projects pr WHERE pr.id=p.project_id AND pr.company_id=$2 AND pr.archived_at IS NULL))`, [snapshot, tenant, user, program]);
    return rows[0];
  },
  async insert(client: PoolClient, data: Omit<ProgramExecution, 'result_snapshot_id'>) {
    await client.query(`INSERT INTO workflow_program_executions
      (run_id,tenant_id,workflow_id,created_by,program_id,input_snapshot_id,node_id,definition,state)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [data.run_id, data.tenant_id, data.workflow_id, data.created_by,
      data.program_id, data.input_snapshot_id, data.node_id, JSON.stringify(data.definition), JSON.stringify(data.state)]);
  },
  async get(client: PoolClient, tenant: string, user: string, workflow: string, id: string): Promise<ProgramExecutionDetail | null> {
    const { rows } = await client.query<ProgramExecution>(`SELECT e.* FROM workflow_program_executions e
      WHERE e.run_id=$1 AND e.workflow_id=$2 AND e.tenant_id=$3 AND e.created_by=$4 AND ${available} FOR UPDATE OF e`, [id, workflow, tenant, user]);
    if (!rows[0]) return null;
    const runs = await client.query<WorkflowRunRow>('SELECT * FROM workflow_runs WHERE id=$1 AND tenant_id=$2 AND workflow_id=$3 AND created_by=$4', [id, tenant, workflow, user]);
    return runs.rows[0] ? { execution: rows[0], run: runs.rows[0] } : null;
  },
  async result(client: PoolClient, execution: ProgramExecution, results: unknown): Promise<string> {
    const { rows } = await client.query<{ id: string }>(`INSERT INTO program_execution_snapshots
      (company_id,created_by,program_id,request_key,label,status,definition,state,results)
      VALUES ($1,$2,$3,$4,$5,'final',$6,$7,$8) RETURNING id`, [execution.tenant_id, execution.created_by,
      execution.program_id, execution.run_id, `Avtomatizacija ${execution.run_id}`, JSON.stringify(execution.definition), JSON.stringify(execution.state), JSON.stringify(results)]);
    await client.query('UPDATE workflow_program_executions SET result_snapshot_id=$2 WHERE run_id=$1', [execution.run_id, rows[0].id]);
    return rows[0].id;
  },
};
