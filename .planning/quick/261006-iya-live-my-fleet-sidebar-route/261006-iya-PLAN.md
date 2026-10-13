---
id: 261006-iya
status: complete
date: 2026-10-06
---

# Connect the My Fleet sidebar to saved vehicle inventory

## Goal

Make the primary My Fleet sidebar route open the real saved-vehicle inventory instead of returning 404 or appearing planned.

## Evidence

- The live `/fleet` URL currently returns a 404.
- The sidebar marks My Fleet as Planned.
- A working tenant-backed `MyFleetTab` now exists under the legacy `/workspaces` tab and uses the authenticated Fleet API.

## Scope

- Render the existing `MyFleetTab` at `/fleet`.
- Remove only the My Fleet item's `comingSoon` flag; preserve other existing sidebar edits and planned modules.
- Do not duplicate Fleet data logic or modify APIs, schema, or vehicle records.

## Tasks

1. Replace the Fleet landing placeholder with the existing saved-inventory view.
2. Mark My Fleet as a normal navigable sidebar item.
3. Run the Workspaces typecheck and scoped whitespace check; verify `/fleet` in the live browser without submitting any writes.

## Verification

- `/fleet` must load the real inventory and display the same loading/empty/error states as the Workspaces view.
- The sidebar must show My Fleet as available, with no Planned badge.
- Typecheck and run scoped `git diff --check`.
- Do not create or alter vehicle records.

## Done Checks

- The main My Fleet navigation no longer reaches a 404.
- The primary route and legacy Workspaces view reuse the same implementation and tenant-scoped API.
- Other sidebar entries and prior user changes remain intact.

## Completion

- The route lives at `apps/workspaces/src/app/fleet/page.tsx`; the previous route-group path did not map to `/fleet`.
- My Fleet now renders the existing `MyFleetTab` and the sidebar item is available without changing unrelated sidebar edits.
- Updated the landing-route test to cover the inventory page wiring.
- Verification: focused fleet landing test passed, Workspaces TypeScript check passed, scoped `git diff --check` passed, and live `/fleet` rendered the inventory UI. Browser was signed out, so authenticated vehicle data could not be confirmed in this session.
