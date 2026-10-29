import { db } from '../../core/db';
import type { PoolClient } from 'pg';
import type { ProcessRecord, ProcessProposal, ProcessMessage, ProcessRun } from './processes.contract';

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
    const { rows } = await db.query<ProcessRun>(`SELECT id,process_id,accepted_revision,status,definition,inputs,results,error,created_at FROM process_design_runs
      WHERE ${scope} AND process_id=$3 ORDER BY created_at DESC,id DESC LIMIT 20`, [company,user,id]);
    return rows;
  },
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await db.connect();
    try { await client.query('BEGIN'); const result = await work(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  },
};
