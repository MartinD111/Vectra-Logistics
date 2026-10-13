---
id: 261006-ndy
status: complete
date: 2026-10-06
---

# Workspace usability audit — first blocker fixed

## Result

- Walked the Workspaces dashboard, CRM, Programs/editor/run pages, Automations/builder, Fleet, planned Marketplace and Routes pages, Documents, Team/KPIs, Settings, all five seeded logistics collections, Toyota project/pages, the Marketplace board tabs, and CMR Production/Templates/Settings/History.
- Confirmed `/` opens the compact project-page block picker and “Kanban board” is available in its searchable results. No block was inserted.
- Fixed the Shipments empty-state create request: it now sends `{ props: {}, body: { version: 1, blocks: [] } }`, matching the API DTO. Added a regression test for the payload. No live record was created.
- Remaining priorities are recorded in the plan: CRM entry labels, CMR language/state consistency, empty/demo states, and a final route/console smoke pass.

## Verification

- `npm run test:web -- collectionOverviewPage.test.ts` — 3 passed.
- `npm run test:web` — 157 passed.
- `npm run typecheck:web` — all three frontend apps passed.
- Full API `npm test` from the preceding verification — 740 passed, 1 skipped, 1 failed. The sole failure is a 1 ms timestamp expectation mismatch in `actions.repository.test.ts`; unrelated to this frontend fix.

## Files changed for this fix

- `apps/workspaces/src/app/collections/[collectionId]/page.tsx`
- `apps/workspaces/src/lib/records/emptyRecord.ts`
- `apps/workspaces/src/lib/records/collectionOverviewPage.test.ts`
