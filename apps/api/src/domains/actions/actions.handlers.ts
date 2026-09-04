import { AppError } from '../../core/errors/AppError';
import { requireUserId, requireCompanyId } from '../../core/auth/request-context';
import { notificationsService } from '../notifications/notifications.service';
import { workflowsService } from '../workflows/workflows.service';
import { connectorsService } from '../connectors/connectors.service';
import { invoicingService } from '../billing/invoicing.service';
import { dispatchService } from '../fleet/dispatch.service';
import type { ActionHandlerFn, ActionKind } from './actions.types';

/**
 * Single implementation of "create a workflow-triggered notification".
 * Shared by workflows.service.ts::manualRun and this file's
 * ACTION_HANDLERS['action.notification.create'] entry — do not duplicate
 * this logic elsewhere.
 */
export async function executeNotificationCreateAction(input: {
  userId: string;
  title: string;
  body?: string;
  link?: string;
}): Promise<{ notificationId: string }> {
  const notification = await notificationsService.create({
    userId: input.userId,
    type: 'workflow',
    title: input.title,
    body: input.body,
    link: input.link ?? '/automations',
  });
  return { notificationId: notification.id };
}

const notImplemented = (kind: ActionKind): ActionHandlerFn => async () => {
  throw new AppError(501, `Action kind not yet implemented: ${kind}`);
};

// Static-dispatch-only registry: every entry is a project-authored named
// function assembled at module load time. No dynamic key construction, no
// new Function(...)/eval, no loading handler code from a database row or
// plugin manifest — this is the mechanism (not merely a convention) that
// keeps server-side execution limited to fixed, project-authored TypeScript
// functions per PROJECT.md's hard rule.
//
// Note: importing workflowsService here closes a genuine module-level cycle
// with workflows.service.ts (which imports executeNotificationCreateAction
// from this file). Both cross-file references are used exclusively inside
// function bodies, never at module top-level, so neither module's
// initialization can observe the other as partially evaluated. Proven safe
// at runtime by this plan's cycle-safety verify step, not merely assumed
// from tsc's static check passing.
export const ACTION_HANDLERS: Record<ActionKind, ActionHandlerFn> = {
  'action.notification.create': async (ctx, input) => {
    const userId = requireUserId(ctx);
    const { notificationId } = await executeNotificationCreateAction({
      userId,
      title: input.title as string,
      body: input.body as string | undefined,
      link: input.link as string | undefined,
    });
    return { notification_id: notificationId };
  },
  'action.workflow.run': async (ctx, input) => {
    const detail = await workflowsService.manualRun(ctx, input.workflow_id as string, {
      idempotency_key: input.idempotency_key as string | undefined,
    });
    return { workflow_run_id: detail.run.id, status: detail.run.status };
  },
  'action.record.update': notImplemented('action.record.update'),
  'action.connector.invoke': async (ctx, input) => {
    const { connector_id, operation, payload } = input as {
      connector_id: string;
      operation: string;
      payload?: Record<string, unknown>;
    };
    const result = await connectorsService.invokeConnectorAction(ctx, connector_id, operation, payload ?? {});
    return { result };
  },
  'action.load.assign': async (ctx, input) => {
    const clientId = input.client_id as string | undefined;
    const loadAmount = typeof input.load_amount === 'number' ? input.load_amount : 0;
    const companyId = requireCompanyId(ctx);
    const userId = ctx.user?.id;

    if (input.load_id) {
      const result = await dispatchService.assignEquipmentAndDriver(
        companyId,
        input.load_id as string,
        {
          carrier_name: (input.carrier_name as string) ?? undefined,
          carrier_email: (input.carrier_email as string) ?? undefined,
          driver_name: (input.driver_name as string) ?? undefined,
          driver_email: (input.driver_email as string) ?? undefined,
          tractor_plate: (input.tractor_plate as string) ?? undefined,
          trailer_plate: (input.trailer_plate as string) ?? undefined,
          client_id: clientId,
          agreed_rate: loadAmount,
        },
        userId,
      );
      return {
        status: 'success',
        client_id: clientId ?? null,
        event_name: 'dispatch.load.assigned',
        payload: result.event.payload as Record<string, unknown>,
      };
    }

    if (clientId) {
      await invoicingService.assertCreditOk(clientId, companyId, loadAmount);
    }
    const loadPayload = {
      load_id: null,
      load_number: (input.load_number as string) ?? null,
      carrier_name: (input.carrier_name as string) ?? null,
      carrier_email: (input.carrier_email as string) ?? null,
      driver_name: (input.driver_name as string) ?? null,
      driver_email: (input.driver_email as string) ?? null,
      tractor_plate: (input.tractor_plate as string) ?? null,
      trailer_plate: (input.trailer_plate as string) ?? null,
      assigned_at: new Date().toISOString(),
    };

    return {
      status: 'success',
      client_id: clientId ?? null,
      event_name: 'dispatch.load.assigned',
      payload: loadPayload,
    };
  },
};
