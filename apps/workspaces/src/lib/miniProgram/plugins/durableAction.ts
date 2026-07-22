// Pure functions supporting the durable-action wiring (Phase 36). Extracted
// from DynamicBlockView.tsx's runAction() so the dotted-prefix config
// resolution, per-click idempotency-key input shaping, and error-message
// mapping are independently testable without a DOM/React runtime.

import { ApiError } from '@vectra/api-client';
import type { ActionKind } from '../../api/actions.api';

export interface MapConfigFromCtx {
  config: Record<string, unknown>;
  vars: Record<string, unknown>;
}

/**
 * Resolve a `{ targetKey: 'config.x' | 'vars.x' }` map against ctx, using the
 * SAME config./vars. dotted-prefix convention as DynamicBlockView.tsx's
 * existing `resolve()` helper. An unrecognized prefix or a missing key
 * resolves to `undefined` rather than throwing.
 */
export function mapConfigFrom(configFrom: Record<string, string>, ctx: MapConfigFromCtx): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [targetKey, path] of Object.entries(configFrom)) {
    let value: unknown;
    if (path.startsWith('config.')) {
      value = ctx.config[path.slice(7)];
    } else if (path.startsWith('vars.')) {
      value = ctx.vars[path.slice(5)];
    } else {
      value = undefined;
    }
    result[targetKey] = value;
  }
  return result;
}

/**
 * Build the `input` object for actionsApi.invoke(), mapping the manifest's
 * durableAction.configFrom against the click-time ctx and, ONLY for
 * `action.workflow.run`, injecting the same fresh per-click `clickKey` as
 * `input.idempotency_key` (the dual idempotency-key reuse rule — the exact
 * same UUID goes into both this inner field and the outer invoke envelope;
 * never generate a second key here).
 */
export function buildActionInput(
  kind: ActionKind,
  configFrom: Record<string, string>,
  ctx: MapConfigFromCtx,
  clickKey: string,
): Record<string, unknown> {
  const input = mapConfigFrom(configFrom, ctx);
  if (kind === 'action.workflow.run') {
    input.idempotency_key = clickKey;
  }
  return input;
}

/**
 * Map a caught error into a short, human-readable, never-raw-status-or-message
 * string (D-13). Only applies to REJECTED promises (network errors, 403
 * no-grant, 501 stub) — a RESOLVED actionsApi.invoke() response with
 * invocation.status: 'failed' is handled separately by the caller's explicit
 * status branch, not by this function.
 */
export function mapActionErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return 'Not permitted';
    if (e.status === 501) return "This action isn't available yet";
    return 'Action could not run';
  }
  if (e instanceof Error) return e.message;
  return 'Action failed';
}
