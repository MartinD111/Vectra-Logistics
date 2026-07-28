---
phase: 40-connector-registry-foundation
reviewed: 2026-07-28T00:00:00Z
depth: standard
files_reviewed: 16
files_reviewed_list:
  - database/migrations/033_connector_registry.sql
  - apps/api/src/domains/connectors/connectors.types.ts
  - apps/api/src/core/crypto/secretBox.ts
  - apps/api/src/domains/connectors/dto/connectors.dto.ts
  - apps/api/src/domains/connectors/connectors.repository.ts
  - apps/api/src/domains/connectors/connectors.service.ts
  - apps/api/src/domains/actions/actions.handlers.ts
  - apps/api/src/domains/connectors/connectors.controller.ts
  - apps/api/src/domains/connectors/connectors.routes.ts
  - apps/api/src/domains/index.ts
  - apps/api/src/workers/connectorHealthCheck.worker.ts
  - apps/api/src/server.ts
  - apps/workspaces/src/lib/api/connectors.api.ts
  - apps/workspaces/src/lib/hooks/useConnectors.ts
  - apps/workspaces/src/components/integrations/ConnectorCard.tsx
  - apps/workspaces/src/app/integrations/page.tsx
findings:
  critical: 2
  warning: 4
  info: 3
  total: 9
status: issues_found
---

# Phase 40: Code Review Report

**Reviewed:** 2026-07-28T00:00:00Z
**Depth:** standard
**Files Reviewed:** 16
**Status:** issues_found

## Summary

Reviewed the connector-registry foundation (schema, repository, service, actions-handler wiring,
health-check worker, and the workspaces UI). The claim-with-lock scaffolding for the health-check
sweep and refresh race guard (`claimDueConnectionsForHealthCheck` / `claimConnectionForRefresh`) is
sound and well-documented. However, two BLOCKER-level issues were found:

1. A genuine state-machine bug: disconnecting a connection never clears `enabled`, and the
   background health-check sweep filters only on `enabled = true` (not `status`). Combined with
   `ensureFreshToken`'s "no expiry → treat as fresh" early-return, this causes the scheduled worker
   to silently flip a **disconnected** connection's status back to `'connected'` on its next sweep,
   without ever re-establishing credentials. This is reachable in normal operation (no
   attacker/edge-case required) within one health-check cycle after any disconnect.
2. Every connector API response (`GET /connections/:id`, `POST .../test`, `.../toggle`,
   `.../connections`) serializes the raw `ConnectionRow` — including the encrypted credential
   envelope (`credentials_json`) and internal lock metadata (`locked_at`, `locked_by`,
   `created_by`) — directly to the browser for any authenticated company user (not just admins).
   The frontend's own `ConnectionSummary` type deliberately narrows these fields with a comment
   saying they are "never sent to... the UI," but nothing on the backend enforces that; the
   comment describes intent, not actual behavior.

Additional warnings cover missing input validation on route params/query strings, a silent
error-swallowing path that can mask genuine credential-corruption bugs, and a frontend error-state
gap.

## Critical Issues

### CR-01: Background health-check sweep resurrects disconnected connections to "connected"

**File:** `apps/api/src/domains/connectors/connectors.repository.ts:163-172` (disconnectConnection),
`apps/api/src/domains/connectors/connectors.repository.ts:183-207` (claimDueConnectionsForHealthCheck),
`apps/api/src/domains/connectors/connectors.service.ts:140-151` (ensureFreshToken),
`apps/api/src/domains/connectors/connectors.service.ts:244-251` (healthCheckOne)

**Issue:**
`disconnectConnection` sets `status = 'disconnected'`, `credentials_json = NULL`, but leaves
`enabled` untouched (it stays `TRUE` from the prior connect). `claimDueConnectionsForHealthCheck`'s
claim query only filters `WHERE enabled = true` — it never excludes `status = 'disconnected'` — so
once `next_health_check_at` elapses (at most a few minutes later, since it's never reset by
disconnect), the disconnected-but-still-enabled row is claimed by the next sweep.

Inside `healthCheckOne` → `ensureFreshToken`, a `null` `credentials_json` becomes
`creds = { demo: true }` (no `expires_at`), which hits the early-return branch
`if (!creds.expires_at || ...) return connection; // still fresh` — returning the **unmodified**
connection object (status still `'disconnected'`). Back in `healthCheckOne`:

```ts
const resultStatus: ConnectionStatus = refreshed.status === 'needs_reauth' ? 'needs_reauth' : 'connected';
```

Since `'disconnected' !== 'needs_reauth'`, `resultStatus` is computed as `'connected'`.
`completeHealthCheck` then unconditionally writes `status = 'connected'` (and a `health_check`
log row with `status: 'succeeded'`), even though `credentials_json` is still `NULL`. The UI will
show a green "Connected" badge and enable "Test connection" for a connection that has no
credentials at all, and `invokeConnectorAction`'s `connection.status !== 'connected'` guard —
the only status check it performs — would now incorrectly pass.

This is a foundational bug: every future real connector (Phase 41/42) built on this same
`enabled`/`status` contract will inherit the same silent-resurrection behavior.

**Fix:**
Either (a) make disconnect also pause health checks, or (b) make the claim query and/or the sweep
logic status-aware. E.g.:

```ts
// connectors.repository.ts — disconnectConnection
async disconnectConnection(tenantId: string, id: string): Promise<ConnectionRow | null> {
  const { rows } = await db.query<ConnectionRow>(
    `UPDATE connections
     SET status = 'disconnected', credentials_json = NULL, connected_at = NULL,
         enabled = FALSE, updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2
     RETURNING *`,
    [id, tenantId],
  );
  return rows[0] ?? null;
}
```

and/or guard in `claimDueConnectionsForHealthCheck`:

```sql
WHERE enabled = true
  AND status <> 'disconnected'
  AND (next_health_check_at <= NOW() OR ...)
```

and/or make `healthCheckOne` a no-op when `connection.credentials_json === null` rather than
inferring `'connected'` from "not needs_reauth".

Also note: `disconnect()` in `connectors.service.ts:87-101` does not release/verify any in-flight
lock before disconnecting — if a sweep is mid-flight holding `locked_at`, the sweep's later
`completeHealthCheck` can overwrite the user's just-issued disconnect. Fixing (a) above also closes
most of this race, but the ordering should be reviewed together.

### CR-02: Connection API responses leak the encrypted credential envelope and internal lock metadata

**File:** `apps/api/src/domains/connectors/connectors.controller.ts:8-46`,
`apps/api/src/domains/connectors/connectors.types.ts:30-47`

**Issue:**
`listCatalog`, `getConnectionDetail`, `createConnection`, `toggleConnection`, and `testConnection`
all serialize the full repository `ConnectionRow` back to the client via `res.json(...)`. `ConnectionRow`
includes `credentials_json` (the AES-256-GCM envelope: IV + auth tag + ciphertext),
`granted_action_kinds`, `locked_at`, `locked_by` (worker id/hostname), and `created_by`. None of
these are stripped before the response leaves the controller. This is reachable by **any
authenticated company user** — the GET routes (`listCatalog`, `getConnectionDetail`,
`listConnectionLogs`) intentionally have no `requireCapability('integration.admin')` guard, per the
service's own comment ("any authenticated company user can view connector/connection status") —
compounding exposure beyond just admins.

The frontend's `apps/workspaces/src/lib/api/connectors.api.ts` defines a narrower
`ConnectionSummary` type with an explicit comment: "Deliberately excludes credentials_json/
granted_action_kinds/locked_at/locked_by ... backend-internal fields never sent to or needed by the
UI." This comment describes the *intended* contract, but TypeScript interfaces don't strip runtime
fields — the actual JSON payload over the wire still contains all of them, contradicted by the
comment's own claim.

While the envelope is encrypted (not the plaintext token), shipping ciphertext/IV/auth-tag and
internal scheduler/lock state to the browser needlessly widens the attack surface (e.g. if the
encryption key is ever rotated/compromised, or a future bug in secretBox.ts weakens the cipher) and
violates least-privilege for non-admin tenant members.

**Fix:** Add an explicit repository→DTO projection in the service or controller before responding,
e.g.:

```ts
// connectors.service.ts (or a new connectors.mapper.ts)
function toPublicConnection(row: ConnectionRow) {
  const { credentials_json, granted_action_kinds, locked_at, locked_by, created_by, ...pub } = row;
  return pub;
}
```

and have every controller handler map through it before calling `res.json(...)`, matching the
`ConnectionSummary` shape the frontend already expects.

## Warnings

### WR-01: Route params and `limit` query string are not validated before hitting the database

**File:** `apps/api/src/domains/connectors/connectors.controller.ts:13-16, 37-40, 42-46`

**Issue:** `getConnectionDetail`, `testConnection`, and `listConnectionLogs` pass `req.params.id`
straight into repository calls without validating it looks like a UUID; a malformed id produces an
uncaught Postgres "invalid input syntax for type uuid" error, which `errorHandler.ts` converts to a
generic, unhelpful 500 instead of a clean 400. Separately, `listConnectionLogs`:

```ts
const limit = req.query.limit ? Number(req.query.limit) : 10;
```

has no bounds/NaN check. `?limit=abc` → `Number('abc') = NaN` → bound as SQL parameter `LIMIT $3`
→ Postgres throws `invalid input syntax for type integer: "NaN"` → 500. `?limit=-1` similarly
triggers "LIMIT must not be negative." Neither case is a security issue (queries are parameterized,
no injection), but both turn ordinary bad input into unhandled-exception noise in logs and opaque
500s for the client.

**Fix:**
```ts
const rawLimit = Number(req.query.limit);
const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 10;
```
and validate `req.params.id` with a small Zod UUID schema (or a regex guard) before calling the
service, returning `AppError(400, 'Invalid connection id')` on failure.

### WR-02: Decrypt/parse failures in `ensureFreshToken` are silently swallowed

**File:** `apps/api/src/domains/connectors/connectors.service.ts:140-147`

**Issue:**
```ts
try {
  creds = connection.credentials_json
    ? (JSON.parse(decryptSecret(connection.credentials_json)) as ConnectionCredentials)
    : { demo: true };
} catch {
  creds = { demo: true };
}
```
Any failure to decrypt or parse `credentials_json` (e.g. `ENCRYPTION_KEY` rotated without
re-encrypting existing rows, or a corrupted envelope) is silently treated as `{ demo: true }` — no
`expires_at`, so the very next check (`!creds.expires_at || ...`) returns "still fresh" and never
attempts a refresh, never flags `needs_reauth`, and never logs anything. A production key-rotation
or data-corruption bug would be completely invisible: the connection would appear perpetually
healthy while actually holding undecryptable credentials.

**Fix:** Log the swallowed error (`console.error('[Connectors] failed to decrypt credentials for', connection.id, err)`)
and treat a decrypt failure as "needs refresh now" (or transition straight to `needs_reauth`)
rather than "fresh forever."

### WR-03: `disconnect()` does not check for or clear an in-flight health-check lock

**File:** `apps/api/src/domains/connectors/connectors.service.ts:87-101`

**Issue:** `disconnect()` reads the connection, then calls `disconnectConnection` without checking
`locked_at`/`locked_by`. If a health-check sweep already claimed this row moments earlier, its
later `completeHealthCheck` call (which unconditionally sets `status`/`last_health_check_at`/
`next_health_check_at` and clears the lock) can run after the user's disconnect completes,
overwriting the disconnect with whatever status the in-flight health check computed — compounding
CR-01 above. This is a real, if narrow, race window.

**Fix:** Have `disconnectConnection`'s `UPDATE` also clear `locked_at`/`locked_by` and use it as the
source of truth (last-writer-wins on `updated_at`), or have `completeHealthCheck` skip the status
write when the row's `status` is already `'disconnected'`.

### WR-04: `ConnectorCard` has no error-state handling for the catalog query

**File:** `apps/workspaces/src/components/integrations/ConnectorCard.tsx:40, 52-60`

**Issue:**
```ts
const { data: catalog, isLoading } = useConnectorCatalog();
...
if (isLoading) { ... }
if (!entry) return null;
```
`useConnectorCatalog`'s `isError`/`error` state is never read. If the catalog fetch fails (500,
network error, auth expiry), `catalog` stays `undefined`, `isLoading` becomes `false`, `entry` is
`undefined`, and the component silently renders nothing — giving the user no indication that the
connector card failed to load versus legitimately not existing.

**Fix:** Destructure `isError` from `useConnectorCatalog()` and render a minimal inline error state
(mirroring whatever pattern `OutlookCard` uses, if any) instead of returning `null`.

## Info

### IN-01: `encryptSecret`'s new `keyId`/`keyVersion` parameters are unused in practice

**File:** `apps/api/src/core/crypto/secretBox.ts:37, 49-50`; call sites
`apps/api/src/domains/connectors/connectors.service.ts:69, 162`

**Issue:** `encryptSecret` now accepts `keyId`/`keyVersion`, stored in the envelope, but
`decryptSecret` explicitly ignores them (per its own comment, "actual per-key-id key selection is
out of scope for this phase"), and every call site in this phase passes the literal defaults
(`'default'`, `1`). This is fine as a forward-compatible envelope shape, but as shipped it's
write-only plumbing with no behavior attached — worth a one-line note in the PR/plan so a future
reader doesn't assume key rotation is partially implemented.

**Fix:** No action required now; consider a `// TODO(DEF-06)` marker at the call sites, or simply
call `encryptSecret(json)` without the redundant explicit defaults until rotation lands.

### IN-02: `connect()`/`disconnect()` perform multiple non-transactional writes

**File:** `apps/api/src/domains/connectors/connectors.service.ts:57-101`

**Issue:** `connect()` calls `upsertConnection`, then `insertLog`, then `recordEvent` as three
separate, unguarded `await`s. If `insertLog` or `recordEvent` throws after `upsertConnection`
already committed, the connection ends up `'connected'` with no corresponding log/activity-event
row, silently breaking the audit trail this phase's design otherwise relies on (CONN-04). This
matches the wider codebase's existing convention of not wrapping such calls in a DB transaction
(e.g. similar patterns elsewhere), so this is a minor consistency note rather than a new problem
introduced by this phase.

**Fix:** Consider wrapping connect/disconnect's write + log + audit sequence in a single
transaction (`db.connect()` / `BEGIN...COMMIT`), consistent with `actions.service.ts::invoke`'s
pattern in the same codebase.

### IN-03: Misleading 404 when attempting to connect a non-demo connector

**File:** `apps/api/src/domains/connectors/connectors.service.ts:62-66`

**Issue:**
```ts
if (!definition.demo_only) {
  throw new AppError(404, 'Connector not found in catalog');
}
```
When a connector definition genuinely exists in the catalog (e.g. a future real connector row) but
isn't yet demo-enabled, the error message claims it isn't in the catalog at all, which is
inconsistent with `listCatalog` showing it as a valid entry. Low severity since it's currently
unreachable (only `test-connector`, which is `demo_only`, exists), but will surface confusingly as
soon as a second connector definition is seeded.

**Fix:** Use a distinct message/status, e.g. `AppError(501, 'Connector not yet available for connect')`.

---

_Reviewed: 2026-07-28T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
