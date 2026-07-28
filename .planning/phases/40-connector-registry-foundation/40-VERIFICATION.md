---
phase: 40-connector-registry-foundation
verified: 2026-07-28T16:33:37Z
status: human_needed
score: 6/6 must-haves verified (static analysis) — 2 fixed behaviors need a live re-walkthrough
overrides_applied: 0
human_verification:
  - test: "Disconnect the Test Connector, then wait for (or manually trigger) the next scheduled health-check sweep tick. Confirm the connection stays in the 'disconnected' state — it must NOT silently flip back to 'connected'."
    expected: "Connection remains disconnected/enabled=false after a sweep; no new connection_logs 'health_check'/'succeeded' row is written for it."
    why_human: "This is CR-01's fix (disconnectConnection now sets enabled=FALSE + the claim query excludes status='disconnected' + healthCheckOne no-ops on credentials_json=NULL). The fix is a worker/state-machine control-flow change the fixer itself flagged as 'requires human verification', and the original 40-08 checkpoint approval predates this fix (git history: 48ccc23/63fa442 checkpoint commits precede 35f5c57 review and f92dd83 CR-01 fix) — the live walkthrough never actually exercised this exact scenario post-fix. Cannot be exercised here: no functioning Postgres/Redis/BullMQ in this environment."
  - test: "Force a decrypt/parse failure on a connection's credentials_json (e.g. corrupt the envelope or rotate ENCRYPTION_KEY without re-encrypting), then trigger testConnection or a scheduled sweep on it."
    expected: "Server logs '[Connectors] failed to decrypt credentials for <id>' via console.error, and the connection proceeds to a refresh attempt (visible as a 'refresh' connection_logs row) instead of silently reporting 'still fresh' forever."
    why_human: "This is WR-02's fix (ensureFreshToken's decryptFailed flag). Also a control-flow change flagged by the fixer as 'requires human verification', also postdating the original 40-08 checkpoint (same git-history ordering as above) — never exercised live. Cannot be exercised here: no functioning Postgres/Redis in this environment."
---

# Phase 40: Connector Registry Foundation Verification Report

**Phase Goal:** A generic, tenant-scoped connector catalog and connection lifecycle exists, reusing the existing `secretBox` envelope and the Phase 35 capability model.
**Verified:** 2026-07-28T16:33:37Z
**Status:** human_needed
**Re-verification:** No — initial verification (no prior VERIFICATION.md existed for this phase)

## Goal Achievement

### Observable Truths (ROADMAP Success Criteria, CONN-01 through CONN-06)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A company can create a per-tenant connection to a cataloged connector, credentials stored via `secretBox` AES-256-GCM envelope with reserved `key_id`/`key_version` (CONN-01) | ✓ VERIFIED | `database/migrations/033_connector_registry.sql` creates `connector_definitions`/`connections`/`connection_logs` with the permanent `test-connector` seed row (`ON CONFLICT DO NOTHING`). `connectors.service.ts::connect()` builds `ConnectionCredentials`, calls `encryptSecret(JSON.stringify(creds), 'default', 1)`, persists via `upsertConnection`. `secretBox.ts`'s `EncryptedEnvelope` carries optional `key_id`/`key_version`; `outlook.repository.ts`'s existing `encryptSecret(JSON.stringify(creds))` call site is unchanged and still compiles (confirmed via `tsc --noEmit`, zero errors). |
| 2 | A company can enable/disable a connection without losing stored credentials (CONN-02) | ✓ VERIFIED | `connectorsRepository.setEnabled()` only touches `enabled`/`updated_at`, never `credentials_json`. `connectorsService.setEnabled()` never calls `insertLog` and never references `credentials_json` (grep-confirmed). `ConnectorCard.tsx` renders a toggle switch (`useToggleConnection`) visually/functionally distinct from the Connect/Disconnect/Reconnect button. |
| 3 | Each connection shows a health/status indicator, supports on-demand "test connection", and is checked by a jittered, lock-safe scheduled background health check (CONN-03) | ✓ VERIFIED (see human_verification item 1 for a post-fix regression not yet live-tested) | `connectors.repository.ts::claimDueConnectionsForHealthCheck` mirrors `outbox.ts::claimDueEvents`'s `WITH ... FOR UPDATE SKIP LOCKED` + `UPDATE` in one `db.query()` call (batch claim); `claimConnectionForRefresh` is a single atomic conditional `UPDATE` (no separate `SELECT`) for the on-demand/refresh race. `runHealthCheckSweep`/`healthCheckOne` compute `next_health_check_at` with `Math.random()` jitter and are `Promise.allSettled`-isolated per connection. `connectorHealthCheck.worker.ts` registers a BullMQ repeatable job (`repeat: { every: 60_000 }`), and `server.ts`'s `bootstrap()` actually calls `startConnectorHealthCheckWorker()`/`await scheduleConnectorHealthCheckDispatch()` (grep-confirmed at lines 134-135) — unlike the dead `telematics.worker.ts` pair this plan explicitly avoided repeating. `ConnectorCard.tsx` renders 4 distinct status badges (connected/error/needs_reauth/disconnected) and a "Test connection" button wired to `useTestConnection`. |
| 4 | Each connection has a visible run/attempt log reusing the `workflow_run`/step-log shape (CONN-04) | ✓ VERIFIED | `connection_logs` table (id/tenant_id/connection_id/kind/status/attempts/started_at/completed_at/failed_at/error_text) mirrors `workflow_runs`' shape. `insertLog`/`listLogs`/`latestLog` implemented in the repository; every lifecycle operation (`connect`, `disconnect`, `testConnection`'s health_check, `runHealthCheckSweep`'s health_check, `invokeConnectorAction`'s invoke, `ensureFreshToken`'s refresh) calls `insertLog`. `ConnectorCard.tsx` renders the latest log entry inline with a "View more"/"View less" expander (`useConnectionLogs`). |
| 5 | An OAuth2 connection's token refreshes transparently in the background, guarded against refresh races; user is only prompted to re-auth when the refresh itself fails (CONN-05) | ✓ VERIFIED (see human_verification item 2 for a post-fix regression not yet live-tested) | `ensureFreshToken` is the single shared refresh path for both `testConnection` (on-demand, real single-row claim via `claimConnectionForRefresh`) and `healthCheckOne` (scheduled, `alreadyLocked=true` bypass documented and justified against double-claiming the sweep's own batch lock). A refresh failure's `catch` branch sets `status='needs_reauth'` via `setStatus`, distinct from the "not yet expired" early-return. `ConnectorCard.tsx` renders a distinct "Needs re-auth" badge with a "Reconnect" button (`useConnectConnector().mutate(connectorId)` re-run). |
| 6 | A connector declares which actions it can perform using the same capability model plugin installs use (CONN-06) | ✓ VERIFIED | `connector_definitions.declared_action_kinds` / `connections.granted_action_kinds` are `TEXT[]` columns (mirrors `plugin_installs.granted_action_kinds` precedent). `actions.handlers.ts`'s `'action.connector.invoke'` stub (`notImplemented(...)`) is replaced with a real handler delegating to `connectorsService.invokeConnectorAction`. `invokeConnectorAction` throws `AppError(403, ...)` when `!connection.granted_action_kinds.includes('action.connector.invoke')` — a second, connection-scoped check layered beneath `actions.service.ts::invoke()`'s existing tenant-wide `assertCapability(ctx, 'action.invoke')` + `findGrantForInvocation` check (confirmed present at `actions.service.ts` lines 28-62). |

**Score:** 6/6 truths verified via static analysis (code reading + `tsc --noEmit` builds). Two of the six carry an unresolved live-verification gap — see Human Verification Required below.

### Code Review Fix Verification (CR-01, CR-02, WR-01 through WR-04)

All 6 findings from `40-REVIEW.md` were checked against the current codebase state (not just `40-REVIEW-FIX.md`'s narrative):

| Finding | Fix Commit | Verified in Code | Regression Check |
|---------|-----------|-------------------|-------------------|
| CR-01 (sweep resurrects disconnected connections) | `f92dd83` | ✓ `disconnectConnection` now sets `enabled = FALSE` + clears `locked_at`/`locked_by`; `claimDueConnectionsForHealthCheck`'s `WHERE` clause now includes `AND status <> 'disconnected'` (defense in depth alongside `enabled = true`); `healthCheckOne` explicitly no-ops (`releaseLock` + `return false`) when `connection.credentials_json === null`, never inferring `'connected'`. | `tsc --noEmit` on `apps/api`: 0 errors. `upsertConnection`'s `DO UPDATE SET enabled = TRUE` reconnect path is untouched, so reconnecting after disconnect still works. |
| CR-02 (credential/lock metadata leak) | `ed7d940` | ✓ `toPublicConnection()` strips `credentials_json`, `granted_action_kinds`, `locked_at`, `locked_by`, `created_by` from every `res.json(...)` connection payload (`listCatalog`, `getConnectionDetail`, `createConnection`, `toggleConnection`, `testConnection`). `listConnectionLogs` correctly left untouched (`ConnectionLogRow` carries no credential fields). | Response shape still matches frontend's `ConnectionSummary`/`ConnectorCatalogEntry` types (Plan 40-06) — no frontend break. |
| WR-01 (unvalidated `:id`/`limit`) | `16aca6c` | ✓ `ConnectionIdParamSchema = z.string().uuid()` + shared `parseConnectionId()` guard applied to `getConnectionDetail`, `testConnection`, `listConnectionLogs`, `disconnectConnection`, `toggleConnection` (broadened beyond the review's cited lines, consistently). `listConnectionLogs`'s `limit` now uses `Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 10`. | `tsc --noEmit`: 0 errors. All 5 `:id` routes now guarded consistently — no sibling route left with the old unvalidated path. |
| WR-02 (silent decrypt-failure swallowing) | `f29ebd2` | ✓ `catch` block logs `console.error('[Connectors] failed to decrypt credentials for', connection.id, err)`, sets `decryptFailed = true`; the "still fresh" early-return is now gated on `!decryptFailed`, so a decrypt/parse failure falls through to the refresh-now path. | `tsc --noEmit`: 0 errors. Legitimate "no credentials at all" case (`credentials_json === null`, no exception) is unaffected — `decryptFailed` stays `false`, `{ demo: true }` with no `expires_at` still early-returns as before. |
| WR-03 (disconnect doesn't clear in-flight lock) | `acd335b` | ✓ `disconnectConnection`'s `UPDATE` now also sets `locked_at = NULL, locked_by = NULL` (verified directly in the SQL, same statement as the CR-01 fix). | No conflicting write path found — `completeHealthCheck`/`releaseLock` still clear the lock in their own contexts; no double-clear race introduced. |
| WR-04 (ConnectorCard swallows fetch errors) | `eb610dd` | ✓ `isError` destructured from `useConnectorCatalog()`; a distinct error-state block (`AlertTriangle` + message) renders before the `!entry` null-return. | Loading/error/not-found are now 3 visually distinct branches in the component — no `return null` ambiguity remains for the fetch-failed case. |

**All 6 findings verified as correctly and durably applied in the current codebase — not just claimed in `40-REVIEW-FIX.md`.**

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `database/migrations/033_connector_registry.sql` | `connector_definitions`/`connections`/`connection_logs` + Test Connector seed | ✓ VERIFIED | All 3 `CREATE TABLE IF NOT EXISTS`, `connections_tenant_connector_uniq` unique constraint, `status` CHECK constraint, seed row with `ON CONFLICT DO NOTHING` all present exactly as specified. |
| `apps/api/src/domains/connectors/connectors.types.ts` | 10 exported contracts matching schema 1:1 | ✓ VERIFIED | All types/interfaces present, field names match migration columns. |
| `apps/api/src/core/crypto/secretBox.ts` | `EncryptedEnvelope` + `key_id`/`key_version` | ✓ VERIFIED | Additive, optional fields; `decryptSecret` unchanged; existing `outlook.repository.ts` call site unaffected. |
| `apps/api/src/domains/connectors/dto/connectors.dto.ts` | `CreateConnectionSchema`/`ToggleConnectionSchema`/`ConnectionIdParamSchema` | ✓ VERIFIED | All 3 present (3rd added by WR-01 fix), no `tenant_id` field. |
| `apps/api/src/domains/connectors/connectors.repository.ts` | Tenant-scoped CRUD + claim-with-lock + logs | ✓ VERIFIED | All methods present; every connection-scoped query includes `tenant_id`; batch claim uses `FOR UPDATE SKIP LOCKED`; single-row claim is one atomic `UPDATE`. |
| `apps/api/src/domains/connectors/connectors.service.ts` | Connect/disconnect/toggle/test/refresh/sweep/invoke | ✓ VERIFIED | All methods present and correctly wired; `ensureFreshToken`'s `alreadyLocked` deviation is a documented, justified bug-avoidance (Rule 1 fix), not a plan deviation of concern. |
| `apps/api/src/domains/connectors/connectors.controller.ts` | 7 thin handlers | ✓ VERIFIED | All present, `asyncHandler`-wrapped, no `connectorsRepository` import, all routed through `toPublicConnection`/`parseConnectionId` post-fix. |
| `apps/api/src/domains/connectors/connectors.routes.ts` | Read-open / write-gated routes | ✓ VERIFIED | 3 open GETs, 4 `requireCapability('integration.admin')`-gated POSTs. |
| `apps/api/src/domains/index.ts` | Domain mounted at `/connectors` | ✓ VERIFIED | `router.use('/connectors', connectorsRouter)` present. |
| `apps/api/src/workers/connectorHealthCheck.worker.ts` | BullMQ start/schedule pair | ✓ VERIFIED | Present, calls `connectorsService.runHealthCheckSweep`, `concurrency: 1`. |
| `apps/api/src/server.ts` | Worker registered in `bootstrap()` | ✓ VERIFIED | Import + both call sites present (grep-confirmed lines 18, 134-135) — not dead code like `telematics.worker.ts`. |
| `apps/workspaces/src/lib/api/connectors.api.ts` | Typed client, no credential fields | ✓ VERIFIED | 7 methods, `ConnectionSummary` structurally excludes `credentials_json`/`access_token`/`refresh_token`/`locked_at`/`locked_by`. |
| `apps/workspaces/src/lib/hooks/useConnectors.ts` | React Query hooks | ✓ VERIFIED | All 6 hooks present, mutation hooks invalidate `qk.catalog`. |
| `apps/workspaces/src/components/integrations/ConnectorCard.tsx` | 4-state card, toggle, test, logs, error state | ✓ VERIFIED | All states present; WR-04 error-state fix present; no hardcoded credential strings. |
| `apps/workspaces/src/app/integrations/page.tsx` | `<ConnectorCard connectorId="test-connector" />` mounted | ✓ VERIFIED | Mounted directly below `<OutlookCard />`; `TAB_CATEGORIES` untouched. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `connectors.types.ts` | `033_connector_registry.sql` | Row shapes match columns 1:1 | ✓ WIRED | Confirmed field-by-field. |
| `secretBox.ts` | `connectors.service.ts` | `encryptSecret`/`decryptSecret` calls | ✓ WIRED | `connect()`/`ensureFreshToken` both call `encryptSecret(..., 'default', 1)`/`decryptSecret`. |
| `connectors.repository.ts` | `033_connector_registry.sql` | SQL queries, `FOR UPDATE SKIP LOCKED` | ✓ WIRED | Confirmed in `claimDueConnectionsForHealthCheck`. |
| `connectors.repository.ts` | `core/events/outbox.ts` pattern | `locked_at`/`locked_by` idiom | ✓ WIRED | Mirrors `claimDueEvents` exactly. |
| `actions.handlers.ts` | `connectors.service.ts` | `ACTION_HANDLERS['action.connector.invoke']` → `connectorsService.invokeConnectorAction` | ✓ WIRED | Confirmed via grep, stub fully replaced. |
| `connectors.service.ts` | `connectors.repository.ts` | `ensureFreshToken` → `claimConnectionForRefresh` | ✓ WIRED | Confirmed, plus `alreadyLocked` bypass for the sweep path (documented deviation). |
| `connectors.controller.ts` | `connectors.routes.ts` | `requireCapability('integration.admin')` on write endpoints | ✓ WIRED | Exactly 4 gated POSTs, 3 open GETs. |
| `domains/index.ts` | `connectors.routes.ts` | `router.use('/connectors', connectorsRouter)` | ✓ WIRED | Confirmed. |
| `useConnectors.ts` | `connectors.api.ts` | `useQuery`/`useMutation` call `connectorsApi.*` | ✓ WIRED | Confirmed all 6 hooks. |
| `connectors.api.ts` | `connectors.routes.ts` | `apiFetch` against `/api/v1/connectors/*` | ✓ WIRED | Paths match exactly. |
| `ConnectorCard.tsx` | `useConnectors.ts` | All 6 hooks consumed | ✓ WIRED | Confirmed. |
| `integrations/page.tsx` | `ConnectorCard.tsx` | `<ConnectorCard connectorId="test-connector" />` | ✓ WIRED | Confirmed, mounted below `<OutlookCard />`. |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| `apps/api` compiles cleanly with all connector files | `npx tsc --noEmit -p apps/api/tsconfig.json` | 0 errors | ✓ PASS |
| `apps/workspaces` compiles cleanly, no new connector-related errors | `npx tsc --noEmit -p apps/workspaces/tsconfig.json` | 0 connector-related errors (pre-existing unrelated errors in `plugins.api.test.ts`/`aiGenerator.ts`/`builtinSnapshot*.test.ts` from Phases 37/38, untouched by Phase 40) | ✓ PASS |
| Live server boot / DB-backed request flow | N/A | Not run — no functioning Docker/Postgres/Redis in this environment | ? SKIP (routed to Human Verification) |

### Probe Execution

No `scripts/*/tests/probe-*.sh` convention exists in this repository and none were declared in any Phase 40 plan/summary — skipped (no probes to run).

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|--------------|--------|----------|
| CONN-01 | 40-01, 40-02, 40-03 | Generic catalog + per-tenant connection, secretBox envelope + key_id/key_version | ✓ SATISFIED | See Truth #1. |
| CONN-02 | 40-01, 40-02, 40-03, 40-04, 40-06, 40-07 | Enable/disable without deleting credentials | ✓ SATISFIED | See Truth #2. |
| CONN-03 | 40-01, 40-02, 40-03, 40-04, 40-05, 40-06, 40-07 | Health/status indicator, on-demand test, jittered lock-safe scheduled health check | ✓ SATISFIED (pending live re-check post CR-01 fix) | See Truth #3, Human Verification #1. |
| CONN-04 | 40-01, 40-02, 40-04, 40-06, 40-07 | Per-connection run/attempt log reusing workflow_run shape | ✓ SATISFIED | See Truth #4. |
| CONN-05 | 40-03, 40-05, 40-07 | OAuth2 background refresh, race-guarded, re-auth prompt only on failure | ✓ SATISFIED (pending live re-check post WR-02 fix) | See Truth #5, Human Verification #2. |
| CONN-06 | 40-01, 40-03 | Connector declares actions via same capability model as plugin installs | ✓ SATISFIED | See Truth #6. |

**No orphaned requirements found** — `.planning/REQUIREMENTS.md`'s Traceability table maps CONN-01 through CONN-06 to Phase 40, and all 6 appear in at least one plan's frontmatter `requirements:` field. (Note: `.planning/REQUIREMENTS.md`'s traceability table itself still shows CONN-02/03/04/05 as "Pending" — this is a stale tracking-doc issue, not a code gap; it should be updated to "Complete" as part of phase close-out, alongside CONN-01/CONN-06 which are already marked "Complete" there.)

### Anti-Patterns Found

None. Scanned every file touched by Phase 40 plans and fix commits (`connectors.repository.ts`, `connectors.service.ts`, `connectors.controller.ts`, `connectors.routes.ts`, `connectors.dto.ts`, `connectors.types.ts`, `ConnectorCard.tsx`, `connectors.api.ts`, `useConnectors.ts`, `033_connector_registry.sql`, `secretBox.ts`, `connectorHealthCheck.worker.ts`) for `TBD`/`FIXME`/`XXX`/`TODO`/`HACK`/`PLACEHOLDER`/"not yet implemented"/etc. — zero matches.

### Human Verification Required

### 1. Disconnect-then-sweep resurrection (CR-01 fix, post-checkpoint)

**Test:** Disconnect the Test Connector connection. Wait for the next scheduled health-check sweep tick (or manually trigger `runHealthCheckSweep`) while the connection remains disconnected.
**Expected:** The connection stays `status='disconnected'`, `enabled=false`; no new `connection_logs` row with `kind='health_check', status='succeeded'` appears for it.
**Why human:** This exact scenario is what `40-REVIEW.md`'s CR-01 finding described as a live, reachable bug ("reachable in normal operation... within one health-check cycle after any disconnect"). The fix (`f92dd83`) is verified correct by static/code review, but git history shows the original `40-08` human-verified E2E checkpoint (commits `48ccc23`/`63fa442`) was approved *before* the code review (`35f5c57`) and the fix commits — meaning the checkpoint's "approved" walkthrough never actually exercised this scenario against the fixed code. The fixer itself flagged this as `requires human verification`. This environment has no functioning Postgres/Redis/BullMQ to exercise it here.

### 2. Decrypt-failure handling (WR-02 fix, post-checkpoint)

**Test:** Force a `credentials_json` decrypt/parse failure (corrupt the envelope, or simulate an `ENCRYPTION_KEY` mismatch) on a connected connection, then trigger `testConnection` or a scheduled sweep on it.
**Expected:** Server logs `[Connectors] failed to decrypt credentials for <id>` and the connection proceeds through the refresh-attempt path (a new `connection_logs` row with `kind='refresh'`) rather than silently reporting "still fresh" indefinitely.
**Why human:** Same reasoning as item 1 — the fix (`f29ebd2`) postdates the original E2E checkpoint approval and was flagged by the fixer as requiring human verification; never exercised live. Cannot be exercised in this environment (no running DB/worker stack).

## Gaps Summary

No code-level gaps found. Every Phase 40 must-have (CONN-01 through CONN-06), every artifact, and every key link is present, substantive, and correctly wired, confirmed via direct file reads and clean `tsc --noEmit` builds for both `apps/api` and `apps/workspaces`. All 6 code-review findings (2 Critical, 4 Warning) from `40-REVIEW.md` are durably and correctly fixed in the current codebase — not merely claimed in `40-REVIEW-FIX.md`.

The phase is held at `human_needed` rather than `passed` solely because two of the six applied fixes (CR-01, WR-02) change worker/service control-flow in ways the original `checkpoint:human-verify` task (40-08) never actually exercised — that checkpoint was approved before the code review ran. Both fixes were explicitly self-flagged by the fixer as needing human verification, and neither has had one since. This is a process gap (checkpoint-then-fix ordering), not a code-quality gap. Recommend a short, targeted re-run of the two scenarios above against a live dev stack before closing the phase.

---

*Verified: 2026-07-28T16:33:37Z*
*Verifier: Claude (gsd-verifier)*
