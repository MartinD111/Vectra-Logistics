---
phase: 42
slug: gmail-connector-end-to-end
status: draft
nyquist_compliant: false
wave_0_complete: false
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
| 42-01-XX | TBD | 1 | CMIG-04 | V6 Cryptography | `beginAuthorize`/`exchangeCode` produce Google-shaped URLs/requests when given Gmail's `OAuth2ProviderConfig` (including `extraAuthorizeParams`) | unit | `node --require ts-node/register --test src/domains/connectors/oauth2.test.ts` | ✅ existing file, extend with Gmail-config cases | ⬜ pending |
| 42-01-XX | TBD | 1 | CMIG-04 | V3 Session Management | `connect()` returns `{mode:'redirect'}` when Google env vars are configured, immediate-connect when not | unit | `node --require ts-node/register --test src/domains/connectors/connectors.service.test.ts` | ✅ existing file, extend | ⬜ pending |
| 42-01-XX | TBD | 1 | CMIG-04 | — | `testConnection()`/`healthCheckOne()` call the Gmail profile endpoint and correctly map 200→connected / non-200→needs_reauth | unit | same file, mock `global.fetch` for the profile call | ✅ existing file, extend | ⬜ pending |
| 42-01-XX | TBD | 1 | CMIG-04 | — | `claimDueConnectionsForHealthCheck` includes an enabled Gmail connection alongside `demo_only` ones, still excludes Outlook | unit | new test in `connectors.repository.test.ts` (or extend `connectors.service.test.ts` if repository tests require a live DB) | ❌ Wave 0 — verify whether repository tests are mockable or require an integration DB | ⬜ pending |
| 42-01-XX | TBD | 1 | CMIG-04 | V4 Access Control | Unauthenticated `GET /connectors/callback` reaches the handler without a 401, authenticated routes still require a token | integration/smoke | manual `curl`/Postman against a running dev server (no route-level test precedent found for `connectors.routes.ts` or `outlook.routes.ts`) | ❌ Wave 0 — manual/checkpoint verification, not automated | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Confirm whether `connectors.repository.ts` has any existing `.test.ts` file — none was found during research (`connectors.service.test.ts` and `oauth2.test.ts` were the only two connectors-domain test files located). If repository-layer tests don't exist yet, the widened `claimDueConnectionsForHealthCheck` query change may need to be verified via `connectors.service.test.ts`-level mocking instead of a dedicated repository test, or via a manual DB check.
- [ ] No existing precedent for testing Express route-level auth-middleware placement (does `GET /callback` actually skip `authenticateToken`?) — likely a manual verification step (`curl` without an Authorization header against a running dev server), consistent with how Outlook's own `/callback` route appears to be verified.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `GET /connectors/callback` bypasses `authenticateToken` while mutating routes still require a token | CMIG-04 | No route-level auth-middleware test precedent exists in this codebase for `connectors.routes.ts` or `outlook.routes.ts` | `curl` the callback route without an `Authorization` header against a running dev server and confirm it reaches the handler (not a 401); then `curl` a mutating route (e.g. `POST /connectors/gmail/connect`) without a token and confirm it 401s |
| End-to-end OAuth2 connect/refresh against real Google credentials | CMIG-04 | Requires a live Google OAuth client (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`) not available in CI | Connect a real Gmail account via the Integrations Hub UI in a dev environment with Google credentials configured; verify status badge, health check, and run log populate correctly |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
