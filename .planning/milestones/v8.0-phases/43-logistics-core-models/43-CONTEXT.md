# Phase 43 Context: Logistics Core Models

## Boundary
**Domain:** Shipment and load creation using collection_records and collection-views
**Goal:** Establish the foundational data models and basic UI access for the Logistics vertical slice.

## Decisions

### 1. Schema Definition
**Decision:** Database Migration (Global Seed)
**Details:** The initial collection schemas for `Shipment` and `Load` must be seeded via a numbered `.sql` migration file. This ensures they are globally available and strictly enforced across all environments rather than relying on application-level upserts or manual UI creation.

### 2. Relationship Model
**Decision:** Explicit Relation Property
**Details:** Shipments will link to Loads via an explicit relation property (e.g., an array of shipment IDs stored in a `shipments` property on the Load record), rather than hijacking the native `parent_record_id` hierarchy. This provides more flexibility for logistics workflows.

### 3. UI Entry Point
**Decision:** Standard Collection UI
**Details:** Dispatchers will create and manage shipments using the generic `collection-view` components (e.g., standard "Add row" / "New record" buttons). No dedicated custom React form will be built for phase 43 — strict reuse of v4 capabilities is required.

### 4. Block Usage
**Decision:** Properties Only (No Rich Canvas)
**Details:** The rich text editor (page canvas) will be hidden or disabled for these records. All shipment and load data must reside entirely within strict schema properties to ensure structured data integrity.

## Canonical Refs
- `.planning/PROJECT.md`
- `.planning/ROADMAP.md` (Phase 43)

## Deferred
*(No ideas deferred during discussion)*
