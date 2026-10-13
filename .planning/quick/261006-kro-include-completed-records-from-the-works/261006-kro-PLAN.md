---
id: 261006-kro
status: complete
date: 2026-10-06
---

# Include completed workspace Loads in Logistics Archive

## Goal

Make Logistics Archive reflect delivered/completed records from the Workspaces `Loads` collection, while retaining legacy Marketplace archive rows and showing only data that is actually stored.

## Evidence

- The Archive endpoint currently reads only `archive_logs`; `archiveShipment()` has no callers.
- Dispatch status transitions update `collection_records.props.status` to `delivered` or `completed` and set `completed_at`.
- The operational `Loads` model is a workspace collection, not the legacy relational `shipments` table referenced by `archive_logs`.
- Load records relate to ordered Stops and contain assignment/vehicle/rate fields; the current workspace Loads collection has zero records, so no real completed row is available for a live populated preview.

## Scope

1. Extend the company-scoped history read to combine existing archive rows with real completed/delivered records from the tenant's `Loads` collection.
2. Derive route labels and available assignment/rate/timestamp fields from the stored load and stop records; leave unsupported values (such as settlement or CMR details) empty rather than guessing.
3. Preserve existing legacy shipment history behavior and prevent cancelled or active loads from appearing.
4. Add focused regression coverage for tenant scoping, eligible statuses, and normalized fields.
5. Do not create sample loads, alter operational records, transition statuses, or change saved workspace data.

## Verification

- Run focused marketplace history tests and API/Workspaces type checks.
- Execute the updated history query against the running local database; the expected current result is an empty list because the Loads collection is empty.
- Use tests to verify populated-row mapping without inserting fixture records into the user's database.
- Run scoped `git diff --check`.
- Do not stage, commit, reset, or modify the user's unrelated changes or staged migration rename.

## Done Checks

- Existing archive rows remain available and tenant-scoped.
- Newly completed/delivered workspace Loads become visible with real route/assignment data.
- Active/cancelled records are excluded; empty data remains a successful empty result.
- No fake or test records are written to the user's database.
