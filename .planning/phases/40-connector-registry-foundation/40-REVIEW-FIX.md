---
phase: 40-connector-registry-foundation
fixed_at: 2026-07-28T18:00:00Z
review_path: .planning/phases/40-connector-registry-foundation/40-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 40: Code Review Fix Report

**Fixed at:** 2026-07-28T18:00:00Z
**Source review:** .planning/phases/40-connector-registry-foundation/40-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 6 (2 Critical, 4 Warning) — fix_scope: critical_warning
- Fixed: 6
- Skipped: 0

## Fixed Issues

### CR-01: Background health-check sweep resurrects disconnected connections to "connected"

**Files modified:** `apps/api/src/domains/connectors/connectors.repository.ts`, `apps/api/src/domains/connectors/connectors.service.ts`
**Commit:** f92dd83
**Applied fix:** `disconnectConnection` now also sets `enabled = FALSE` (previously only cleared `status`/`credentials_json`/`connected_at`), so a disconnected row drops out of `claimDueConnectionsForHealthCheck`'s `WHERE enabled = true` filter. Added a second, independent guard (`AND status <> 'disconnected'`) directly to that claim query's `WHERE` clause for defense in depth. Added a third guard in `healthCheckOne`: when `connection.credentials_json === null`, the sweep now releases its lock and reports the check as not-succeeded instead of inferring `'connected'` from "not needs_reauth." All three layers close the same bug independently; reconnect still works because `upsertConnection` unconditionally forces `enabled = TRUE`.
**Note:** This changes worker/state-machine control flow (not just a syntax fix) — flagged as `fixed: requires human verification`.

### CR-02: Connection API responses leak the encrypted credential envelope and internal lock metadata

**Files modified:** `apps/api/src/domains/connectors/connectors.controller.ts`
**Commit:** ed7d940
**Applied fix:** Added a `toPublicConnection(row: ConnectionRow)` projection in the controller that strips `credentials_json`, `granted_action_kinds`, `locked_at`, `locked_by`, and `created_by`. Routed every `res.json(...)` call that returns connection data (`listCatalog`, `getConnectionDetail`, `createConnection`, `toggleConnection`, `testConnection`) through it. `listConnectionLogs` was left untouched — `ConnectionLogRow` carries no credential/lock fields.

### WR-01: Route params and `limit` query string are not validated before hitting the database

**Files modified:** `apps/api/src/domains/connectors/connectors.controller.ts`, `apps/api/src/domains/connectors/dto/connectors.dto.ts`
**Commit:** 16aca6c
**Applied fix:** Added `ConnectionIdParamSchema = z.string().uuid()` (matching the codebase's existing `z.string().uuid()` convention used elsewhere) and a shared `parseConnectionId()` guard in the controller, throwing `AppError(400, 'Invalid connection id')` on a malformed id. Scope was broadened slightly beyond the review's cited line ranges (`getConnectionDetail`, `testConnection`, `listConnectionLogs`) to also cover `disconnectConnection` and `toggleConnection`, which take the same unvalidated `req.params.id` and share the identical failure mode — applying the guard inconsistently across sibling `:id` routes would have been worse than the original bug. Also replaced the `limit` parsing in `listConnectionLogs` with a `Number.isFinite` + bounds check (`Math.min(rawLimit, 100)`), matching the review's suggested snippet exactly.

### WR-02: Decrypt/parse failures in `ensureFreshToken` are silently swallowed

**Files modified:** `apps/api/src/domains/connectors/connectors.service.ts`
**Commit:** f29ebd2
**Applied fix:** The `catch` block now logs `console.error('[Connectors] failed to decrypt credentials for', connection.id, err)` and sets a `decryptFailed` flag. The "still fresh" early-return is now gated on `!decryptFailed`, so an actual decrypt/parse failure falls through to the refresh-now path instead of being treated as fresh forever. The legitimate "no credentials at all" case (`credentials_json === null`, no exception thrown) is unaffected and still early-returns as before.
**Note:** Changes worker control flow — flagged as `fixed: requires human verification`.

### WR-03: `disconnect()` does not check for or clear an in-flight health-check lock

**Files modified:** `apps/api/src/domains/connectors/connectors.repository.ts`
**Commit:** acd335b
**Applied fix:** `disconnectConnection`'s `UPDATE` now also sets `locked_at = NULL, locked_by = NULL`, so a user's disconnect always wins last-writer-wins (by `updated_at`) over a health-check sweep that claimed the row moments earlier, per the review's first suggested option.

### WR-04: `ConnectorCard` has no error-state handling for the catalog query

**Files modified:** `apps/workspaces/src/components/integrations/ConnectorCard.tsx`
**Commit:** eb610dd
**Applied fix:** Destructured `isError` from `useConnectorCatalog()` and added an inline error-state render (mirroring `TreeSection.tsx`'s `isError` pattern, the closest existing convention in the codebase — no `OutlookCard` component exists to mirror) before the `!entry` null-return, so a failed catalog fetch is now visually distinct from a legitimately-absent connector.

## Verification

- `npx tsc --noEmit` for `apps/api` (with the monorepo's `node_modules` symlinked into the isolated worktree): clean, no errors.
- `npm run build --workspace @vectra/api`: succeeded.
- `npx tsc --noEmit` for `apps/workspaces`: diffed against a pre-edit baseline — no new errors introduced (baseline had 2 pre-existing unrelated errors in `builtinSnapshot.drift.test.ts` / `builtinSnapshot.test.ts`, both untouched by this fix pass).
- `npm run build --workspace @vectra/workspaces`: TypeScript compiled successfully (`✓ Compiled successfully`); the build's later static-export step failed on `/management`, `/marketplace`, `/notifications` with a pre-existing `No QueryClient set` prerender error unrelated to any connector file — `/integrations` (the page hosting `ConnectorCard`) is not among the failing routes.

---

_Fixed: 2026-07-28T18:00:00Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
