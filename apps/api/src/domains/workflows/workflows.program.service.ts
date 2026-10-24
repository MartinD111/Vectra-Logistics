import { randomUUID } from 'crypto';
import { z } from 'zod';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { requireCompanyId, requireUserId, type RequestContext } from '../../core/auth/request-context';
import { SaveSnapshotSchema } from '../projects/program-snapshots.service';
import { StartProgramRunSchema, WorkflowGraphSchema } from './dto/workflows.dto';
import { workflowsRepository } from './workflows.repository';
import { workflowProgramRepository, type ProgramExecutionDetail } from './workflows.program.repository';

const id = (value: string) => { if (!z.uuid().safeParse(value).success) throw new AppError(400, 'Invalid execution identifier'); };
const fail = (message: string): never => { throw new AppError(400, message); };
function safeSnapshot(definition: unknown, state: unknown, results: unknown) {
  const parsed = SaveSnapshotSchema.safeParse({ requestKey: randomUUID(), label: 'Workflow', status: 'final', definition, state, results });
  if (!parsed.success) fail(parsed.error.issues[0].message);
  const data = parsed.data!;
  if (data.definition.blocks.some(block => block.kind === 'telematics-source') || Object.keys(data.state.pluginOutputs).length) {
    fail('Live sources and plugin outputs are not supported in manual program automations');
  }
  return data;
}
function scope(ctx: RequestContext, workflow: string, run?: string) {
  assertCapability(ctx, 'workflow.run'); assertCapability(ctx, 'program.run');
  id(workflow); if (run) id(run);
  return { tenant: requireCompanyId(ctx), user: requireUserId(ctx) };
}
export const workflowProgramService = {
  async start(ctx: RequestContext, workflowId: string, body: unknown): Promise<ProgramExecutionDetail> {
    const { tenant, user } = scope(ctx, workflowId);
    const parsed = StartProgramRunSchema.safeParse(body);
    if (!parsed.success) fail('Choose an input snapshot and a valid request key');
    const data = parsed.data!;
    return workflowProgramRepository.transaction(async client => {
      const workflow = await workflowProgramRepository.workflow(client, tenant, workflowId);
      if (!workflow) throw new AppError(404, 'Workflow not found');
      const graph = WorkflowGraphSchema.safeParse(workflow.graph);
      const action = graph.success ? graph.data.nodes.find(node => node.kind === 'action.program.run') : undefined;
      if (!graph.success || action?.kind !== 'action.program.run' || graph.data.nodes.length !== 2 ||
        !graph.data.nodes.some(node => node.kind === 'trigger.manual' && node.id !== action.id &&
          graph.data.edges.length === 1 && graph.data.edges[0].from === node.id && graph.data.edges[0].to === action.id)) {
        fail('Choose a manual program workflow');
      }
      // Replaying a committed request must also work after the workflow was paused.
      const existing = await client.query<{ id: string }>(`SELECT id FROM workflow_runs WHERE tenant_id=$1 AND workflow_id=$2 AND idempotency_key=$3`, [tenant, workflowId, data.idempotency_key]);
      if (existing.rows[0]) {
        const detail = await workflowProgramRepository.get(client, tenant, user, workflowId, existing.rows[0].id);
        if (!detail || detail.execution.input_snapshot_id !== data.input_snapshot_id || detail.execution.program_id !== action!.config.program_id) {
          throw new AppError(409, 'Request key already used for another execution');
        }
        return detail;
      }
      if (workflow.status !== 'active') fail('Workflow must be active before starting');
      const source = await workflowProgramRepository.source(client, tenant, user, action!.config.program_id, data.input_snapshot_id);
      if (!source) throw new AppError(404, 'Input snapshot or program not found');
      safeSnapshot(source.definition, source.state, { outputOf: {}, vars: {} });
      const { run } = await workflowsRepository.createOrFindManualRun(client, { tenantId: tenant, workflowId, workflowVersion: workflow.version,
        idempotencyKey: data.idempotency_key, correlationId: ctx.requestId, eventId: randomUUID(), userId: user, triggerType: 'program' });
      await workflowProgramRepository.insert(client, { run_id: run.id, tenant_id: tenant, workflow_id: workflowId, created_by: user,
        program_id: action!.config.program_id, input_snapshot_id: data.input_snapshot_id, node_id: action!.id, definition: source.definition, state: source.state });
      await workflowsRepository.markRunRunning(client, run.id, tenant);
      return (await workflowProgramRepository.get(client, tenant, user, workflowId, run.id))!;
    });
  },
  async get(ctx: RequestContext, workflow: string, run: string): Promise<ProgramExecutionDetail> {
    const { tenant, user } = scope(ctx, workflow, run);
    return workflowProgramRepository.transaction(async client => {
      const detail = await workflowProgramRepository.get(client, tenant, user, workflow, run);
      if (!detail) throw new AppError(404, 'Program execution not found');
      return detail;
    });
  },
  async complete(ctx: RequestContext, workflow: string, run: string, body: unknown): Promise<ProgramExecutionDetail> {
    const { tenant, user } = scope(ctx, workflow, run);
    return workflowProgramRepository.transaction(async client => {
      const detail = await workflowProgramRepository.get(client, tenant, user, workflow, run);
      if (!detail) throw new AppError(404, 'Program execution not found');
      if (detail.run.status !== 'running') return detail;
      const payload = z.union([
        z.object({ error: z.string().trim().min(1).max(1000) }).strict(),
        z.object({ results: z.unknown() }).strict(),
      ]).safeParse(body);
      if (!payload.success) fail('Invalid completion payload');
      const data = payload.data!;
      const error = 'error' in data ? data.error : null;
      let snapshot: string | null = null;
      if (!error && 'results' in data) {
        const valid = safeSnapshot(detail.execution.definition, detail.execution.state, data.results);
        snapshot = await workflowProgramRepository.result(client, detail.execution, valid.results);
      }
      await workflowsRepository.insertStep(client, { tenantId: tenant, workflowRunId: run, workflowId: workflow,
        nodeId: detail.execution.node_id, nodeKind: 'action.program.run', stepOrder: 1,
        status: error ? 'failed' : 'succeeded', attempts: 1, errorText: error,
        output: { program_id: detail.execution.program_id, result_snapshot_id: snapshot, execution_mode: 'browser-assisted' } });
      await workflowsRepository.markRunComplete(client, run, tenant, error ? 'failed' : 'succeeded', error);
      return (await workflowProgramRepository.get(client, tenant, user, workflow, run))!;
    });
  },
};
