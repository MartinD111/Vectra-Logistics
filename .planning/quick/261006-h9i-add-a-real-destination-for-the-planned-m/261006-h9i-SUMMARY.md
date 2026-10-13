---
id: 261006-h9i
status: complete
date: 2026-10-06
---

# Add a real destination for the planned My Fleet sidebar link

## Result

- Added the missing `/fleet` route.
- It reuses the planned-feature placeholder, so navigation no longer ends in a 404 or presents mock vehicle actions as functional features.
- The existing `/fleet/management` route was left unchanged.

## Verification

- `npm run test:web -- fleetLanding.test.ts` — passed.
- `npx tsc --noEmit --incremental false -p apps/workspaces/tsconfig.json` — passed.
- Live browser smoke test remains unavailable until a workspace session is authenticated. No login or live data changes were attempted.
