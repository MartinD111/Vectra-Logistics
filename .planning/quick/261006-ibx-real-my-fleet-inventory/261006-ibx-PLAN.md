---
id: 261006-ibx
status: complete
date: 2026-10-06
---

# Replace My Fleet sample content with real vehicle inventory

## Goal

Make the My Fleet workspace view reflect the tenant's saved fleet records instead of hard-coded sample vehicles, locations, utilization, trailers, and telematics claims.

## Evidence

- The live view displays fixed totals (42 assets, 35 in transit, 78% load factor, 3 maintenance alerts), five sample vehicles with specific cities, and four sample trailers.
- These values come from module-level constants and are not connected to tenant data.
- “Save Vehicle” has no submit handler, and provider tiles/Connect Provider have no actions despite copy promising live synchronization.
- The shared `fleetApi` now exposes tenant-authenticated `listVehicles` and `createVehicle` methods backed by the existing Fleet API.

## Scope

- Replace sample fleet/trailer tables and unsupported live stats with a compact inventory derived from saved vehicle records.
- Connect the existing add-vehicle workflow to `fleetApi.createVehicle`, validate required fields, and convert numeric form values to the API's expected number types.
- Add explicit loading, retryable error, successful empty, and mutation feedback states.
- Replace the pretend telematics provider picker with a clear not-connected/unavailable notice; do not create integration behavior.
- Do not change backend routes/schema, use real account data for test writes, or add/delete any live vehicle records.

## Tasks

1. Replace hard-coded inventory, trailer records, and unsupported stats with tenant-scoped Fleet API data and only fields stored by the current vehicle model.
2. Wire Add Vehicle to the existing API and provide clear validation/saving/success/error behavior.
3. Remove no-op provider connection controls and show a truthful telematics-unavailable state.
4. Add a focused helper test for form-to-API payload normalization and run it with Fleet API tests, Workspaces typecheck, and a read-only browser check.

## Verification

- `npm run test:web -- fleetVehicleForm.test.ts` — 3 passed for required fields, numeric conversion, defaults, and invalid capacities.
- `npm run test:web -- fleet.api.test.ts` — 4 passed for tenant API route contracts and error propagation.
- Workspaces TypeScript check passed.
- Live browser check showed the authenticated workspace's actual empty inventory, derived zero totals, truthful telematics-unavailable notice, and a working unsaved Add Vehicle form. The form was closed without saving.
- Scoped `git diff --check` passed; no fleet records were changed.

## Done Checks

- No invented truck, trailer, location, utilization, transit, or maintenance data appears as tenant fact.
- Saved vehicles are read from the authenticated Fleet API; a valid add action posts through that API.
- Unsupported telematics connection behavior is plainly labeled and non-actionable.
- No real fleet records are changed during verification.
