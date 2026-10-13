---
id: 261006-h1j
status: complete
date: 2026-10-06
---

# Add the missing collection overview route for workspace collection links

## Result

- Added the missing `/collections/[collectionId]` page used by collection links in the workspace tree.
- The page reuses the records hooks and existing list/table views, with loading, retryable error, record count, and first-record empty states.
- Record creation is user-initiated and opens the new record detail route; opening the collection does not write data.

## Verification

- `npm run test:web -- collectionOverviewPage.test.ts` — 2 tests passed.
- `npx tsc --noEmit --incremental false -p apps/workspaces/tsconfig.json` — passed.
- Browser verification remains unavailable until a workspace session is authenticated. No login or live data changes were attempted.
