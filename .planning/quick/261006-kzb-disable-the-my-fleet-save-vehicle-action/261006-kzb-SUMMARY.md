---
id: 261006-kzb
status: complete
date: 2026-10-06
---

# Disable Save until My Fleet vehicle details are valid

## Result

- Added `isFleetVehicleFormValid`, reusing the existing converter so required identity fields and capacity rules have one source of truth.
- “Save vehicle” is disabled for blank/whitespace identity fields and invalid capacities; valid identity details with blank optional capacities can be saved as before.
- Existing native field constraints and inline submission errors remain intact.

## Verification

- Fleet vehicle form tests: 4 passed.
- Workspaces TypeScript check: passed.
- Browser confirmed Save disabled when empty, enabled with valid unsaved required values, and disabled again when the plate was cleared. The form was canceled; no vehicle was submitted or created.
- Scoped `git diff --check`: passed.
