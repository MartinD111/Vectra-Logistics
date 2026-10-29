import { apiFetch } from './client';
export type { ProcessRecord, ProcessProposal, ProcessAttachment, ProcessRun } from '../../../../api/src/domains/processes/processes.contract';
import type { ProcessRecord, ProcessAttachment, ProcessRun } from '../../../../api/src/domains/processes/processes.contract';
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
};
