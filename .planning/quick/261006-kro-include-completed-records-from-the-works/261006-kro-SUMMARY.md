---
id: 261006-kro
status: complete
date: 2026-10-06
---

# Include completed workspace Loads in Logistics Archive

## Result

- The history endpoint now combines legacy archive rows with tenant-owned Loads collection records whose status is `delivered` or `completed`.
- Load routes are derived from their ordered, same-tenant Stops records. Available driver, load number, vehicle plate, rate, and completion timestamp are surfaced; unsupported settlement/cargo/CMR fields remain empty.
- The archive drawer identifies collection-backed items by load number, and archive search includes load number.
- Existing relational archive behavior is preserved. No records or statuses were written or changed.

## Verification

- Marketplace repository and authenticated history route tests: 3 passed.
- API and Workspaces TypeScript checks: passed.
- Browser `/archive` query completed successfully and showed the empty state with `0 records`; the current Loads collection has no rows, so a populated live preview was unavailable without inventing data.
- Scoped `git diff --check`: passed.
- The slash palette was also checked in the live page editor: search for “kanban” exposes “Kanban board”; the picker was closed without inserting a block.

## Remaining Limit

The live Load archive reads the current completed Load records. Removing those source records would remove them from this view; immutable retention/backfill is not added here.
