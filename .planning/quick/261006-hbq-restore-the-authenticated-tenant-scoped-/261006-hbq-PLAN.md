---
id: 261006-hbq
status: complete
date: 2026-10-06
---

# Restore the authenticated tenant-scoped shipment history endpoint

## Goal

Make the Logistics Archive page's existing shipment-history request resolve safely.

## Scope

- Reuse the existing repository query and constrain it to the authenticated company.
- Require authentication and company membership for this history endpoint.
- Register the static `/shipments/history` route before `/shipments/:id`.
- Add a focused route contract test; do not alter shipment/archive data.

## Tasks

1. Connect the existing repository history query through service/controller/router layers.
2. Verify route order and authentication, run focused API tests and API type-check.

## Verification

- HTTP regression test passed for anonymous access, missing company membership, tenant scope, and static-route precedence.
- API TypeScript check passed.
- Tests used mocked history rows; no archive data or database state was changed.

## Acceptance checks

- The existing frontend URL resolves to shipment history for the caller's company only.
- Unauthenticated callers cannot read shipment history.
- `history` is not routed to the shipment-by-ID handler.
- No migration or database write is required.
