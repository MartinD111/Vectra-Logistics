import { randomUUID } from 'crypto';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { RequestContext, requireCompanyId, requireUserId } from '../../core/auth/request-context';
import { createDurableEventEnvelope } from '../../core/events/outbox';
import { recordEvent } from '../../core/events/activityLog';
import { ACTION_HANDLERS } from './actions.handlers';
import { redactPayload } from './actions.redaction';
import { actionsRepository } from './actions.repository';
import {
  ACTION_INPUT_SCHEMAS,
  ACTION_OUTPUT_SCHEMAS,
  ActionInvokeEnvelopeSchema,
  CreateGrantSchema,
} from './dto/actions.dto';
import type { ActionInvocationDetail, InstalledActionGrantRow } from './actions.types';

function validationMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues?: Array<{ message: string }> }).issues;
    return issues?.[0]?.message ?? 'Invalid action payload';
  }
  return 'Invalid action payload';
}

const CREDIT_ERROR_DETAIL_KEYS = new Set([
  'field', 'overdue_count', 'outstanding_balance', 'proposed_amount', 'credit_limit',
]);

function actionErrorFields(error: unknown): {
  code: string | null;
  details: Record<string, unknown> | null;
} {
  if (!(error instanceof AppError)) return { code: null, details: null };
  if (!error.code?.startsWith('credit_') || !error.details || typeof error.details !== 'object') {
    return { code: error.code ?? null, details: null };
  }
  const details = Object.fromEntries(Object.entries(error.details as Record<string, unknown>)
    .filter(([key, value]) => CREDIT_ERROR_DETAIL_KEYS.has(key)
      && ((typeof value === 'number' && Number.isFinite(value))
        || (key === 'field' && typeof value === 'string' && value.length <= 64))));
  return { code: error.code, details };
}

class ActionsService {
  async invoke(ctx: RequestContext, body: unknown): Promise<ActionInvocationDetail> {
    assertCapability(ctx, 'action.invoke');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);

    const parsedEnvelope = ActionInvokeEnvelopeSchema.safeParse(body);
    if (!parsedEnvelope.success) throw new AppError(400, validationMessage(parsedEnvelope.error));
    const {
      action_kind: actionKind,
      input,
      idempotency_key: idempotencyKeyInput,
      plugin_id: pluginIdInput,
    } = parsedEnvelope.data;

    const parsedInput = ACTION_INPUT_SCHEMAS[actionKind].safeParse(input);
    if (!parsedInput.success) throw new AppError(400, validationMessage(parsedInput.error));

    // NEW check with no analog in workflows.service.ts::manualRun — queried on
    // every single call, never cached, and enforced strictly after the coarse
    // 'action.invoke' capability check, which is documented as insufficient
    // on its own (RESEARCH.md Pitfall 2). Grants are now install-scoped: a
    // caller that supplies plugin_id must resolve a real plugin_installs row
    // for this tenant before any grant lookup runs (T-37-07); a caller that
    // omits plugin_id falls back to the legacy plugin_install_id IS NULL
    // grant shape for backward compatibility with non-plugin/system callers.
    let pluginInstallId: string | null = null;
    if (pluginIdInput) {
      pluginInstallId = await actionsRepository.resolvePluginInstallId(tenantId, pluginIdInput);
      if (!pluginInstallId) {
        throw new AppError(403, `No install found for plugin: ${pluginIdInput}`);
      }
    }
    const grant = await actionsRepository.findGrantForInvocation(tenantId, actionKind, pluginInstallId);
    if (!grant) {
      throw new AppError(403, `No capability grant for action kind: ${actionKind}`);
    }

    const idempotencyKey = idempotencyKeyInput ?? randomUUID();
    // createDurableEventEnvelope is used solely to generate a well-formed
    // eventId/correlationId pair for bookkeeping (mirrors manualRun). Per this
    // plan's locked ACT-03 interpretation, the event_outbox insert helper is
    // never called and no event_outbox row is written for an action
    // invocation — action_invocations' own
    // UNIQUE(tenant_id, action_kind, idempotency_key) constraint is the
    // durability guarantee, and recordEvent() below is the audit trail
    // (per D-03).
    const event = createDurableEventEnvelope({
      eventName: 'action.invoked',
      tenantId,
      actorId: userId,
      objectType: 'action_invocation',
      objectId: actionKind,
      correlationId: ctx.requestId,
      payloadVersion: 1,
      payload: { action_kind: actionKind, idempotency_key: idempotencyKey },
    });

    const redactedInput = redactPayload(parsedInput.data as Record<string, unknown>);

    let invocationId!: string;
    let shouldAudit = false;
    let notImplementedError: AppError | null = null;

    const client = await db.connect();
    try {
      await client.query('BEGIN');

      const { invocation, created } = await actionsRepository.createOrFindInvocation(client, {
        tenantId,
        actionKind,
        idempotencyKey,
        correlationId: event.correlationId ?? ctx.requestId,
        eventId: event.eventId,
        triggerSource: 'api',
        inputRedacted: redactedInput,
        userId,
      });
      invocationId = invocation.id;

      if (!created) {
        // Deduplicated replay — never re-runs the handler and never re-audits;
        // only the original creating call audits.
        await client.query('COMMIT');
      } else {
        shouldAudit = true;
        await actionsRepository.markRunning(client, invocation.id, tenantId);

        try {
          const handler = ACTION_HANDLERS[actionKind];
          const result = await handler(ctx, parsedInput.data as Record<string, unknown>);

          const outputSchema = ACTION_OUTPUT_SCHEMAS[actionKind];
          const parsedOutput = outputSchema.safeParse(result);
          if (!parsedOutput.success) {
            throw new AppError(500, 'Action handler produced invalid output');
          }

          const outputRedacted = redactPayload(parsedOutput.data as Record<string, unknown>);
          await actionsRepository.insertStep(client, {
            tenantId,
            actionInvocationId: invocation.id,
            actionKind,
            stepOrder: 1,
            status: 'succeeded',
            attempts: 1,
            outputRedacted,
          });
          await actionsRepository.markComplete(
            client, invocation.id, tenantId, 'succeeded', null, null, null, outputRedacted,
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          await actionsRepository.insertStep(client, {
            tenantId,
            actionInvocationId: invocation.id,
            actionKind,
            stepOrder: 1,
            status: 'failed',
            attempts: 1,
            errorText: message.slice(0, 2000),
          });
          const structuredError = actionErrorFields(error);
          await actionsRepository.markComplete(
            client,
            invocation.id,
            tenantId,
            'failed',
            message.slice(0, 2000),
            structuredError.code,
            structuredError.details,
            {},
          );
          if (error instanceof AppError && error.status === 501) {
            notImplementedError = error;
          }
        }

        // Nested catch above never rethrows — always proceed to COMMIT,
        // whether the handler succeeded, failed, or was not implemented.
        await client.query('COMMIT');
      }
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const detail = await actionsRepository.invocationDetail(invocationId, tenantId);
    if (!detail) throw new AppError(404, 'Action invocation not found');

    if (shouldAudit) {
      await recordEvent({
        tenantId,
        actorId: userId,
        verb: 'action.invoked',
        objectType: 'action_invocation',
        objectId: detail.invocation.id,
        payload: {
          action_kind: actionKind,
          status: detail.invocation.status,
          trigger_source: detail.invocation.trigger_source,
          correlation_id: detail.invocation.correlation_id,
          input_redacted: detail.invocation.input_redacted,
          output_redacted: detail.invocation.output_redacted,
        },
      });
    }

    if (notImplementedError) {
      throw notImplementedError;
    }

    return detail;
  }

  async getInvocationDetail(ctx: RequestContext, id: string): Promise<ActionInvocationDetail> {
    const tenantId = requireCompanyId(ctx);
    const detail = await actionsRepository.invocationDetail(id, tenantId);
    if (!detail) throw new AppError(404, 'Action invocation not found');
    return detail;
  }

  async createGrant(ctx: RequestContext, body: unknown): Promise<InstalledActionGrantRow> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const parsed = CreateGrantSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));
    // tenantId always comes from requireCompanyId(ctx), never from body —
    // CreateGrantSchema has no company_id field, so there is nothing to
    // accidentally read even if the raw body includes one (T-35-03).
    return actionsRepository.createGrant({
      tenantId,
      actionKind: parsed.data.action_kind,
      grantedBy: userId,
    });
  }

  async listGrants(ctx: RequestContext): Promise<InstalledActionGrantRow[]> {
    assertCapability(ctx, 'workspace.admin');
    const tenantId = requireCompanyId(ctx);
    return actionsRepository.listGrants(tenantId);
  }
}

export const actionsService = new ActionsService();
