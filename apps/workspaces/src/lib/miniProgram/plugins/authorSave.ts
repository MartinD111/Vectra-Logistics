// Pure Save-flow helpers for the AI plugin authoring UI (Plan 38-05),
// mirroring aiGenerator.ts's "small pure module + its own npx tsx test file"
// convention. No JSX, no React hooks — AiPluginAuthoring.tsx imports these
// and wires them into its Save button handler.
//
// Per CONTEXT.md D-13 (unconditional — applies even to a user-edited id, not
// just the AI's initial suggestion): a 409 from POST /author must NEVER
// surface as a user-facing error on an ordinary id-collision Save attempt.
// The server's 23505-derived 409 (Plan 38-02) is a race-safety net only, and
// this module's job is to make that safety net invisible to the user by
// re-suffixing and retrying automatically.

import { ApiError } from '@vectra/api-client';
import type { PluginBlockManifest } from './manifest';
import { suggestUniquePluginId } from './idSuffix';

export interface AuthorSavePayload {
  pluginId: string;
  manifest: PluginBlockManifest;
}

/**
 * Build the POST /author request payload, forcing manifest.id/version to the
 * current pluginId/'1.0.0' — the exact defense-in-depth overwrite the
 * backend (Plan 38-02) independently re-applies regardless of what the
 * client sends.
 */
export function buildAuthorPayload(pluginId: string, manifest: PluginBlockManifest): AuthorSavePayload {
  return { pluginId, manifest: { ...manifest, id: pluginId, version: '1.0.0' } };
}

export interface SaveErrorClassification {
  kind: 'collision' | 'other';
  message: string;
}

/**
 * Classify a Save failure. Per D-13 (unconditional), a 409 is a
 * collision-retry signal — the caller must never surface it as a
 * user-facing error on an ordinary Save attempt, only re-suffix and retry.
 * Any non-409 failure (network error, 400 validation, 500) is 'other' and
 * should stop the flow, leaving the preview intact for the user to edit.
 */
export function classifySaveError(e: unknown): SaveErrorClassification {
  if (e instanceof ApiError && e.status === 409) return { kind: 'collision', message: e.message };
  return { kind: 'other', message: e instanceof Error ? e.message : 'Save failed' };
}

/**
 * Compute the next candidate id after a collision, given the ids already
 * tried during this Save attempt. Reuses Plan 38-03's
 * suggestUniquePluginId() — not reimplemented.
 */
export function nextIdAfterCollision(currentId: string, triedIds: string[]): string {
  return suggestUniquePluginId(currentId, [...triedIds, currentId]);
}

// Termination guarantee for the transparent D-13 retry loop, not a
// normal-path limit — a real user will essentially never generate 20
// colliding ids in one Save click; this only bounds a
// pathological/adversarial case.
export const MAX_COLLISION_RETRIES = 20;
