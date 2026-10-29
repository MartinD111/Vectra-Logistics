import { z } from 'zod';
import { assertCapability } from '../../core/capabilities';
import { requireCompanyId, requireUserId, type RequestContext } from '../../core/auth/request-context';
import { AppError } from '../../core/errors/AppError';
import { processesRepository as repository } from './processes.repository';
import { BindingSchema, ConnectionSchema, SaveMappingSchema, CatalogSchema, type ProcessRecord } from './processes.contract';
import { parseNumericValue } from '../../core/program-runtime/numbers';

export function parseSourceInput<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
  if (JSON.stringify(parsed.data).length > 1000000) throw new AppError(400, 'Konfiguracija je preobsežna.');
  return parsed.data;
}
export async function ownedProcess(ctx: RequestContext, id: string, write = false) {
  if (write) assertCapability(ctx, 'workflow.build');
  const company = requireCompanyId(ctx), user = requireUserId(ctx);
  parseSourceInput(z.string().uuid(), id);
  const process = await repository.get(company,user,id);
  if (!process) throw new AppError(404, 'Proces ni najden.');
  return { company, user, process };
}
function declaredSource(process: ProcessRecord, key: string, kind?: string): void {
  const sources = [...(process.proposal?.sources ?? []), ...(process.accepted?.sources ?? [])];
  if (!sources.some(source => source.id === key && (!kind || source.kind === kind))) throw new AppError(400, 'Vir ni del predloga procesa.');
}
export const processSourcesService = {
  async setup(ctx: RequestContext, id: string) {
    const { company,user } = await ownedProcess(ctx,id);
    return repository.setup(company,user,id);
  },
  async mapping(ctx: RequestContext, id: string, body: unknown) {
    const { company,user,process } = await ownedProcess(ctx,id,true);
    const input = parseSourceInput(SaveMappingSchema,body);
    declaredSource(process,input.sourceKey);
    return repository.appendMapping(company,user,id,input.sourceKey,input.definition);
  },
  async connection(ctx: RequestContext, id: string, body: unknown) {
    const { company,user } = await ownedProcess(ctx,id,true);
    const definition = parseSourceInput(ConnectionSchema,body);
    if (definition.kind === 'outlook') assertCapability(ctx,'integration.admin');
    return repository.createConnection(company,user,id,definition);
  },
  async binding(ctx: RequestContext, id: string, body: unknown) {
    const { company,user,process } = await ownedProcess(ctx,id,true);
    const input = parseSourceInput(BindingSchema,body);
    declaredSource(process,input.sourceKey,input.kind);
    return repository.createBinding(company,user,id,input.sourceKey,input.kind,input.connectionId,input.mappingId);
  },
  async catalog(ctx: RequestContext, id: string, body: unknown) {
    const { company,user,process } = await ownedProcess(ctx,id,true);
    const input = parseSourceInput(CatalogSchema,body);
    declaredSource(process,input.sourceKey);
    const names = input.weights.map(weight => weight.column);
    if (new Set([input.keyColumn,...names]).size !== names.length + 1) throw new AppError(400, 'Ključ in polja teže morajo biti različni.');
    const keys = new Set<string>();
    for (const row of input.rows) {
      const key = row[input.keyColumn];
      if (typeof key !== 'string' || !key.trim() || key !== key.trim() || keys.has(key)) throw new AppError(400, 'Šifrant potrebuje enolične neprazne besedilne ključe.');
      keys.add(key);
      for (const column of names) {
        try {
          const value = parseNumericValue(row[column]);
          if (value < 0) throw new Error('Negative weight');
          row[column] = value;
        } catch { throw new AppError(400, `Manjka veljavna teža v stolpcu ${column}.`); }
      }
    }
    return repository.appendCatalog(company,user,id,input);
  },
};
