---
phase: 41-outlook-webhooks-migration
plan: 04
subsystem: api
tags: [express, integrations, webhooks, security, gate-cameras, yard]

# Dependency graph
requires:
  - phase: 40-connector-registry-foundation
    provides: connector registry/connection lifecycle that CMIG-02's later per-connection-secret work builds on
provides:
  - Deletion of the entire dead legacy integration/webhook mount (POST /api/webhooks/:provider with zero verification, plus the parallel /api/integrations mount and its integrationRegistry singleton/9 stub adapters)
  - A dedicated public route file (gate.public.routes.ts) carrying ANPR/OCR gate-camera webhooks at their original URLs, decoupled from the deleted webhookRoutes.ts
affects: [41-06 (CMIG-02 per-connection-secret work), connectors]

# Tech tracking
tech-stack:
  added: []
  patterns: [dedicated *.public.routes.ts files per domain for no-auth surfaces, mirroring pod.public.routes.ts]

key-files:
  created: [apps/api/src/domains/yard/gate.public.routes.ts]
  modified: [apps/api/src/server.ts]

key-decisions:
  - "Deleted integrationsRoutes.ts alongside webhookRoutes.ts in the same task, since PATTERNS.md's Discovery Note confirmed both share the exact same integrationRegistry dependency — deleting the registry without removing this second mount would fail to compile"
  - "Re-homed ANPR/OCR onto a new gate.public.routes.ts (mirroring pod.public.routes.ts's public-route precedent) rather than deleting them, preserving the exact external URLs (/api/webhooks/anpr, /api/webhooks/ocr) gate cameras already POST to — zero device reconfiguration needed"

patterns-established:
  - "New no-auth webhook/public surfaces get their own dedicated {domain}.public.routes.ts file (not authenticateToken-wrapped), mounted directly in server.ts, following pod.public.routes.ts's precedent"

requirements-completed: [CMIG-02]

# Metrics
duration: ~20min (across a session-limit reset; wall clock spans 2026-07-28T22:59Z to 2026-07-29T07:17Z but active work was continuous within each session)
completed: 2026-07-29
---

# Phase 41 Plan 04: Delete Legacy Integration/Webhook Mount Summary

**Deleted the unauthenticated `POST /api/webhooks/:provider` catch-all and the parallel `/api/integrations` mount (5 files, `integrationRegistry` + 9 stub adapters), re-homing ANPR/OCR gate-camera webhooks onto a new dedicated public route file at their original URLs.**

## Performance

- **Duration:** ~20 min of active work (session was interrupted by a session-limit reset between Task 1 and Task 2; work resumed exactly where it left off per coordinator instruction)
- **Started:** 2026-07-28T22:59:20+02:00 (first commit in this plan's sequence)
- **Completed:** 2026-07-29T07:17:48+02:00
- **Tasks:** 2 completed
- **Files modified:** 7 (5 deleted, 1 created, 1 modified)

## Accomplishments
- Deleted the worse-guarded second unauthenticated webhook surface (`POST /api/webhooks/:provider`, zero signature/secret verification) discovered during Phase 41 research, per D-01
- Deleted the parallel `/api/integrations` legacy mount (`integrationsController.ts`, `integrationsRoutes.ts`) sharing the same `integrationRegistry` dependency, confirmed by PATTERNS.md's Discovery Note
- Deleted `integrationService.ts`'s `integrationRegistry` singleton and all 9 unimplemented stub adapters (Samsara, Geotab, Webfleet, Wialon, Transporeon, Alpega, Google Maps, Here Maps, OSRM)
- Re-homed ANPR/OCR gate-camera webhooks onto a new `apps/api/src/domains/yard/gate.public.routes.ts`, preserving their exact original public URLs (`/api/webhooks/anpr`, `/api/webhooks/ocr`) so no device reconfiguration is needed
- Verified the build compiles clean (`npm run build` in `apps/api/` exits 0) and a narrowed, symbol/path-scoped grep for all deleted modules returns zero matches

## Task Commits

Each task was committed atomically:

1. **Task 1: Confirm blast radius and delete the 5 legacy files** - `42e55a6` (chore)
2. **Task 2: Re-home ANPR/OCR onto a dedicated public route file and remove dead mounts from server.ts** - `0f4faa2` (feat)

_Session note: a session-limit interruption occurred between Task 1 (committed) and Task 2 (uncommitted at time of interruption). Execution resumed from the exact uncommitted state per coordinator instruction — no work was redone, no commits were duplicated._

## Files Created/Modified
- `apps/api/src/domains/yard/gate.public.routes.ts` (created) - Public (no `authenticateToken`) router carrying `POST /anpr` and `POST /ocr`, mirroring `pod.public.routes.ts`'s precedent; gate JWT (`verifyTrustedPublicRequest`, verified inside the handlers) is the only credential
- `apps/api/src/server.ts` (modified) - Removed `integrationsRoutes`/`webhookRoutes` imports and their `/api/integrations`/`/api/webhooks` mounts; added `gatePublicRoutes` import mounted at `/api/webhooks` in their place
- `apps/api/src/routes/webhookRoutes.ts` (deleted) - The unauthenticated `/:provider` catch-all plus the `/anpr`/`/ocr` routes (re-homed, not lost)
- `apps/api/src/controllers/integrationsController.ts` (deleted) - `listIntegrations`, `getConnectedIntegrations`, `connectIntegration`, `disconnectIntegration`, `testIntegration`, `receiveWebhook`
- `apps/api/src/services/webhookService.ts` (deleted) - Legacy `WebhookService` class with TODO-stub `routeToHandler`/`handleTelematicsEvent`/`handleTMSEvent`
- `apps/api/src/services/integrationService.ts` (deleted) - `integrationRegistry` singleton + 9 stub adapter classes, all methods unimplemented `console.log` stubs
- `apps/api/src/routes/integrationsRoutes.ts` (deleted) - The parallel `/api/integrations` mount

## Decisions Made
- Deleted `integrationsRoutes.ts`/`integrationsController.ts` in the same task as `webhookRoutes.ts`, per PATTERNS.md's Discovery Note confirming they share the exact `integrationRegistry` dependency — deleting the registry without removing this second mount would have failed to compile
- Preserved ANPR/OCR gate-camera routes verbatim at their original URLs by re-homing them onto a new `gate.public.routes.ts` rather than deleting them, matching D-02's scope boundary (gate-camera auth via `verifyTrustedPublicRequest` is unrelated to the D-01 deletion and was left untouched)

## Deviations from Plan

None - plan executed exactly as written. Both tasks matched their `<action>` and `<acceptance_criteria>` blocks precisely; the blast-radius re-confirmation search in Task 1 found exactly the 7 expected hits (5 files to delete + `server.ts` + the two confirmed-unrelated files: `apps/api/src/domains/integrations/webhook.service.ts` and `apps/api/src/domains/pod/pod.public.routes.ts`), with no new consumers of the deleted files found.

## Issues Encountered

- **Worktree missing `node_modules`:** this worktree has no `node_modules` installed at any level (root, `apps/api/`), which is a pre-existing environment condition unrelated to this plan's code changes — the main repo checkout (`C:\Users\marti\AMS d.o.o\vectra-platform`) has `apps/api/node_modules` fully installed and builds clean with zero errors. Verified this plan's build correctness by creating a temporary Windows junction (`apps/api/node_modules` -> main repo's `apps/api/node_modules`) for the duration of the `npm run build` verification, then removing the junction immediately after (`node_modules/` is gitignored; nothing under it was ever staged or committed). `npm run build` (from `apps/api/`) exited 0 with zero TypeScript errors using this junction. The narrowed grep verification (independent of `node_modules`) also returned zero matches.

## User Setup Required

None - no external service configuration required. This plan only deletes dead server-side routing surfaces and re-homes two existing internal routes; no new environment variables, secrets, or dashboard configuration.

## Next Phase Readiness
- The worse-guarded unauthenticated webhook surface is fully removed, closing it out ahead of Plan 41-06's per-connection-secret work (CMIG-02) so no even-less-guarded parallel path remains standing while that work lands
- `gate.public.routes.ts` establishes a clean, minimal precedent for future no-auth route files, matching `pod.public.routes.ts`
- No blockers for subsequent 41-xx plans in this wave — this plan touched only `server.ts` and the yard domain's new public-routes file, with no file overlap with sibling plans 41-01/41-02/41-03

---
*Phase: 41-outlook-webhooks-migration*
*Completed: 2026-07-29*
