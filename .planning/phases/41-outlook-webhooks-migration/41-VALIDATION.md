---
phase: 41
slug: outlook-webhooks-migration
status: final
nyquist_compliant: true
wave_0_complete: true
created: 2026-07-28
reconciled: 2026-07-28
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

## No Dedicated Wave 0 Plan — Reconciliation Note

No plan among 41-01..41-07 is a standalone, test-scaffold-only Wave 0 plan. Instead, every task whose `<verify>` is `MISSING` is followed, within the SAME plan, by a later task that creates the missing test file (or performs the live-DB scripted verification) before that plan is considered complete:

| MISSING task | Resolved by (same plan) |
|---|---|
| 41-01 Task 1 (write `034_connector_reconciliation.sql`, no unit-test harness for raw `.sql`) | 41-01 Task 2 (live apply + `SELECT count(*)`/`to_regclass` scripted assertions) |
| 41-02 Task 1 (`getConnectionById` + `demo_only`-scoped claim query) | 41-02 Task 2 (`connectors.service.test.ts`, `tdd="true"`) |
| 41-03 Task 1 (write `connectors/oauth2.ts`) | 41-03 Task 2 (`oauth2.test.ts`, `tdd="true"`) |
| 41-06 Task 1 (generalize `webhook.service.ts` to per-connection secrets) | 41-06 Task 3 (`webhook.connection-secret.integration.test.ts`) |

This is the accepted substitute for a dedicated Wave 0 plan (per `planner-revision.md`'s task-level `tdd="true"`/behavior-block pattern): the longest gap between a `MISSING` task and its automated proof is exactly one task, always inside the same plan, never crossing a plan boundary. Nyquist's "no 3 consecutive tasks without automated verify" rule is satisfied at the plan-execution level by this pattern.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 41-03-T1/T2 | 41-03 | 1 | CMIG-01 | T-41-05 | `ensureFreshToken` refresh race is guarded by row-level lock (reuses `claimConnectionForRefresh`) | unit (mocked repository) | `node --require ts-node/register --test apps/api/src/domains/connectors/oauth2.test.ts` | Created by 41-03 Task 2 (`oauth2.test.ts`, `tdd="true"`) | ✅ planned — substitute pattern satisfied |
| 41-05-T1 | 41-05 | 2 | CMIG-01 | — | `outlookRepository` reads/writes `connections` not `integration_credentials` | unit (mocked `db.query`, asserting SQL text) | `node --require ts-node/register --test apps/api/src/domains/outlook/outlook.repository.test.ts` | Created by 41-05 Task 1 itself (`tdd="true"`, test-first) | ✅ planned |
| 41-06-T1/T3 | 41-06 | 2 | CMIG-02 | T-41-06 | Company A's webhook secret cannot authenticate company B's traffic | integration (real DB) | `node --require ts-node/register --test apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` | Created by 41-06 Task 3 (same plan as Task 1's per-connection-secret rewrite) | ✅ planned — substitute pattern satisfied |
| 41-01-T1/T2 | 41-01 | 1 | CMIG-03 | T-41-01, T-41-02 | Migration `034_...sql` copies `integration_credentials`/`api_credentials` rows into `connections` with correct status/enabled mapping | integration (real DB, live apply against the dev schema) | 41-01 Task 2's live `migrate.ts` apply + `SELECT count(*)`/`to_regclass` scripted assertions (no `node:test` file — a raw `.sql` migration has no unit-test harness; this manual/scripted check IS the intended test type, see Manual-Only Verifications below) | N/A — verification is Task 2's live-DB scripted assertions, not a `.test.ts` file | ✅ planned — manual/scripted verification is the correct, intentional test type for this requirement |
| 41-07-T1 | 41-07 | 2 | CMIG-03 | — | `telematics.worker.ts` reads `connections`, not `api_credentials`, decrypts via `secretBox` | unit (mocked `db.query`) | `node --require ts-node/register --test apps/api/src/workers/telematics.worker.test.ts` | Created by 41-07 Task 1 itself (`tdd="true"`, first test file for this worker) | ✅ planned |

*Status: ✅ planned (this revision reconciles plan/task IDs pre-execution) · will flip to ✅ green / ❌ red / ⚠️ flaky as execution proceeds.*

---

## Wave 0 Requirements

- [x] `apps/api/src/domains/connectors/oauth2.test.ts` — covers CMIG-01's lock-guarded refresh (mock `connectorsRepository.claimConnectionForRefresh` returning `null` to prove no double-refresh). Created by **41-03 Task 2**, same plan as the `oauth2.ts` implementation (Task 1).
- [x] `apps/api/src/domains/integrations/webhook.connection-secret.integration.test.ts` — covers CMIG-02's negative cross-tenant test, following `plugins.marketplace.integration.test.ts`'s real-DB fixture pattern: insert two companies + two `connections` rows with distinct webhook secrets, compute a valid HMAC signature using company B's secret, POST it against company A's `connection_id`-scoped webhook URL, assert 401. Created by **41-06 Task 3**, same plan as the per-connection-secret rewrite (Task 1).
- [x] `apps/api/src/workers/telematics.worker.test.ts` — no existing test file for this worker at all; at minimum covers `fetchActiveIntegrations` reading `connections` and the defensive `api_key ?? key` credential parse. Created by **41-07 Task 1** itself (`tdd="true"`).

All three Wave 0 gaps identified in RESEARCH.md's Validation Architecture section are covered by the in-plan substitute pattern documented above — no separate Wave 0 plan was needed or created.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|--------------------|
| Migration `034_...sql` applies cleanly and copies existing rows without loss | CMIG-03 | Migration correctness against real accumulated data isn't fully expressible as a unit test — requires running against a schema copy with representative rows | Covered by **41-01 Task 2**: apply via `node --require ts-node/register src/scripts/migrate.ts`, then assert `SELECT count(*) FROM connections WHERE connector_id = 'outlook'` equals the pre-migration `integration_credentials` count, `SELECT count(*) FROM connections WHERE connector_id IN ('samsara','geotab')` equals the pre-migration `api_credentials` count (filtered to those two providers), and `to_regclass('integration_credentials')`/`to_regclass('api_credentials')` both return `NULL` |
| Legacy dead webhook catch-all (`routes/webhookRoutes.ts` → `receiveWebhook` → `WebhookService`) fully removed with no residual route/import | CMIG-02 (no parallel path) | Absence-of-code check, not a runtime assertion | Covered by **41-04 Task 2**: a symbol/path-scoped `grep -rEn` for `integrationRegistry`, `receiveWebhook`, and the exact relative import paths of the 3 deleted service/controller files — deliberately narrowed to exclude the bare `WebhookService`/`webhookRoutes` substrings that legitimately still appear in the kept `domains/integrations/webhook.service.ts` and an unrelated comment in `domains/pod/pod.public.routes.ts` |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies — every `MISSING` task (41-01 T1, 41-02 T1, 41-03 T1, 41-06 T1) is resolved by an automated (or, for 41-01, live-scripted) verify in a later task of the SAME plan.
- [x] Sampling continuity: no 3 consecutive tasks without automated verify — the longest gap between a `MISSING` task and its proof is exactly 1 task, always within the same plan.
- [x] Wave 0 covers all MISSING references — via the in-plan substitute pattern (see "No Dedicated Wave 0 Plan" above); no dedicated Wave 0 plan exists or is required.
- [x] No watch-mode flags — confirmed: every command uses `--test` (single run), never `--watch`.
- [x] Feedback latency < 60s — confirmed: single-file `node:test` runs complete in seconds; full suite ~30-60s.
- [x] `nyquist_compliant: true` set in frontmatter — done (see frontmatter above).

**Approval:** approved (revision reconciliation, 2026-07-28)
