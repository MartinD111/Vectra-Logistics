---
id: 261019-anf
status: completed
date: 2026-10-19
---

# Restyle Marketplace Freight Board to the Vx interface

## Completed

- Replaced the Freight Board's one-off dark styling with the shared Vx canvas, surfaces, typography, controls, badge, and tabs.
- Added explicit accessible names for search and filters, retained keyboard-operable shared tabs, and made shipment rows keyboard-selectable.
- Contained the shipment table and loading skeleton in horizontal scrollers, and reduced the empty-state height.
- Added a retry action with fixed user-facing error copy and removed the unsupported pulsing “online” indicator.
- Preserved shipment queries, filters, tab-specific empty-state decisions, sign-in redirects, and booking/detail handlers.

## Validation

- `git diff --check` passed.
- The authenticated Marketplace `/board` rendered the new Vx interface in the available browser viewport. The profile link showed `MA`, the board showed zero loads, and the contextual empty state appeared. No booking action was attempted.
- `npm run typecheck:web` passed the Workspaces and Marketplace projects, then failed on existing CMR errors in `apps/cmr/src/lib/cmrTenantArchive.test.ts` (TS2775 and TS2322).
- The development container initially served a stale build and lacked the already-declared `geist@1.7.2` dependency in its anonymous `node_modules` volume. Rebuilt the local Marketplace dev service from the lockfile; the route then compiled and returned HTTP 200. No repository dependency files changed.

## Safety follow-up

Phase 94.1 Test 2 remains pending: the user confirmed the test tenant and shipment are isolated, but the authenticated board still presents no shipment to inspect. No shipment was clicked or booked, and the UAT records were left unchanged.
