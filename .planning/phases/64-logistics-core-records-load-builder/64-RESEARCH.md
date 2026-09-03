# Phase 64: Logistics Core Records & Load Builder - Research

## Context and Goal
The goal of Phase 64 is to establish Shipments, Loads, and Stops as first-class entities in `collection_records`, supporting complete lifecycle states and providing a functional Load Builder interface for stop sequencing, reordering, and manual status overrides. It addresses requirements `DISPATCH-01` and `DISPATCH-02`.

## Existing Database & Migration Analysis
- Migration `036_logistics_collections.sql` seeded basic `Shipments` and `Loads` data_collections.
- Migration `037_carrier_driver_dispatching.sql` and `038_phase_50_carrier_driver_relations.sql` added `Carriers`, `Drivers`, and `Stops` collections and defined relations on `Loads`.
- **Gap Identified:**
  1. The `status` property on `Loads` and `Shipments` lacks explicit options metadata for the full lifecycle: `draft`, `assigned`, `dispatched`, `in_transit`, `delivered`, `completed`, `cancelled`.
  2. The `Stops` collection needs explicit properties for `status` (`pending`, `arrived`, `departed`, `completed`), `manual_override` (boolean), `eta` (text/date), and `address` (text).
  3. A new migration `062_logistics_core_lifecycle.sql` should update the existing collections and the `seed_logistics_collections()` trigger function so that both existing and new companies have complete schema definitions.

## Backend Architecture
- The records domain (`apps/api/src/domains/records/`) handles CRUD for `collection_records`.
- For domain-specific operations such as stop reordering, status transition validation, and manual override tracking, a dedicated fleet/dispatch controller and service (`apps/api/src/domains/fleet/dispatch.service.ts` and `apps/api/src/domains/fleet/dispatch.controller.ts`) provides clean, typed endpoints:
  - `POST /api/v1/fleet/loads/:loadId/stops/reorder` (accepts `{ stopIds: string[] }` and updates `sequence_index` on each record).
  - `PATCH /api/v1/fleet/stops/:stopId/status` (updates status and sets `manual_override: true`).
  - `PATCH /api/v1/fleet/loads/:loadId/status` (validates state transition and updates load record status).
- This keeps the generic records repository clean while encapsulating business rules in the fleet domain.

## Frontend UI Architecture
- Route: `apps/workspaces/src/app/(routes)/dispatch/page.tsx` currently displays `ComingSoonPlaceholder`.
- We will replace it with an operational Dispatch Workspace:
  - Header with summary KPI badges: Active Loads, In Transit, Pending Pickup, Completed.
  - Tab switcher: "Loads" vs "Shipments".
  - Loads table displaying Load Number, Carrier, Driver, Stops count, Status badge with lifecycle colors, and an "Open Builder" action button.
  - Shipments table displaying Reference, Origin, Destination, Weight, Status, and linked Load.
  - `LoadBuilderDrawer` component:
    - Load details (load number, carrier selection, driver selection).
    - Linked shipments selector.
    - Stop Sequence Manager: ordered list of stops with Move Up / Move Down buttons, stop type tag (Pickup/Delivery), address, status dropdown, and manual override indicator.
    - Add Stop inline modal/form.
- Uses existing React Query hooks (`useRecords`, `useCollection`, `useCreateRecord`, `useUpdateRecord`) and the new dispatch API methods.

## Validation Architecture
- Migration idempotency check via test runner.
- Backend dispatch service unit tests in `apps/api/src/domains/fleet/dispatch.service.test.ts`.
- TypeScript compile check with `npx tsc --noEmit`.
