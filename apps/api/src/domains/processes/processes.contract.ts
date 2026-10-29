import { z } from 'zod';
import { validOperation, type DataOperation } from '../../core/program-runtime/dataOperations';
import { safeColumn } from '../../core/program-runtime/dataOperations';
import { validateLookup } from '../../core/program-runtime/lookup';

const key = z.string().min(1).max(80).refine(safeColumn, 'Invalid identifier');
const label = z.string().trim().min(1).max(300);
const text = z.string().trim().min(1).max(2000);
const scalar = z.union([z.string().max(4000), z.number().finite(), z.boolean(), z.null()]);
// Validate raw keys before Zod's record parser can discard __proto__.
const safeObject = z.custom<Record<string, unknown>>(value => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length <= 80 && Object.keys(value).every(name => name.length <= 80 && safeColumn(name)), 'Invalid object keys');
export const RowsSchema = z.array(safeObject.pipe(z.record(key, scalar))).max(2000);
const SourceSchema = z.object({ id: key, name: label, kind: z.enum(['upload', 'outlook', 'folder']), description: text, fields: z.array(key).min(1).max(80) }).strict();
const ProcessStepSchema = z.object({ id: key, label, kind: z.literal('process'), source: key,
  operation: z.custom<DataOperation>(value => validOperation(value) && value.op !== 'select', 'Unsupported data operation'),
}).strict();
const LookupStepSchema = z.object({ id: key, label, kind: z.literal('lookup'), source: key, reference: key,
  leftKey: key, rightKey: key, normalization: z.enum(['exact', 'trim', 'trim-upper']),
  columns: z.array(z.object({ from: key, into: key }).strict()).min(1).max(50),
  unmatched: z.enum(['keep', 'error']), statusColumn: key,
}).strict();
export const ProposalSchema = z.object({
  name: label, summary: text,
  confirmed: z.array(text).max(40), assumptions: z.array(text).max(20),
  questions: z.array(z.object({ id: key, question: text, reason: text }).strict()).max(12),
  sources: z.array(SourceSchema).max(12),
  steps: z.array(z.discriminatedUnion('kind', [ProcessStepSchema, LookupStepSchema])).max(30),
  views: z.array(z.object({ id: key, name: label, source: key, kind: z.enum(['table', 'count', 'sum']), columns: z.array(key).max(80), valueColumn: key.optional() }).strict()).max(12),
  outputs: z.array(z.object({ id: key, name: label, source: key, format: z.enum(['csv', 'xlsx']), columns: z.array(z.object({ key, label }).strict()).min(1).max(80) }).strict()).max(12),
  missingCapabilities: z.array(text).max(20),
}).strict();
export type ProcessProposal = z.infer<typeof ProposalSchema>;
export const AttachmentSchema = z.object({ name: label, text: z.string().min(1).max(20000) }).strict();
export type ProcessAttachment = z.infer<typeof AttachmentSchema>;
export interface ProcessMessage { role: 'user' | 'assistant'; text: string; attachments?: ProcessAttachment[] }
export interface ProcessRecord {
  id: string; name: string; revision: number; messages: ProcessMessage[];
  proposal: ProcessProposal | null; accepted: ProcessProposal | null;
  accepted_revision: number | null; created_at: string; updated_at: string;
}
export interface ProcessRun {
  id: string; process_id: string; accepted_revision: number; status: 'succeeded' | 'failed';
  inputs: Record<string, Record<string, unknown>[]>;
  definition: ProcessProposal; results: Record<string, Record<string, unknown>[]>;
  error: string | null; created_at: string;
}
export const RevisionSchema = z.object({ revision: z.number().int().nonnegative() }).strict();
export const TurnSchema = RevisionSchema.extend({ message: z.string().trim().min(1).max(12000), attachments: z.array(AttachmentSchema).max(6).default([]) }).strict();
export const RunSchema = z.object({ requestKey: z.string().uuid(), acceptedRevision: z.number().int().positive(), inputs: safeObject.pipe(z.record(key, RowsSchema)).refine(value => Object.keys(value).length <= 12, 'Too many sources') }).strict();

/** Server-owned readiness; a model cannot label its own output executable. */
export function proposalIssues(proposal: ProcessProposal): string[] {
  const issues: string[] = [];
  const available = new Set<string>();
  for (const source of proposal.sources) {
    if (available.has(source.id)) issues.push(`Podvojen vir: ${source.id}`);
    available.add(source.id);
    if (new Set(source.fields).size !== source.fields.length) issues.push(`Podvojena polja vira: ${source.name}`);
    if (source.kind !== 'upload') issues.push(`Vir »${source.name}« potrebuje še adapter ${source.kind}.`);
  }
  if (!proposal.sources.length) issues.push('Določite vsaj en vhodni vir.');
  for (const step of proposal.steps) {
    if (available.has(step.id)) issues.push(`Podvojen korak: ${step.id}`);
    if (!available.has(step.source)) issues.push(`Neznan ali poznejši vir koraka: ${step.label}`);
    if (step.kind === 'lookup' && !available.has(step.reference)) issues.push(`Neznan šifrant koraka: ${step.label}`);
    if (step.kind === 'lookup') {
      const invalid = validateLookup({ ...step, dataSource: { blockId: step.source }, lookupSource: { blockId: step.reference }, duplicates: 'error' });
      if (invalid) issues.push(`${step.label}: ${invalid}`);
    }
    available.add(step.id);
  }
  const ids = new Set<string>();
  for (const view of [...proposal.views, ...proposal.outputs]) {
    if (ids.has(view.id)) issues.push(`Podvojen pogled/izhod: ${view.id}`);
    ids.add(view.id);
    if (!available.has(view.source)) issues.push(`Neznan vir pogleda/izhoda: ${view.name}`);
    if ('kind' in view && view.kind === 'sum' && !view.valueColumn) issues.push(`Manjka stolpec vsote: ${view.name}`);
    if ('kind' in view && view.kind === 'table' && !view.columns.length) issues.push(`Izberite stolpce tabele: ${view.name}`);
  }
  if (!proposal.views.length && !proposal.outputs.length) issues.push('Določite vsaj en pogled ali izvoz.');
  if (proposal.questions.length) issues.push('Odgovorite na odprta vprašanja.');
  if (proposal.assumptions.length) issues.push('Razjasnite ali potrdite predpostavke v pogovoru.');
  issues.push(...proposal.missingCapabilities);
  return [...new Set(issues)];
}
