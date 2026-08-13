# Phase 44 Implementation Plan: Carrier & Driver Dispatching

This plan outlines the implementation of Phase 44 (Carrier & Driver Dispatching), which satisfies requirements CORE-03 (assign carriers/drivers) and CORE-04 (define and reorder a sequence of stops).

## User Review Required

> [!IMPORTANT]
> Please review the schema changes below. We are proceeding with the minimalist approach agreed upon in the discussion phase: creating a new `Stops` collection and adding text fields for `carrier_name` and `driver_name` to `Loads`. 

## Proposed Changes

We will introduce a new migration script to update the global templates for `Loads` and introduce the new `Stops` collection.

---

### Database Migrations

#### [NEW] database/migrations/037_carrier_driver_dispatching.sql
This migration will be strictly idempotent and follow the same pattern as Phase 43.
1. **Update Loads Collection:** Append `carrier_name` (text), `driver_name` (text), and `stops` (relation) to the `schema` JSON array for all existing `Loads` rows in `data_collections`.
2. **Seed Stops Collection:** Insert a new row for `Stops` in `data_collections` for all existing companies. The schema will be:
   ```json
   [
     {"id": "location_name", "name": "Location Name", "type": "text"},
     {"id": "stop_type", "name": "Stop Type", "type": "select"},
     {"id": "sequence_index", "name": "Sequence", "type": "number"},
     {"id": "load", "name": "Load", "type": "relation"}
   ]
   ```
3. **Update Trigger:** Replace the `seed_logistics_collections` function to ensure newly provisioned companies get the updated `Loads` schema and the new `Stops` collection automatically.

---

### API Tests

#### [MODIFY] apps/api/src/domains/records/logistics_collections.test.ts
Update the existing test suite to verify the changes:
1. Assert that the `Loads` collection schema includes `carrier_name`, `driver_name`, and `stops` properties.
2. Assert that the `Stops` collection is successfully seeded with the correct schema properties (especially `sequence_index`).
3. Ensure the test environment correctly runs the new migration during its setup.

## Verification Plan

### Automated Tests
- Run the API test suite using `npm run test` in `apps/api` to ensure the migration executes properly and the assertions pass.

### Manual Verification
1. Run `npm run dev:docker` to bring up the environment.
2. In the Workspaces app, navigate to a project and add a Collection View block.
3. Verify that the "Stops" collection is available.
4. Verify that the "Loads" collection now shows the Carrier and Driver text fields.
5. Create a load, assign a carrier/driver, add a few stops with different `sequence_index` values, and verify sorting works in the standard table view.
