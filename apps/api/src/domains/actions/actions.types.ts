import type { RequestContext } from '../../core/auth/request-context';

export const ACTION_KINDS = [
  'action.notification.create',
  'action.workflow.run',
  'action.record.update',
  'action.connector.invoke',
  'action.load.assign',
] as const;

export type ActionKind = typeof ACTION_KINDS[number];

export type ActionInvocationStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type ActionInvocationStepStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';

export interface ActionInvocationRow {
  id: string;
  tenant_id: string;
  action_kind: ActionKind;
  trigger_source: string;
  status: ActionInvocationStatus;
  idempotency_key: string;
  correlation_id: string;
  event_id: string;
  attempts: number;
  input_redacted: Record<string, unknown>;
  output_redacted: Record<string, unknown>;
  started_at: Date | null;
  completed_at: Date | null;
  failed_at: Date | null;
  error_text: string | null;
  error_code: string | null;
  error_details: Record<string, unknown> | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ActionInvocationStepRow {
  id: string;
  tenant_id: string;
  action_invocation_id: string;
  action_kind: string;
  step_order: number;
  status: ActionInvocationStepStatus;
  attempts: number;
  started_at: Date | null;
  completed_at: Date | null;
  failed_at: Date | null;
  error_text: string | null;
  output_redacted: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface ActionInvocationDetail {
  invocation: ActionInvocationRow;
  steps: ActionInvocationStepRow[];
}

export interface InstalledActionGrantRow {
  id: string;
  tenant_id: string;
  action_kind: ActionKind;
  granted_by: string | null;
  created_at: Date;
}

// Static-dispatch-only contract: handlers are looked up from a fixed registry
// keyed by ActionKind, never constructed dynamically. This is a hard rule per
// PROJECT.md against server-side plugin code execution.
export type ActionHandlerFn = (
  ctx: RequestContext,
  input: Record<string, unknown>
) => Promise<Record<string, unknown>>;
