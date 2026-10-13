---
status: awaiting_human_verify
trigger: "Continue"
created: 2026-10-04
updated: 2026-10-04
---

# Workspace performance follow-through

## Symptoms
- Expected: responsive edits, no unnecessary spreadsheet/PDF code on page load, stable readonly preview during refresh, fresh results required for actions.
- Actual: production build reports ~671 kB first-load JS for project pages, 480 kB for program builder; runtime evaluates full pipelines on each edit and clears results during refresh.
- Reproduction: production build inventory; runtime effect depends on config.blocks and complete input state; static imports XLSX/ZIP/PDF in shared views.
- Timeline: original code, measured bundle baseline after correctness fixes.

## Current Focus
hypothesis: eager library imports and uncached full reevaluation increase startup cost and block typing.
test: bundle build before/after, file/paste/export regression tests, deferred runtime scheduling/cancellation tests and full frontend suite.
expecting: lower first-load bundle, at most one trailing execution during rapid edits, unchanged safe outputs and cancellation.
next_action: validate authenticated production API payloads, real AI/save-reopen and browser performance trace; next work remains renderer splitting/main-thread work and full project-page/inline AI adoption.

## Ownership
- gsd-debug-session-manager/debugger owns lib/programBuilder/parse.ts and lib/miniProgram/docExport.ts and associated tests.
- Root owns runtime.tsx, scheduling helpers/tests, miniProgramBlockViews.tsx, legacy program route lazy exporter call sites.
- Keep helper APIs and persisted schemas compatible. No new package installs, deployments, DB writes or git commits.
- Root baseline session remains awaiting real UI verification; do not rewrite STATE/ROADMAP or user changes.
- Main-thread worker migration, global navigation summary endpoints and unified canvas remain later work, not claimed complete here.

## Evidence
- timestamp: 2026-10-04
  finding: production build passed; project page 671 kB, programs builder 480 kB, runner 460 kB first-load JS.

## Resolution
root_cause: eager import graph and immediate complete reevaluation.
fix: parser XLSX/ZIP and exporter calls now lazy; 200ms trailing builder execution with abort/late-result guards; display-only changes do not rerun the engine; read-only table retains last successful rows while export/copy actions require fresh output.
verification: integrated 67/67 frontend tests, 11/11 targeted isolated API tests, API build, all three frontend typechecks, workspace lint (existing warnings) and production workspace build passed. Final first-load JS after canvas integration: programs/[id] 480→179 kB, runner 460→156 kB, project pages 671→499 kB. These are build estimates, not browser INP/LCP measurements. Navigation summary endpoint/Navbar integration and tenant/filter/invalidation tests complete; broader full-tree consumers remain unchanged and full phase 2 is not complete.

## Integrated handoff 2026-10-04
- Added real RuntimeProvider callback/effect regression: last readonly rows remain, actions empty immediately on changes before effect cleanup, display-only edits do not evaluate, errors invalidate display, disabled preview has no actionable rows.
- Program detail query now keys by session identity; update uses serialized session-bound mutation so queued/late saves do not adopt a newer login.
- Intake wizard direct program persistence now refreshes navigation/program queries.
- UI contract approved by independent checker; single mini-program canvas/history vertical slice implemented in separate mini-program-canvas session.
- Root synthetic browser checks: exact middle slash insertion and new target focus; filtered/no-results palette/Escape focus return; sample2-row table/copy readiness; inline settings; Undo/Redo/title and structural Delete+Undo; dependency-invalid move rejected; failed save keeps draft and Retry. No viewport overflow for fixture at360/768/1440px.
- Temporary synthetic review route removed through apply_patch; root-owned dev service stopped and browser tab closed. No business records, deployment, dependencies or commits changed by verification.
- After temporary route removal, an initial typecheck saw stale generated .next route declarations; production build regenerated them and subsequent canonical typecheck passed. No source type error remained.
- Chrome DevTools performance tools unavailable (web-perf availability gate); do not claim measured INP/LCP or full dark-mode/a11y/live-provider verification.
