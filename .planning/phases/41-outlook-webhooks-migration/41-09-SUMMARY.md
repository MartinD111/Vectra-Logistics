---
phase: 41-outlook-webhooks-migration
plan: 09
subsystem: api
tags: [integrations, webhooks, crypto, encryption, secretBox, node-test]

# Dependency graph
requires:
  - phase: 41-outlook-webhooks-migration (Plan 41-07)
    provides: backfill-connection-webhook-secrets.ts one-time script and the generate-a-fresh-secret idiom reused here
provides:
  - saveIntegration always leaves a working webhook_secret behind on every connect/re-save, closing CR-02
affects: [41-outlook-webhooks-migration verification, connector-registry-foundation]

# Tech tracking
tech-stack:
  added: []
  patterns: [resolve-or-generate-secret-before-encrypt]

key-files:
  created: [apps/api/src/domains/integrations/integrations.service.test.ts]
  modified: [apps/api/src/domains/integrations/integrations.service.ts]

key-decisions:
  - "resolveWebhookSecret is a private IntegrationsService method (not a standalone util) so it stays scoped to saveIntegration's call site, matching the plan's action spec"
  - "Decrypt-failure fallback logs the error message only (never raw ciphertext/plaintext) and generates a fresh secret rather than failing the save, per T-41-14 accepted-risk disposition"

patterns-established:
  - "Pattern: resolve-or-generate a secret from an existing DB row before persisting a new encrypted envelope, generating fresh only when no existing secret can be recovered (reused from the 41-07 backfill script idiom, now applied at connect/re-save time instead of one-time migration time)"

requirements-completed: [CMIG-02]

# Metrics
duration: 25min
completed: 2026-07-30
---

# Phase 41 Plan 09: Per-Connection webhook_secret on Connect/Re-save Summary

**`saveIntegration` now generates a fresh `webhook_secret` on first connect and preserves the existing one across API-key rotation re-saves, closing CR-02 so no connection created or re-saved after Phase 41 ships is ever left without a working webhook secret.**

## Performance

- **Duration:** 25 min
- **Started:** 2026-07-30T20:43:00Z
- **Completed:** 2026-07-30T21:08:29Z
- **Tasks:** 1
- **Files modified:** 2

## Accomplishments
- `saveIntegration` looks up the connection's existing row via `findCredentialRow` before persisting, and resolves the `webhook_secret` through a new private `resolveWebhookSecret` helper on `IntegrationsService`.
- Existing secrets are preserved verbatim across API-key rotation; brand-new connections get a fresh `crypto.randomBytes(32).toString('hex')` secret; an undecryptable existing envelope degrades gracefully to a fresh secret instead of throwing.
- 4 new unit tests in `integrations.service.test.ts` prove generate-on-first-connect, preserve-on-resave, decrypt-failure fallback, and that the unsupported-provider 400 guard still short-circuits before any DB lookup.

## Task Commits

Each task was committed atomically:

1. **Task 1: saveIntegration generates/preserves a per-connection webhook_secret on every connect and re-save** - `b28700e` (fix)

**Plan metadata:** (this SUMMARY.md commit, made by the orchestrator after wave completion)

## Files Created/Modified
- `apps/api/src/domains/integrations/integrations.service.ts` - Added `ApiCredentialRow` import, `resolveWebhookSecret` private method, and wired `saveIntegration` to look up the existing row and merge `webhook_secret` into the encrypted payload alongside `api_key`.
- `apps/api/src/domains/integrations/integrations.service.test.ts` - New unit test file, 4 tests using `node:test` + `mock.method` on `integrationsRepository`, exercising real `encryptSecret`/`decryptSecret` round-tripping (not mocked) to prove the merged payload shape.

## Decisions Made
- Kept `resolveWebhookSecret` as a private class method rather than a module-level function, matching the plan's exact action spec and keeping it colocated with the one call site.
- Test file imports the real `encryptSecret`/`decryptSecret` from `secretBox.ts` (not mocked) so tests prove real envelope round-tripping — only `integrationsRepository.findCredentialRow`/`upsertCredential` are mocked, matching the plan's instruction and the existing `telematics.worker.test.ts` idiom (`process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);`).

## Deviations from Plan

None - plan executed exactly as written. One environment-level adaptation (not a plan deviation, no code/behavior change): this worktree branch had been created from an older commit (`c6b5cd9`) that predated the phase-41 gap-closure planning commits, so `41-09-PLAN.md` and related planning artifacts were missing at worktree spawn. Fast-forwarded the worktree branch to `main` (`git merge --ff-only main`, safe because HEAD was a strict ancestor of `main` with zero unique commits) before execution to bring in the missing plan files; no source-of-truth planning documents were altered by this step.

## Issues Encountered
- No `node_modules` installed inside the worktree checkout (dependencies are npm-workspace-hoisted at the main repo root and per-app `node_modules`, which are gitignored and thus absent from the fresh worktree). Resolved by setting `NODE_PATH` to the main repo's `apps/api/node_modules` (where `ts-node` and its transitive deps are installed) when invoking the plan's verification command — no source files were changed to work around this, and the same command from the plan (`node --require ts-node/register --test src/domains/integrations/integrations.service.test.ts`) ran unmodified with `NODE_PATH` set.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
`saveIntegration`'s CMIG-02 gap (CR-02) is closed: every connect and re-save now leaves a working `webhook_secret` behind, matching the one-time backfill script's coverage for pre-existing rows (41-07) and closing the remaining gap for anything created/rotated after Phase 41 shipped. No blockers for the remaining gap-closure plans (41-08, 41-10) in this wave, which touch different files.

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-30*

## Self-Check: PASSED

- FOUND: apps/api/src/domains/integrations/integrations.service.ts
- FOUND: apps/api/src/domains/integrations/integrations.service.test.ts
- FOUND: .planning/phases/41-outlook-webhooks-migration/41-09-SUMMARY.md
- FOUND commit: b28700e (fix: saveIntegration webhook_secret)
- FOUND commit: 3ec5d69 (docs: SUMMARY.md)
