---
status: awaiting_human_verify
trigger: "okej se strinjam pejdi v akcijo"
created: 2026-10-04
updated: 2026-10-04
---

# Workspace baseline stabilization

## Symptoms
- Expected: correct numbers, reliable page saving, usable authenticated AI, private attachments and honest AI errors.
- Actual: decimal commas corrupt values; page saves can race/fail silently; non-admin AI is blocked by config; intake is unauthenticated and falls back to fabricated results.
- Errors: workspace typecheck and lint fail; generated configuration accepts malformed fields and crashes on null blocks.
- Timeline: existing implementation, confirmed by code audit on 2026-10-04.
- Reproduction: audit reproduction showed 123,45 -> 12345; null generated block throws; steps:string accepted.

## Current Focus
hypothesis: missing boundary validation, stale session state and unsynchronized saves cause confirmed failures.
test: targeted pure unit tests, HTTP auth tests and typechecks, followed by full web regression suite.
expecting: rejection of invalid inputs, honest errors, tenant-scoped authenticated AI and sequential saves.
next_action: finish final session-isolation regression, then verify delayed/offline saves and dispatcher AI in the real UI; continue roadmap performance/canvas phases separately.

## Work ownership
- Session manager/debugger owns apps/api/src/domains/intake/** and apps/workspaces/src/components/intake/IntakeChatBox.tsx plus its tests. No other source edits or git commits.
- Root owns remaining fixes and final integration verification.
- Preserve all pre-existing dirty files. Do not alter credit-risk enforcement or externally deploy.
- Roadmap: .planning/workstreams/workspace-notion-ai-rework/ROADMAP.md. Canvas/performance phases remain separate.

## Evidence
- timestamp: 2026-10-04
  finding: intake routes have no authenticateToken; uploads go to public uploads; provider errors return mock data with fabricated confidence and citations.
- timestamp: 2026-10-04
  finding: frontend accepts PDF while real intake rejects it; spreadsheet parsing can finish after replacement/removal.

## Resolution
root_cause: confirmed missing boundary validation, unmanaged intake fallback, unscoped caches and unsynchronized writes.
fix: authenticated bounded memory-only company AI intake without mock results; serialized retryable page/header saves; session cache cleanup; public secret-free AI GET; parent-page checks; strict locale-aware numeric parsing; generated block validation; correct complete TSV copy; separate mini-program draft/publish; stale AI response suppression; safe rich-text DOM initialization and immediate heading edits; compile/lint regressions corrected.
verification: full frontend suite 50/50 passed after final cache hardening; all three frontend typechecks passed; API build passed; workspace lint passed with existing warnings; targeted API AI/intake/parent tests 9/9 passed; final workspace production build passed.
files_changed: source edits limited to baseline concerns; existing unrelated edits preserved; no database migration, deployment, destructive operation or commit.

## Remaining limitations
- Entire Notion canvas, performance payload/lazy loading, full AI patch/undo workflow and cross-device polish remain roadmap Phases 2–5; this session is not the entire milestone completion.
- Server-side revisions/cross-tab conflict detection not implemented. Browser hard-exit persistence cannot be guaranteed; guard and SPA flush are best effort.
- Legacy direct code execution and main-thread heavy transforms still need sandbox/worker migration.
- No live AI provider, production database integration or visual browser verification in this session.
- Historical public uploads are untouched; new intake attachments never enter public uploads.
- Existing hierarchy cycles beyond self-parent and other audit findings remain separate tasks.
- Child debug records: intake-baseline.md and persistence-baseline.md.
