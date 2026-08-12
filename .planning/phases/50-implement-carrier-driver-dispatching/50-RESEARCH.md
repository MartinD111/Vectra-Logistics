# Phase 50: Implement Carrier & Driver Dispatching - Research

## 1. Domain
The goal of this phase is to complete CORE-03 (assign carriers and drivers to a load) and CORE-04 (sequence of stops for a load), closing the gaps left from Phase 44. The solution requires explicit relations for Carriers and Drivers, unlike a previous attempt that used text fields, and needs drag-and-drop reordering for the Stops collection.

## 2. Technical Findings

### Schema Migrations (`database/migrations/`)
- Existing migration `036_logistics_collections.sql` initializes `Shipments` and `Loads` collections.
- Existing migration `037_carrier_driver_dispatching.sql` attempted Phase 44 gaps by adding `carrier_name` (text), `driver_name` (text), and `stops` (relation) to `Loads`, and seeded `Stops`.
- To comply with D-01 (Relation properties for Carrier and Driver), we must create a new migration `038_phase_50_carrier_driver_relations.sql` which:
  - Creates the `Carriers` and `Drivers` collections.
  - Updates the `Loads` collection schema to remove `carrier_name` and `driver_name` text properties, replacing them with `carrier` and `driver` relation properties.
  - Modifies the `seed_logistics_collections` trigger to seed `Carriers` and `Drivers` automatically for new companies.

### Stop Sequence Reordering (D-02, D-03)
- The `Stops` collection schema from `037` includes a `sequence_index` (number).
- The reordering UI relies on the existing v4 Workspace Records UI (`BoardView.tsx` / `TableView.tsx` or similar components in `apps/workspaces/src/components/...`).
- Drag-and-drop must update the `sequence_index` of the `Stops` related to a `Load`.
- The planner needs to identify where the drag-and-drop event handler is in the generic views and ensure it supports numeric sequence updates, potentially via `actions` or an API endpoint.

## 3. Validation Architecture
**To pass Nyquist, plans must include:**
- Unit or integration testing verifying `038` runs idempotently without data loss.
- Verification that creating a new company automatically provisions `Carriers`, `Drivers`, `Stops`, `Shipments`, and `Loads` with the correct relational schemas.
- UI verification that selecting a Carrier or Driver uses a relation picker (not a text input) in the generic collection records UI.
- UI verification that dragging/dropping stops updates the `sequence_index` accurately.

## RESEARCH COMPLETE
