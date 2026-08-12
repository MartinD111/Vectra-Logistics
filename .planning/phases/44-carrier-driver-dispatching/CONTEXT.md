# Phase 44: Carrier & Driver Dispatching - Context

## Requirements
- CORE-03: User can assign carriers and drivers to a load
- CORE-04: User can define and reorder a sequence of stops for a load

## Technical Decisions
1. **Schema design for Stops:**
   - **Decision:** New Collection: Create a dedicated `Stops` collection globally (via migration) and use a `relation` property to link them.
   - **Reasoning:** Maintains consistency with how Shipments and Loads were implemented in Phase 43. Standardizes the way entities are represented using the core data engine.

2. **Carrier/Driver Definitions:**
   - **Decision:** Simple Text Fields: Just add `carrier_name` and `driver_name` as text properties on the Load schema for now.
   - **Reasoning:** Simplifies the implementation for Phase 44, avoiding the overhead of creating and managing dedicated Carrier and Driver collections right away. Can be upgraded later if needed.

3. **Reordering UI:**
   - **Decision:** Standard Sorting: Just use a standard `sequence_index` number property on the Stop record and let users edit it in the standard table view.
   - **Reasoning:** Allows reusing the existing v4 views (CollectionTable) without needing to build custom drag-and-drop React components, fitting constraints perfectly.
