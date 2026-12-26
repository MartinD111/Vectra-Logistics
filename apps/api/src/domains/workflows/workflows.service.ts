import { randomUUID } from 'crypto';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { RequestContext, requireCompanyId, requireUserId } from '../../core/auth/request-context';
import { createDurableEventEnvelope } from '../../core/events/outbox';
import { executeNotificationCreateAction } from '../actions/actions.handlers';
import { projectsService } from '../projects/projects.service';
import { ManualRunSchema, SaveWorkflowSchema } from './dto/workflows.dto';
import { workflowsRepository } from './workflows.repository';
import type { NotificationActionNode, WorkflowGraphV1, WorkflowRunDetail, WorkflowRow } from './workflows.types';

function validationMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues?: Array<{ message: string }> }).issues;
    return issues?.[0]?.message ?? 'Invalid workflow payload';
  }
  return 'Invalid workflow payload';
}

function assertMvpGraph(graph: WorkflowGraphV1): void {
  const triggers = graph.nodes.filter(
    (node) => node.kind === 'trigger.manual' || node.kind === 'trigger.dispatch',
  );
  const actions = graph.nodes.filter((node) => node.kind === 'action.notification.create' || node.kind === 'action.program.run');
  if (triggers.length !== 1) {
    throw new AppError(400, 'Workflow supports exactly one trigger (manual or dispatch event)');
  }
  if (actions.length !== 1) {
    throw new AppError(400, 'Workflow supports exactly one action');
  }
  if (actions[0].kind === 'action.program.run' && triggers[0].kind !== 'trigger.manual') {
    throw new AppError(400, 'Program execution requires a manual trigger');
  }
  if (graph.nodes.length !== 2) {
    throw new AppError(400, 'Unsupported workflow node in graph');
  }
  const validNodeIds = new Set(graph.nodes.map((node) => node.id));
  if (
    graph.edges.length !== 1
    || graph.edges[0].from !== triggers[0].id
    || graph.edges[0].to !== actions[0].id
    || validNodeIds.size !== 2
    || !validNodeIds.has(graph.edges[0].from)
    || !validNodeIds.has(graph.edges[0].to)
  ) {
    throw new AppError(400, 'Workflow requires one edge from trigger to notification action');
  }
}

async function assertProgramOwned(graph: WorkflowGraphV1, companyId: string): Promise<void> {
  const action = graph.nodes.find(node => node.kind === 'action.program.run');
  if (action?.kind === 'action.program.run') await projectsService.getProgram(action.config.program_id, companyId);
}

class WorkflowsService {
  async list(ctx: RequestContext): Promise<WorkflowRow[]> {
    const tenantId = requireCompanyId(ctx);
    return workflowsRepository.list(tenantId, requireUserId(ctx));
  }

  async create(ctx: RequestContext, body: unknown): Promise<WorkflowRow> {
    assertCapability(ctx, 'workflow.build');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const parsed = SaveWorkflowSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));
    assertMvpGraph(parsed.data.graph);
    await assertProgramOwned(parsed.data.graph, tenantId);
    return workflowsRepository.create({ tenantId, name: parsed.data.name, graph: parsed.data.graph, userId });
  }

  async get(ctx: RequestContext, id: string): Promise<WorkflowRow> {
    const tenantId = requireCompanyId(ctx);
    const workflow = await workflowsRepository.find(id, tenantId);
    if (!workflow) throw new AppError(404, 'Workflow not found');
    return workflow;
  }

  async update(ctx: RequestContext, id: string, body: unknown): Promise<WorkflowRow> {
    assertCapability(ctx, 'workflow.build');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const parsed = SaveWorkflowSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));
    assertMvpGraph(parsed.data.graph);
    await assertProgramOwned(parsed.data.graph, tenantId);
    const workflow = await workflowsRepository.update(id, tenantId, {
      name: parsed.data.name,
      graph: parsed.data.graph,
      userId,
    });
    if (!workflow) throw new AppError(404, 'Workflow not found');
    return workflow;
  }

  async publish(ctx: RequestContext, id: string): Promise<WorkflowRow> {
    assertCapability(ctx, 'workflow.build');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const workflow = await workflowsRepository.find(id, tenantId);
    if (!workflow) throw new AppError(404, 'Workflow not found');
    assertMvpGraph(workflow.graph);
    await assertProgramOwned(workflow.graph, tenantId);
    const updated = await workflowsRepository.setStatus(id, tenantId, 'active', userId);
    if (!updated) throw new AppError(404, 'Workflow not found');
    return updated;
  }

  async manualRun(ctx: RequestContext, id: string, body: unknown): Promise<WorkflowRunDetail> {
    assertCapability(ctx, 'workflow.run');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const parsed = ManualRunSchema.safeParse(body ?? {});
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

    const workflow = await workflowsRepository.find(id, tenantId);
    if (!workflow) throw new AppError(404, 'Workflow not found');
    if (workflow.status !== 'active') throw new AppError(400, 'Workflow must be active before manual run');
    assertMvpGraph(workflow.graph);

    const programAction = workflow.graph.nodes.find((node) => node.kind === 'action.program.run');
    if (programAction) {
      throw new AppError(400, 'Program workflows must be started via program-runs with an input snapshot');
    }

    const action = workflow.graph.nodes.find(
      (node): node is NotificationActionNode => node.kind === 'action.notification.create',
    );
    if (!action) throw new AppError(400, 'Workflow MVP requires a notification action');

    const idempotencyKey = parsed.data.idempotency_key ?? randomUUID();
    const event = createDurableEventEnvelope({
      eventName: 'workflow.manual_triggered',
      tenantId,
      actorId: userId,
      objectType: 'workflow',
      objectId: workflow.id,
      correlationId: ctx.requestId,
      payloadVersion: 1,
      payload: { workflow_id: workflow.id, workflow_version: workflow.version, idempotency_key: idempotencyKey },
    });

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { run, created } = await workflowsRepository.createOrFindManualRun(client, {
        tenantId,
        workflowId: workflow.id,
        workflowVersion: workflow.version,
        idempotencyKey,
        correlationId: event.correlationId ?? ctx.requestId,
        eventId: event.eventId,
        userId,
      });

      if (!created) {
        // A workflow can change action between runs. Never return another
        // action's private execution through a notification replay.
        if (run.trigger_type !== 'manual' || run.created_by !== userId) {
          throw new AppError(409, 'Request key already used for another execution');
        }
        await client.query('COMMIT');
        const detail = await workflowsRepository.runDetail(workflow.id, run.id, tenantId);
        if (!detail) throw new AppError(404, 'Workflow run not found');
        return detail;
      }

      const running = await workflowsRepository.markRunRunning(client, run.id, tenantId);
      try {
        const { notificationId } = await executeNotificationCreateAction({
          userId,
          title: action.config.title,
          body: action.config.body,
          link: '/automations',
        });
        await workflowsRepository.insertStep(client, {
          tenantId,
          workflowRunId: run.id,
          workflowId: workflow.id,
          nodeId: action.id,
          nodeKind: action.kind,
          stepOrder: 1,
          status: 'succeeded',
          attempts: running.attempts,
          output: { notification_id: notificationId, correlation_id: event.correlationId, event_id: event.eventId },
        });
        const completed = await workflowsRepository.markRunComplete(client, run.id, tenantId, 'succeeded', null);
        await client.query('COMMIT');
        return { run: completed, steps: (await workflowsRepository.runDetail(workflow.id, run.id, tenantId))?.steps ?? [] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await workflowsRepository.insertStep(client, {
          tenantId,
          workflowRunId: run.id,
          workflowId: workflow.id,
          nodeId: action.id,
          nodeKind: action.kind,
          stepOrder: 1,
          status: 'failed',
          attempts: running.attempts,
          errorText: message.slice(0, 2000),
        });
        const failed = await workflowsRepository.markRunComplete(client, run.id, tenantId, 'failed', message.slice(0, 2000));
        await client.query('COMMIT');
        return { run: failed, steps: (await workflowsRepository.runDetail(workflow.id, run.id, tenantId))?.steps ?? [] };
      }
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async runDetail(ctx: RequestContext, workflowId: string, runId: string): Promise<WorkflowRunDetail> {
    const tenantId = requireCompanyId(ctx);
    const detail = await workflowsRepository.runDetail(workflowId, runId, tenantId);
    if (!detail) throw new AppError(404, 'Workflow run not found');
    if (detail.run.trigger_type === 'program' && detail.run.created_by !== requireUserId(ctx)) {
      throw new AppError(404, 'Workflow run not found');
    }
    return detail;
  }

  async pause(ctx: RequestContext, id: string): Promise<WorkflowRow> {
    assertCapability(ctx, 'workflow.build');
    const workflow = await workflowsRepository.setStatus(id, requireCompanyId(ctx), 'paused', requireUserId(ctx));
    if (!workflow) throw new AppError(404, 'Workflow not found');
    return workflow;
  }

  async history(ctx: RequestContext, id: string) {
    await this.get(ctx, id);
    return workflowsRepository.history(id, requireCompanyId(ctx), requireUserId(ctx));
  }

  async triggerEventRun(
    tenantId: string,
    event: { event_name: string; event_id: string; correlation_id?: string | null; payload: Record<string, unknown> },
    dbClient?: PoolClient,
  ): Promise<WorkflowRunDetail[]> {
    const workflows = await workflowsRepository.list(tenantId, null, dbClient);
    const activeWorkflows = workflows.filter((w) => w.status === 'active');
    const matchedWorkflows = activeWorkflows.filter((w) => {
      const trigger = w.graph.nodes.find((n) => n.kind === 'trigger.dispatch');
      if (!trigger || trigger.kind !== 'trigger.dispatch') return false;
      const targetEvent = trigger.config.event_name;
      return targetEvent === 'dispatch.*' || targetEvent === event.event_name;
    });

    const runDetails: WorkflowRunDetail[] = [];

    for (const workflow of matchedWorkflows) {
      const action = workflow.graph.nodes.find(
        (node): node is NotificationActionNode => node.kind === 'action.notification.create',
      );
      if (!action) continue;

      const idempotencyKey = `evt-${event.event_id}-${workflow.id}`;
      const client = dbClient ?? (await db.connect());
      const isOwnClient = !dbClient;
      try {
        if (isOwnClient) await client.query('BEGIN');
        const { run, created } = await workflowsRepository.createOrFindManualRun(client, {
          tenantId,
          workflowId: workflow.id,
          workflowVersion: workflow.version,
          idempotencyKey,
          correlationId: event.correlation_id ?? event.event_id,
          eventId: event.event_id,
          userId: null,
          triggerType: 'dispatch',
        });

        if (!created) {
          if (isOwnClient) await client.query('COMMIT');
          const detail = await workflowsRepository.runDetail(workflow.id, run.id, tenantId);
          if (detail) runDetails.push(detail);
          continue;
        }

        const running = await workflowsRepository.markRunRunning(client, run.id, tenantId);

        const substitute = (text?: string): string | undefined => {
          if (!text) return undefined;
          return text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
            const val = event.payload[key];
            return val !== undefined && val !== null ? String(val) : '';
          });
        };

        const title = substitute(action.config.title) || `Dispatch Alert: ${event.event_name}`;
        const body = substitute(action.config.body) || JSON.stringify(event.payload);

        const userRes = await client.query<{ id: string }>(
          `SELECT id FROM users WHERE company_id = $1 ORDER BY created_at ASC`,
          [tenantId],
        );

        let notificationId: string | null = null;
        for (const u of userRes.rows) {
          const notif = await executeNotificationCreateAction({
            userId: u.id,
            title,
            body,
            link: '/dispatch',
          });
          if (!notificationId) notificationId = notif.notificationId;
        }

        await workflowsRepository.insertStep(client, {
          tenantId,
          workflowRunId: run.id,
          workflowId: workflow.id,
          nodeId: action.id,
          nodeKind: action.kind,
          stepOrder: 1,
          status: 'succeeded',
          attempts: running.attempts,
          output: {
            notification_id: notificationId,
            event_name: event.event_name,
            payload: event.payload,
          },
        });

        const completed = await workflowsRepository.markRunComplete(client, run.id, tenantId, 'succeeded', null);
        if (isOwnClient) await client.query('COMMIT');
        runDetails.push({
          run: completed,
          steps: (await workflowsRepository.runDetail(workflow.id, run.id, tenantId))?.steps ?? [],
        });
      } catch (err) {
        if (isOwnClient) await client.query('ROLLBACK');
      } finally {
        if (isOwnClient) client.release();
      }
    }

    return runDetails;
  }
}

export const workflowsService = new WorkflowsService();
