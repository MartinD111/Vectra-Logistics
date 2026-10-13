---
id: 261006-kgq
status: complete
date: 2026-10-06
---

# Repair the Logistics Archive 500

## Result

- Added migration `088_shipment_archive_and_settlements.sql` for the archive and settlement tables and their unique shipment indexes.
- Added a repository regression test for successful empty archive results, tenant scoping, and the settlement join.
- Applied migration 088 to the running local database without applying the unrelated pending 087 migration. Reapplying 088 succeeded; both new tables contain zero rows.
- The browser now shows `0 records` and “No archived shipments” instead of “Failed to load archive — Internal server error.”

## Verification

- Marketplace repository and history route tests: 3 passed.
- API TypeScript check: passed.
- Migration reapplied successfully; `archive_logs` and `settlements` row counts remain zero.
- Scoped `git diff --check`: passed.
- No shipment/settlement rows were created and no unrelated migration was applied.

## Remaining Gap

`archiveShipment()` still has no caller in the shipment completion lifecycle. This task repairs the failing archive read path and its schema, but completed shipments will not automatically appear until that separate lifecycle integration is implemented.
