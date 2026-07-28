---
phase: 41
slug: outlook-webhooks-migration
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-07-28
---

# Phase 41 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node built-in `node:test` + `node:assert/strict` |
| **Config file** | none — invoked via `package.json`'s `"test"` script glob |
| **Quick run command** | `node --require ts-node/register --test <file>` (single file) |
| **Full suite command** | `npm test` (from `apps/api/`) — runs `node --require ts-node/register --test src/**/*.test.ts` |
| **Estimated runtime** | ~30-60 seconds (full suite, ~40 existing test files) |

---

## Sampling Rate

- **After every task commit:** Run `node --require ts-node/register --test <changed-file>.test.ts`
- **After every plan wave:** Run `npm test` (from `apps/api/`)
- **Before `/gsd:verify-work`:** Full suite must be green, plus a manual/scripted check that `034_connector_reconciliation.sql` applies cleanly against a copy of the current schema
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 41-01-XX | TBD | 1 | CMIG-01 | Pitfall 10 | `ensureFreshToken` refresh race is guarded by row-level lock (reuses `claimConnectionForRefresh`) | unit (mocked repository) | `node --require ts-node/register --test apps/api/src/domains/connectors/oauth2.test.ts` | ❌ W0 | ⬜ pending |
| 41-01-XX | TBD | 1 | CMIG-01 | — | `outlookRepository` reads/writes `connections` not `integration_credentials` | unit (mocked `db.query`, asserting SQL text) | same pattern as `integrations.repository.test.ts` | ❌ W0 | ⬜ pending |
| 41-02-XX | TBD | 2 | CMIG-02 | Pitfall 9 | Company A's webhook secret cannot authenticate company B's traffic | integration (real DB) | `node --require ts-node/register --test apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` | ❌ W0 | ⬜ pending |
| 41-03-XX | TBD | 2 | CMIG-03 | — | Migration `034_...sql` copies `integration_credentials`/`api_credentials` rows into `connections` with correct status/enabled mapping | integration (real DB, throwaway schema) | manual/scripted verification during migration's own plan-verification step | ❌ W0 | ⬜ pending |
| 41-03-XX | TBD | 2 | CMIG-03 | — | `telematics.worker.ts` reads `connections`, not `api_credentials`, decrypts via `secretBox` | unit (mocked `db.query`) | `node --require ts-node/register --test apps/api/src/workers/telematics.worker.test.ts` | ❌ W0 (no existing test file) | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*
*Task IDs are placeholders — the planner assigns final plan/task IDs; this map's requirement→test binding is what must be preserved.*

---

## Wave 0 Requirements

- [ ] `apps/api/src/domains/connectors/oauth2.test.ts` — covers CMIG-01's lock-guarded refresh (mock `connectorsRepository.claimConnectionForRefresh` returning `null` to prove no double-refresh)
- [ ] `apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` — covers CMIG-02's negative cross-tenant test, following `plugins.marketplace.integration.test.ts`'s real-DB fixture pattern: insert two companies + two `connections` rows with distinct webhook secrets, compute a valid HMAC signature using company B's secret, POST it against company A's `connection_id`-scoped webhook URL, assert 401
- [ ] `apps/api/src/workers/telematics.worker.test.ts` — no existing test file for this worker at all; at minimum cover `fetchActiveIntegrations` reading `connections` and the defensive `api_key ?? key` credential parse

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|--------------------|
| Migration `034_...sql` applies cleanly and copies existing rows without loss | CMIG-03 | Migration correctness against real accumulated data isn't fully expressible as a unit test — requires running against a schema copy with representative rows | Apply migration to a copy of the current schema/dataset; verify row counts match (`integration_credentials` count + `api_credentials` count == new `connections` rows added), spot-check a decrypted `credentials_json` round-trips |
| Legacy dead webhook catch-all (`routes/webhookRoutes.ts` → `receiveWebhook` → `WebhookService`) fully removed with no residual route/import | CMIG-02 (no parallel path) | Absence-of-code check, not a runtime assertion | `grep -r` for `webhookRoutes`, `receiveWebhook`, `WebhookService`, `integrationRegistry` post-deletion — must return zero references outside git history |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
