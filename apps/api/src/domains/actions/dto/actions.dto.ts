import { z } from 'zod';
import { ACTION_KINDS, type ActionKind } from '../actions.types';

// Per-kind input schemas.

const ActionNotificationCreateInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(1000).optional(),
  link: z.string().trim().min(1).max(500).optional(),
});

// The inner idempotency_key here is passed through to workflowsService.manualRun's
// own ManualRunSchema-shaped call in Plan 35-04 — distinct from the outer
// envelope's idempotency_key.
const ActionWorkflowRunInputSchema = z.object({
  workflow_id: z.string().min(1),
  idempotency_key: z.string().trim().min(1).max(200).optional(),
});

// Declared per D-02; no handler reads this yet.
const ActionRecordUpdateInputSchema = z.object({
  record_id: z.string().min(1),
  fields: z.record(z.string(), z.unknown()),
});

// Declared per D-02; no handler reads this yet.
const ActionConnectorInvokeInputSchema = z.object({
  connector_id: z.string().min(1),
  operation: z.string().min(1),
  payload: z.record(z.string(), z.unknown()).optional(),
});

// Per-kind output schemas.

const ActionNotificationCreateOutputSchema = z.object({
  notification_id: z.string(),
});

const ActionWorkflowRunOutputSchema = z.object({
  workflow_run_id: z.string(),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']),
});

const ActionRecordUpdateOutputSchema = z.object({
  record_id: z.string(),
});

const ActionConnectorInvokeOutputSchema = z.object({
  result: z.record(z.string(), z.unknown()),
});

const ActionLoadAssignInputSchema = z.object({
  client_id: z.string().optional(),
  load_amount: z.number().min(0).optional(),
  load_id: z.string().optional(),
  load_number: z.string().optional(),
  carrier_name: z.string().optional(),
  carrier_email: z.string().optional(),
  driver_name: z.string().optional(),
  driver_email: z.string().optional(),
  tractor_plate: z.string().optional(),
  trailer_plate: z.string().optional(),
});

const ActionLoadAssignOutputSchema = z.object({
  status: z.string(),
  client_id: z.string().nullable(),
  event_name: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

// Registries indexed by ActionKind — actions.service.ts (Plan 35-05) indexes
// into these after the outer envelope confirms the kind is valid.

export const ACTION_INPUT_SCHEMAS: Record<ActionKind, z.ZodTypeAny> = {
  'action.notification.create': ActionNotificationCreateInputSchema,
  'action.workflow.run': ActionWorkflowRunInputSchema,
  'action.record.update': ActionRecordUpdateInputSchema,
  'action.connector.invoke': ActionConnectorInvokeInputSchema,
  'action.load.assign': ActionLoadAssignInputSchema,
};

export const ACTION_OUTPUT_SCHEMAS: Record<ActionKind, z.ZodTypeAny> = {
  'action.notification.create': ActionNotificationCreateOutputSchema,
  'action.workflow.run': ActionWorkflowRunOutputSchema,
  'action.record.update': ActionRecordUpdateOutputSchema,
  'action.connector.invoke': ActionConnectorInvokeOutputSchema,
  'action.load.assign': ActionLoadAssignOutputSchema,
};

// z.enum(ACTION_KINDS) on action_kind is what makes ACT-01's "invoking an
// undeclared action kind is rejected" true at the outermost parse, before any
// per-kind schema or handler runs.
export const ActionInvokeEnvelopeSchema = z.object({
  action_kind: z.enum(ACTION_KINDS),
  input: z.record(z.string(), z.unknown()).default({}),
  idempotency_key: z.string().trim().min(1).max(200).optional(),
  // Identifies which plugin install is invoking, so
  // actions.service.ts::invoke() can resolve an install-scoped grant instead
  // of a bare tenant-wide one; optional for backward compatibility with any
  // non-plugin/system caller.
  plugin_id: z.string().trim().min(1).max(200).optional(),
});

// Deliberately does NOT include a company_id field; the grant's tenant scope
// is always derived server-side from the caller's own RequestContext in
// actions.service.ts, never accepted from the request body (security
// requirement — see this plan's threat_model T-35-03).
export const CreateGrantSchema = z.object({
  action_kind: z.enum(ACTION_KINDS),
});

export type ActionInvokeDto = z.infer<typeof ActionInvokeEnvelopeSchema>;
export type CreateGrantDto = z.infer<typeof CreateGrantSchema>;
