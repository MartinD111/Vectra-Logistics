---
id: 261006-ndy
status: complete
date: 2026-10-06
---

# Audit Vectra usability and fix the first confirmed blocker

## Goal

Click through the available Vectra apps, record what works and what blocks normal use, then repair issues sequentially. Only the first verified defect is in this execution; later items remain queued until it is fixed and verified.

## Browser audit

- Workspaces shell and navigation load. Dashboard loads but its fleet cards clearly identify themselves as demo data.
- CRM dashboard loads and provides search, over-limit filtering, Excel import, and add-client entry points. The add-client dialog presents fields as placeholders without visible labels; the empty state is otherwise clear.
- Programs list and editor load. Both saved programs currently have no blocks, so their run pages only report that there is nothing to run.
- Workflow Automations and its builder load. The list is empty; the builder exposes a manual trigger and notification action. No workflow was saved or published.
- My Fleet loads with zero vehicles and explicitly reports no telematics provider. Documents/archive, Team KPIs, and the five logistics collections load with empty data.
- Marketplace Intelligence and Routes open clearly marked roadmap pages; these are planned, not falsely presented as working tools.
- Toyota project and Train Loading page load. Page blocks render, `/` opens the compact inline picker, and searching “kanban” returns “Kanban board”. No block was inserted.
- CMR Manager production, templates, settings, and history screens load. Production has a usable live preview but mixes Slovenian and English labels and shows “Ni uporabnika” despite an authenticated profile; history is empty.
- Marketplace freight board and its All Available Loads, My Active Bids, and Completed tabs load, but there are no loads.

## Prioritized queue

1. **Fix collection first-record creation.** On the Shipments empty state, “Add first record” produced a visible creation error and the collection remained at zero records. The route currently sends `body: {}`, while the API schema requires a page-body envelope (`version` and `blocks`). Correct the request and add a regression test. Do not create live workspace data during verification.
2. **Make collection and CRM data entry usable.** Add visible/accessibility labels and validate the forms in an isolated test flow; confirm new-record pages offer an actual editing path rather than an opaque failure.
3. **Improve the CMR workflow consistency.** Unify language and user-state labeling, then review the form/preview scrolling and cargo-type selector behavior.
4. **Make empty/demo states actionable and consistent.** Review empty Programs, Fleet, Marketplace, and workspace dashboard states; preserve explicit “planned” notices and distinguish demo data from operational data.
5. **Run a final route-by-route smoke and browser-console check** after the focused repairs; separate genuine current errors from stale development logs.

## First fix scope

- Keep the existing collection overview route and list/table behavior.
- Send the backend-valid empty page body `{ version: 1, blocks: [] }` (or omit it if the API default is preferred).
- Add a regression test that verifies the create call payload and successful navigation without writing to the user's live workspace.
- Run focused Workspaces tests and TypeScript checks. Then verify the repaired flow only against an isolated test backend if available.

## Acceptance checks

- Opening an empty collection remains read-only.
- Creating a blank record sends an API-valid payload and, on success, opens its record detail page.
- A failed create remains visible and does not silently change the collection.
- Kanban remains searchable and available from `/`.
- No unrelated staged or dirty workspace changes are overwritten.

## Completion note

The first queued defect is fixed and verified. Remaining audit items are intentionally left for separate, one-at-a-time quick tasks.
