import { z } from 'zod';
import { validOperation, type DataOperation } from '../../core/program-runtime/dataOperations';
import { safeColumn } from '../../core/program-runtime/dataOperations';
import { validateLookup } from '../../core/program-runtime/lookup';
import {TemplateMapSchema} from './processes.template-contract';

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
export const AutomationSchema = z.object({
  schemaVersion:z.literal(1),
  bindings:z.array(z.discriminatedUnion('kind',[
    z.object({kind:z.literal('receipt'),sourceId:key,bindingId:z.string().uuid()}).strict(),
    z.object({kind:z.literal('catalog'),sourceId:key,catalogId:z.string().uuid()}).strict(),
  ])).min(1).max(12),
  assembly:z.discriminatedUnion('mode',[
    z.object({mode:z.literal('single')}).strict(),
    z.object({mode:z.literal('correlated'),primarySource:key,selection:z.enum(['latest-observed','as-of-primary']),updates:z.enum(['replace','review']),duplicates:z.enum(['error','collapse-identical']),
      keys:z.array(z.object({sourceId:key,columns:z.array(key).min(1).max(8)}).strict()).min(2).max(12)}).strict(),
  ]),
  lifecycle:z.object({dataset:key,identityColumns:z.array(key).min(1).max(8),stateColumn:key,
    transitions:z.array(z.object({from:z.string().max(80).nullable(),to:z.string().min(1).max(80)}).strict()).min(1).max(100)}).strict().optional(),
}).strict();
export type ProcessAutomation = z.infer<typeof AutomationSchema>;
const ProposedMappingSchema=z.object({sourceKey:key,definition:z.lazy(()=>SourceMappingSchema)}).strict();
export const ProposalSchema = z.object({
  name: label, summary: text,
  confirmed: z.array(text).max(40), assumptions: z.array(text).max(20),
  questions: z.array(z.object({ id: key, question: text, reason: text }).strict()).max(12),
  sources: z.array(SourceSchema).max(12),
  steps: z.array(z.discriminatedUnion('kind', [ProcessStepSchema, LookupStepSchema])).max(30),
  views: z.array(z.object({ id: key, name: label, source: key, kind: z.enum(['table', 'count', 'sum']), columns: z.array(key).max(80), valueColumn: key.optional() }).strict()).max(12),
  outputs: z.array(z.object({ id: key, name: label, source: key, format: z.enum(['csv', 'xlsx','template']), templateMapId:z.string().uuid().optional(), columns: z.array(z.object({ key, label }).strict()).max(80) }).strict().refine(output=>output.format==='template'?!!output.templateMapId&&output.columns.length===0:!output.templateMapId&&output.columns.length>0,'Use either standard columns or one original template map')).max(12),
  missingCapabilities: z.array(text).max(20),
  automation:AutomationSchema.optional(),
  setupDrafts:z.object({sourceMappings:z.array(ProposedMappingSchema).max(12),templateMaps:z.array(TemplateMapSchema).max(12)}).strict().optional(),
}).strict();
export type ProcessProposal = z.infer<typeof ProposalSchema>;
export const AttachmentSchema = z.object({ name: label, text: z.string().min(1).max(20000), assetId: z.string().uuid().optional() }).strict();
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
  catalog_versions?: Record<string, { id: string; revision: number; keyColumn: string; weights: ReferenceCatalog['weights'] }>;
}
export const RevisionSchema = z.object({ revision: z.number().int().nonnegative() }).strict();
export const TurnSchema = RevisionSchema.extend({ message: z.string().trim().min(1).max(12000), attachments: z.array(AttachmentSchema).max(6).default([]) }).strict();
export const RunSchema = z.object({ requestKey: z.string().uuid(), acceptedRevision: z.number().int().positive(),
  inputs: safeObject.pipe(z.record(key, RowsSchema)).refine(value => Object.keys(value).length <= 12, 'Too many sources'),
  catalogs: safeObject.pipe(z.record(key,z.string().uuid())).refine(value => Object.keys(value).length <= 12,'Too many catalogs').optional(),
}).strict();

export const SourceMappingSchema = z.object({
  schemaVersion: z.literal(1),
  encoding: z.enum(['utf-8', 'windows-1250', 'windows-1252']),
  layout: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('delimited'), delimiter: z.enum([';', ',', '\t', '|']), header: z.boolean(), columns: z.array(key).min(1).max(80) }).strict(),
    z.object({ kind: z.literal('fixed'), rowLength: z.number().int().min(1).max(20000), columns: z.array(z.object({ name: key, start: z.number().int().nonnegative(), length: z.number().int().min(1).max(4000) }).strict()).min(1).max(80) }).strict(),
  ]),
  fields: z.array(z.object({
    field: key, required: z.boolean(), trim: z.boolean(), conversion: z.enum(['text', 'number', 'iso-date']),
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('column'), column: key }).strict(),
      z.object({ kind: z.enum(['subject', 'body']), prefix: z.string().min(1).max(200), suffix: z.string().min(1).max(200).optional() }).strict(),
    ]),
  }).strict()).min(1).max(80),
  identity: z.object({ fields: z.array(key).min(1).max(8), correction: z.enum(['review', 'revision']) }).strict(),
}).strict().superRefine((mapping, ctx) => {
  const columns = mapping.layout.columns.map(column => typeof column === 'string' ? column : column.name);
  if (new Set(columns).size !== columns.length) ctx.addIssue({ code: 'custom', message: 'Duplicate source columns' });
  const names = mapping.fields.map(field => field.field);
  if (new Set(names).size !== names.length || new Set(mapping.identity.fields).size !== mapping.identity.fields.length || mapping.identity.fields.some(field => !names.includes(field))) ctx.addIssue({ code: 'custom', message: 'Invalid mapped fields or identity' });
  for (const field of mapping.fields) if (field.source.kind === 'column' && !columns.includes(field.source.column)) ctx.addIssue({ code: 'custom', message: 'Unknown mapped source column' });
  if (mapping.layout.kind === 'fixed') {
    const ordered = [...mapping.layout.columns].sort((a, b) => a.start - b.start);
    for (let i = 0; i < ordered.length; i++) if (ordered[i].start + ordered[i].length > mapping.layout.rowLength || (i > 0 && ordered[i - 1].start + ordered[i - 1].length > ordered[i].start)) ctx.addIssue({ code: 'custom', message: 'Overlapping or out-of-bounds fixed columns' });
  }
});
export type SourceMapping = z.infer<typeof SourceMappingSchema>;
export const SaveMappingSchema = z.object({ sourceKey: key, definition: SourceMappingSchema }).strict();
export const CatalogSchema = z.object({
  schemaVersion: z.literal(1), sourceKey: key, name: label, keyColumn: key,
  weights: z.array(z.object({ column: key, meaning: label, unit: z.enum(['kg', 't', 'g', 'lb']) }).strict()).max(20),
  rows: RowsSchema.min(1), sourceAssetId: z.string().uuid().optional(),
}).strict();
export type ReferenceCatalog = z.infer<typeof CatalogSchema>;
export const ConnectionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('outlook'), mailbox: z.string().email().max(320), folder: z.string().min(1).max(300), firstSyncAfter: z.iso.datetime(), backfill: z.literal('since-cutoff') }).strict(),
  z.object({ kind: z.literal('folder'), rootAlias: key, relativePath: z.string().max(500).refine(value => !value.startsWith('/') && !value.startsWith('\\') && !value.includes('..') && !value.includes(':') && !value.includes('\0'), 'Invalid relative path'),
    identityPolicy:z.enum(['file-path','internet-message-id']),timeBasis:z.enum(['message-received','file-modified']),messageEncoding:z.enum(['unicode-only','windows-1250','windows-1252']),
    firstSyncAfter: z.iso.datetime(), backfill: z.literal('since-cutoff') }).strict(),
]);
export type SourceConnection = z.infer<typeof ConnectionSchema>;
export const BindingSchema = z.object({ sourceKey: key, kind: z.enum(['outlook', 'folder']), connectionId: z.string().uuid(), mappingId: z.string().uuid() }).strict();
export interface ProcessMappingRecord { id: string; source_key: string; revision: number; definition: SourceMapping; created_at: string }
export interface ProcessCatalogRecord { id: string; source_key: string; revision: number; definition: ReferenceCatalog; created_at: string }
export interface ProcessConnectionRecord { id: string; kind: SourceConnection['kind']; configuration: SourceConnection; status: string; created_at: string }
export interface ProcessBindingRecord { id: string; source_key: string; kind: SourceConnection['kind']; connection_id: string; mapping_id: string; created_at: string }
export interface ProcessAsset { id: string; name: string; media_type: string; content_hash: string; byte_size: number; created_at: string; purpose?:'evidence'|'output'|'preview' }
export const MappingPreviewSchema = z.object({ mappingId: z.string().uuid(), assetId: z.string().uuid(),
  messageIdentity: z.string().min(1).max(500), subject: z.string().max(2000), body: z.string().max(20000), receivedAt: z.iso.datetime(),
}).strict();

/** Upgrade in memory only; accepted definitions and stored runs are immutable. */
export function versionedProposal(value: unknown): { schemaVersion: 1; definition: ProcessProposal } {
  return { schemaVersion: 1, definition: ProposalSchema.parse(value) };
}

/** Server-owned readiness; a model cannot label its own output executable. */
export function proposalIssues(proposal: ProcessProposal, resolvedSources: ReadonlySet<string> = new Set(),resolvedTemplates:ReadonlySet<string>=new Set()): string[] {
  const issues: string[] = [];
  const available = new Set<string>();
  for (const source of proposal.sources) {
    if (available.has(source.id)) issues.push(`Podvojen vir: ${source.id}`);
    available.add(source.id);
    if (new Set(source.fields).size !== source.fields.length) issues.push(`Podvojena polja vira: ${source.name}`);
    if (source.kind !== 'upload' && !resolvedSources.has(source.id)) issues.push(`Vir »${source.name}« potrebuje še adapter ${source.kind}.`);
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
  for(const output of proposal.outputs)if(output.format==='template'&&(!output.templateMapId||!resolvedTemplates.has(output.templateMapId)))issues.push(`Potrdite predogled izvirne predloge: ${output.name}`);
  if (proposal.questions.length) issues.push('Odgovorite na odprta vprašanja.');
  if (proposal.assumptions.length) issues.push('Razjasnite ali potrdite predpostavke v pogovoru.');
  issues.push(...proposal.missingCapabilities);
  return [...new Set(issues)];
}
