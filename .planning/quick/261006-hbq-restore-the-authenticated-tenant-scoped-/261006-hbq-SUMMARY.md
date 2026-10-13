---
id: 261006-hbq
status: complete
date: 2026-10-06
---

# Restore the authenticated tenant-scoped shipment history endpoint

## Result

- Connected the existing archive query through the marketplace service and controller.
- Added authenticated `GET /shipments/history` with a required company context.
- Registered the static history route before `GET /shipments/:id`, preventing the path segment `history` from being treated as an ID.

## Verification

- API HTTP route test passed for 401 unauthenticated, 403 without company, and 200 with company-scoped history.
- `npx tsc --noEmit -p tsconfig.json` — passed.
- Repository query was mocked in the test; no real shipment history or database rows were changed.
