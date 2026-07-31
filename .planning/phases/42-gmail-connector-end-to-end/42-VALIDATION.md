---
phase: 42
slug: gmail-connector-end-to-end
status: final
nyquist_compliant: true
wave_0_complete: true
created: 2026-07-31
---

# Phase 42 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node's built-in `node:test` + `node:assert/strict` |
| **Config file** | none — invoked directly via `package.json`'s `test` script |
| **Quick run command** | `npm --workspace apps/api test -- --test-name-pattern=connectors` (or run the specific new/changed `.test.ts` file directly with `node --require ts-node/register --test path/to/file.test.ts`) |
| **Full suite command** | `npm --workspace apps/api run test` (`node --require ts-node/register --test src/**/*.test.ts`) |
| **Estimated runtime** | ~30 seconds |

Existing precedent files to extend, not replace: `apps/api/src/domains/connectors/oauth2.test.ts`
(mocks `global.fetch` and `connectorsRepository` methods via `node:test`'s `mock.method`/`mock.fn`)
and `apps/api/src/domains/connectors/connectors.service.test.ts` (sets `ENCRYPTION_KEY`/
`DEPLOYMENT_MODE` env vars once at module load, builds a service-context via
`buildServiceRequestContext`).

---

## Sampling Rate

- **After every task commit:** Run `node --require ts-node/register --test src/domains/connectors/*.test.ts`
- **After every plan wave:** Run `npm --workspace apps/api run test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 42-01-01 | 42-01 | 1 | CMIG-04 | V6 Cryptography | `beginAuthorize`/`exchangeCode` produce Google-shaped URLs/requests when given Gmail's `OAuth2ProviderConfig` (including `extraAuthorizeParams`) | unit | `node --require ts-node/register --test src/domains/connectors/oauth2.test.ts` | ✅ existing file, extended with Gmail-config cases | ⬜ pending execution |
| 42-02-01 | 42-02 | 2 | CMIG-04 | V3 Session Management | `connect()` returns `{mode:'redirect'}` when Google env vars are configured, immediate-connect when not | unit | `node --require ts-node/register --test src/domains/connectors/connectors.service.test.ts` | ✅ existing file, extended | ⬜ pending execution |
| 42-02-01 | 42-02 | 2 | CMIG-04 | — | `testConnection()`/`healthCheckOne()` call the Gmail profile endpoint and correctly map 200→connected / non-200→needs_reauth | unit | same file, mock `global.fetch` for the profile call | ✅ existing file, extended | ⬜ pending execution |
| 42-01-03 | 42-01 | 1 | CMIG-04 | — | `claimDueConnectionsForHealthCheck` includes an enabled Gmail connection alongside `demo_only` ones, still excludes Outlook | integration | `connectors.repository.gmail-sweep.integration.test.ts` (new file, plan 42-01 Task 3) | ✅ resolved — new integration test file created | ⬜ pending execution |
| 42-04-01 | 42-04 | 4 | CMIG-04 | V4 Access Control | Unauthenticated `GET /connectors/callback` reaches the handler without a 401, authenticated routes still require a token | integration/smoke | live curl auth-bypass proof (plan 42-04 Task 1) | ✅ resolved — explicit plan task, not deferred | ⬜ pending execution |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] Confirmed `connectors.repository.ts` had no existing `.test.ts` file. Resolved in planning: plan 42-01 Task 3 creates a new `connectors.repository.gmail-sweep.integration.test.ts` to cover the widened `claimDueConnectionsForHealthCheck` query change.
- [x] Confirmed no existing precedent for testing Express route-level auth-middleware placement. Resolved in planning: plan 42-04 Task 1 performs a live curl auth-bypass proof (`GET /connectors/callback` without a token reaches the handler; mutating routes still 401 without one) as an explicit, non-deferred task.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `GET /connectors/callback` bypasses `authenticateToken` while mutating routes still require a token | CMIG-04 | No route-level auth-middleware test precedent exists in this codebase for `connectors.routes.ts` or `outlook.routes.ts` | `curl` the callback route without an `Authorization` header against a running dev server and confirm it reaches the handler (not a 401); then `curl` a mutating route (e.g. `POST /connectors/gmail/connect`) without a token and confirm it 401s |
| End-to-end OAuth2 connect/refresh against real Google credentials | CMIG-04 | Requires a live Google OAuth client (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`) not available in CI | Connect a real Gmail account via the Integrations Hub UI in a dev environment with Google credentials configured; verify status badge, health check, and run log populate correctly |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 30s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-07-31 (via gsd-plan-checker verification pass, 0 blockers)
