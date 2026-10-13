---
status: resolved
trigger: "Audit project-page header metadata editing for direct manipulation, accessibility, responsive controls, and shared save-queue safety."
created: 2026-10-05
updated: 2026-10-05
---

# Page Header Direct Editing

## Symptoms

- Header controls are currently hover-only on desktop and undersized for touch.
- Cover/icon/full-width selection uses a fixed viewport backdrop and fixed-width popover.
- Header metadata uses the shared page save queue but needs a focused race and failure-state audit.

## Current Focus

hypothesis: "Replacing the fixed popover/backdrop with in-flow direct controls and native labeled inputs can improve access without changing header persistence or canvas history semantics."
test: "Inspect PageHeader and route save merging, then add focused component regressions for named touch controls and metadata preservation."
expecting: "Header remains a direct document header; canvas Undo remains explicitly separate; metadata patches continue merging through the existing queue."
next_action: "Bounded direct-header interaction repair complete; authenticated retry/reopen and browser review remain separate verification work."

## Evidence

- `PageHeader` used a fixed full-viewport backdrop plus absolute 320px popovers, and its normal actions were hover-only or below the 44px target.
- The route already merges `header_settings` patches and serializes canvas/header writes through one `SaveQueue`; this session intentionally leaves that behavior unchanged.

## Resolution

root_cause:
  "Fixed viewport backdrops, fixed-width popovers, hover-only actions, and undersized controls made ordinary header editing indirect and inaccessible on touch/keyboard."
fix:
  "Replaced header popovers with in-flow panels, added visible named 44px controls and focus restoration on close, and retained the existing shared header/canvas save queue and separate canvas Undo semantics."
verification:
  "node scripts/test-web.mjs PageHeader.test (1/1 pass); npm run test:web (113/113 pass); npm test -- projects (28/28 pass, expected isolated activity/metrics connection-refused logs); npm run typecheck:web (pass); scoped PageHeader lint (pass); npm run build:workspaces (pass)."
files_changed:
  "apps/workspaces/src/components/projectPage/PageHeader.tsx; PageHeader.test.ts."
limitations:
  "No authenticated save/reopen, browser device, real screen-reader, or server failure/retry test was available. Header edits intentionally remain outside canvas Undo."
