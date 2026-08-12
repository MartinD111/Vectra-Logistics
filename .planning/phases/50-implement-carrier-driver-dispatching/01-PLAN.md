---
wave: 1
depends_on: []
files_modified:
  - database/migrations/038_phase_50_carrier_driver_relations.sql
autonomous: false
---

# Phase 50 Plan - Implement Carrier & Driver Dispatching

## Task 1: Create Migration for Carrier and Driver Relations
**ID:** 50-01-01
**Wave:** 1
**Requirements:** CORE-03, CORE-04
<read_first>
- `database/migrations/036_logistics_collections.sql`
- `database/migrations/037_carrier_driver_dispatching.sql`
</read_first>
<action>
Create `database/migrations/038_phase_50_carrier_driver_relations.sql`. The migration must:
1. Create `Carriers` and `Drivers` collections for existing companies.
2. Update the `Loads` collection schema to remove the `carrier_name` and `driver_name` text properties, replacing them with `carrier` and `driver` properties (type: 'relation').
3. Drop the old `trigger_seed_logistics_collections` trigger on `companies`.
4. Create/Replace `seed_logistics_collections()` function to seed `Carriers`, `Drivers`, `Shipments`, `Loads` (with the new relation schema), and `Stops`.
5. Re-apply the `trigger_seed_logistics_collections` trigger to `companies`.
</action>
<acceptance_criteria>
- `database/migrations/038_phase_50_carrier_driver_relations.sql` contains `CREATE OR REPLACE FUNCTION seed_logistics_collections()`
- `database/migrations/038_phase_50_carrier_driver_relations.sql` contains `INSERT INTO data_collections` for `Carriers` and `Drivers`
- `database/migrations/038_phase_50_carrier_driver_relations.sql` contains `type": "relation"` for carrier and driver properties in Loads.
</acceptance_criteria>

## Task 2: Implement Drag-and-Drop Reordering for Stops
**ID:** 50-01-02
**Wave:** 2
**Requirements:** CORE-04
<read_first>
- `apps/workspaces/src/components/projectPage/collectionList/CollectionListView.tsx`
- `apps/workspaces/src/components/projectPage/BoardBlock.tsx`
</read_first>
<action>
Update the relevant collection view (e.g., `CollectionListView.tsx` or `CollectionTableView.tsx`) to handle drag-and-drop reordering for `Stops`. When a record is reordered in a list where the collection is "Stops", calculate the new `sequence_index` for the dropped record and any affected records, and call the existing `updateRecord` function to persist the changes.
</action>
<acceptance_criteria>
- Drag-and-drop handler contains logic specifically updating `sequence_index`
- Code uses `updateRecord` to persist `sequence_index` changes
</acceptance_criteria>

## Verification
- Run `node scripts/test-migration.js` to verify idempotency of 038 migration.
- Log into the app, create a Load, assign a Carrier and Driver using the new relation UI.
- Verify drag-and-dropping Stops correctly updates their sequence index in the backend.

## must_haves
- [ ] 038 migration successfully created and applied
- [ ] Carrier and Driver fields on Loads use `relation` type instead of `text`
- [ ] Reordering stops updates their `sequence_index`
