---
status: resolved
trigger: "During the requested whole-program usability audit, the live Marketplace Freight Board showed 'Failed to load shipments — Internal server error'."
created: 2026-10-06
updated: 2026-10-06
---

# Marketplace board fails to load shipments

## Symptoms

- Expected: The public Freight Board loads available shipments or a valid empty state.
- Actual: The board shows `Failed to load shipments` and `Internal server error`.
- Reproduction: Open `http://localhost:3000/board`; the browser is signed out and the GET route is public.
- Timeline: Reproduced during the 2026-10-06 usability audit; Docker API logs contain repeated failures.

## Current Focus

- hypothesis: `MarketplaceRepository.findActiveShipments` compares the PostgreSQL `shipment_status` enum to unsupported labels `open` and `assigned`, causing PostgreSQL error `22P02` and the API's generic 500 response.
- test: Compare the query literals with the live enum, run repository/API regression tests, restart only the API container, and reload the live Freight Board.
- expecting: The active-shipment query contains only supported enum labels; the API succeeds and the board shows shipments or its valid empty state.
- next_action: Complete; after the API restart, the live board shows its empty state instead of the server error.
- reasoning_checkpoint: The API log points directly to `findActiveShipments`; `database/init.sql` declares `pending`, `matched`, `booked`, `in_transit`, `delivered`, and `cancelled`.

## Evidence

- timestamp: 2026-10-06T10:34:51Z
  observation: Live Freight Board rendered `Failed to load shipments — Internal server error` after loading.
- timestamp: 2026-10-06T10:34:51Z
  observation: Docker API log reports `invalid input value for enum shipment_status: "open"` at `marketplace.repository.ts:12`.
- timestamp: 2026-10-06T10:34:51Z
  observation: `database/init.sql` defines valid shipment enum labels as `pending`, `matched`, `booked`, `in_transit`, `delivered`, `cancelled`.
- timestamp: 2026-10-06T10:42:20Z
  observation: The running database reports the same six enum labels; the API container was restarted to load the changed source.
- timestamp: 2026-10-06T10:42:20Z
  observation: Live `/board` now displays `0 loads visible` and `No loads found` instead of the 500 error.
- timestamp: 2026-10-06
  observation: Replaced the unsupported query labels with the canonical active set `pending`, `matched`, `booked`, `in_transit`; the focused repository regression test passed (1/1).

## Eliminated

- hypothesis: Marketplace frontend cannot reach the API.
  reason: The request reaches PostgreSQL through the API and returns a server-side enum error.

## Resolution

- root_cause: `findActiveShipments` filtered the PostgreSQL enum using unsupported values `open` and `assigned`.
- fix: Keep the active filter to `pending`, `matched`, `booked`, and `in_transit`; no shipment data, enum definitions, or mutation paths changed.
- verification: Focused Marketplace tests passed (2/2); API TypeScript check passed; live `/board` returned its empty state after the API container restart.
- files_changed: `apps/api/src/domains/marketplace/marketplace.repository.ts`, `apps/api/src/domains/marketplace/marketplace.repository.test.ts`.
