import { z } from 'zod';
import { AppError } from '../../core/errors/AppError';
import { projectsService } from './projects.service';
import { programSnapshotsRepository } from './program-snapshots.repository';

const row = z.record(z.string().max(200), z.unknown());
const SnapshotShape = z.object({
  requestKey: z.uuid(), label: z.string().trim().min(1).max(200), status: z.enum(['draft', 'final']),
  definition: z.object({ version: z.literal(2), meta: row, blocks: z.array(row).max(200) }).strict(),
  state: z.object({ inputs: z.record(z.string().max(128), z.array(row).max(50000)), vars: row, records: z.array(row).max(50000), pluginOutputs: z.record(z.string(), z.array(row).max(50000)) }).strict(),
  results: z.object({ outputOf: z.record(z.string(), z.array(row).max(50000)), vars: row }).strict(),
}).strict().superRefine((value, ctx) => {
  if (value.definition.blocks.some(block => ['code', 'plugin'].includes(String(block.kind)) || block.kind === 'transform' && Array.isArray(block.steps) && block.steps.some(step => !!step && typeof step === 'object' && (step as {op?: unknown}).op === 'code'))) ctx.addIssue({ code: 'custom', message: 'Executable blocks cannot be restored from execution snapshots' });
});
export const SaveSnapshotSchema = z.preprocess((value, ctx) => {
  let nodes = 0;
  const safe = (v: unknown, depth = 0): boolean => {
    if (++nodes > 500000 || depth > 24) return false;
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
    if (typeof v === 'number') return Number.isFinite(v);
    if (Array.isArray(v)) return v.every(item => safe(item, depth + 1));
    if (v && typeof v === 'object') return Object.entries(v).every(([key, item]) => !['__proto__', 'constructor', 'prototype'].includes(key) && safe(item, depth + 1));
    return false;
  };
  if (!safe(value)) { ctx.addIssue({ code: 'custom', message: 'Invalid or oversized snapshot data' }); return z.NEVER; }
  return value;
}, SnapshotShape);
const uuid = (value: string) => { if (!z.uuid().safeParse(value).success) throw new AppError(400, 'Invalid snapshot or program identifier'); };
export const programSnapshotsService = {
  async list(company: string, user: string, program: string) {
    uuid(program); await projectsService.getProgram(program, company);
    return programSnapshotsRepository.list(company, user, program);
  },
  async save(company: string, user: string, program: string, body: unknown) {
    uuid(program);
    const parsed = SaveSnapshotSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const saved = await programSnapshotsRepository.save(company, user, program, parsed.data);
    if (!saved) throw new AppError(404, 'Program or snapshot not found');
    return saved;
  },
  async get(company: string, user: string, program: string, id: string) {
    uuid(program); uuid(id);
    const snapshot = await programSnapshotsRepository.get(company, user, program, id);
    if (!snapshot) throw new AppError(404, 'Snapshot not found');
    return snapshot;
  },
  async remove(company: string, user: string, program: string, id: string) {
    uuid(program); uuid(id);
    if (!await programSnapshotsRepository.remove(company, user, program, id)) throw new AppError(404, 'Snapshot not found');
  },
};
