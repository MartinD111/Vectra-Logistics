---
id: 261006-kzb
status: complete
date: 2026-10-06
---

# Disable Save until My Fleet vehicle details are valid

## Goal

Make the Add Vehicle form communicate when it is ready to submit instead of presenting an enabled Save button for an invalid or incomplete form.

## Evidence

- The browser shows an enabled “Save vehicle” button while registration and vehicle type are blank.
- Those two fields are required, and the existing form converter rejects blank identity fields, negative capacities, and fractional pallet counts.
- The current button is disabled only while a save request is already running.

## Scope

1. Add a pure validity helper that reuses the existing vehicle form converter so button state follows the same rules as submission.
2. Disable Save while required identity fields are missing or any capacity is invalid; preserve optional blank capacities defaulting to zero.
3. Add focused tests for empty, whitespace, invalid-capacity, and valid form states.
4. Keep native required/min/step validation and save error feedback intact.

## Verification

- Run the focused fleet vehicle form tests and Workspaces TypeScript check.
- In the browser, confirm Save starts disabled, becomes enabled for valid required fields, and turns disabled again if a required field is cleared. Do not submit or create a vehicle.
- Run scoped `git diff --check`.
- Do not stage, commit, reset, or disturb unrelated working-tree changes.

## Done Checks

- Save affordance accurately reflects form validity.
- Invalid fields cannot trigger an API request from the disabled button.
- Valid form data remains normalized by the existing converter.
- No vehicle record is created during verification.
