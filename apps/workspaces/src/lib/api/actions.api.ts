import { apiFetch } from './client';

// Phase 36 subset only: restricted to ActionKinds with a real (non-501)
// handler today. Cross-reference apps/api/src/domains/actions/actions.handlers.ts
// ::ACTION_HANDLERS as the source of truth — update this list in lockstep if a
// future phase adds a non-stub handler for 'action.record.update' or
// 'action.connector.invoke' (same documented, not automatically synced,
// cross-file convention as manifest.ts's IMPLEMENTED_DURABLE_ACTION_KINDS).
export type ActionKind = 'action.notification.create' | 'action.workflow.run' | 'action.load.assign';

export interface ActionInvokeRequest {
  action_kind: ActionKind;
  input: Record<string, unknown>;
  idempotency_key: string;
  /**
   * Identifies which plugin install is invoking, for per-install grant
   * resolution (Plan 37-03). Omit for any non-plugin caller.
   */
  plugin_id?: string;
}

// Trimmed mirror of the backend's ActionInvocationDetail (actions.types.ts),
// including only the fields callers actually read.
//
// NOTE for callers: actions.service.ts's shipped invoke() resolves this
// promise with invocation.status === 'failed' (not a rejected promise) for
// most business-logic failures inside a handler — only a 501 handler error
// is rethrown as a rejection. Callers must branch on invocation.status, not
// assume a resolved response means success.
export interface ActionInvocationDetail {
  invocation: {
    id: string;
    status: 'queued' | 'running' | 'succeeded' | 'failed';
    error_text: string | null;
    error_code: string | null;
    error_details: Record<string, unknown> | null;
  };
  steps: Array<{
    id: string;
    status: string;
    error_text: string | null;
  }>;
}

const BASE = '/api/v1/actions';

export const actionsApi = {
  invoke: (data: ActionInvokeRequest) => apiFetch<ActionInvocationDetail>(`${BASE}/invoke`, 'POST', data),
};
