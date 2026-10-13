---
id: 261006-kgq
status: complete
date: 2026-10-06
---

# Repair the Logistics Archive 500

## Goal

Make the authenticated Logistics Archive request return a valid history list instead of an internal-server-error, without fabricating or changing shipment history.

## Evidence

- The browser shows “Failed to load archive — Internal server error” at `/archive`.
- `marketplaceRepository.getShipmentHistory()` selects from `archive_logs` and left-joins `settlements`.
- Neither table is created by `database/init.sql` or any existing numbered migration; schema sketches exist only in source comments.
- `archiveShipment()` has no callers, so this repair will make the read path/schema valid but will not claim completed loads are being automatically added to history.

## Scope

1. Add the next numbered idempotent migration creating the documented `archive_logs` and `settlements` tables and their shipment-uniqueness indexes.
2. Add focused regression coverage for the migration contract and archive repository read behavior.
3. Apply the migration to the local development database if the running Docker database is available, then verify the page renders a successful empty state rather than an error.
4. Keep the separate missing archive-write lifecycle out of this fix; record it as a remaining usability gap for a later sequential task.

## Verification

- Run focused marketplace repository tests and API TypeScript build/check.
- Verify the migration is idempotent and applies against the local schema without adding shipment or settlement records.
- Reload `/archive` and confirm the error is replaced by the normal empty-history state.
- Run scoped `git diff --check`.
- Do not stage, commit, reset, or otherwise disturb the user's unrelated changes or staged migration rename.

## Done Checks

- The archive query's referenced tables and columns exist in a numbered migration.
- Empty archive history is a successful response, not a 500.
- No shipment history is fabricated and no operational records are changed.
- The absence of a lifecycle caller for `archiveShipment()` remains explicitly documented.
