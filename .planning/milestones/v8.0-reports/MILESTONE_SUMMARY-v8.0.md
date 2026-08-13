# Milestone v8.0 — Project Summary

**Generated:** 2026-08-12
**Purpose:** Team onboarding and project review

---

## 1. Project Overview

Vectra is a workspace platform for logistics companies. It combines a Notion-like workspace, a configurable records/views database, mini programs, durable automations, integrations, and logistics business modules in one codebase for cloud and on-prem deployments.

Currently in-progress is **Milestone v8.0 Logistics Vertical Slice**, which builds the first production logistics vertical slice (shipments, loads, stops, routes, driver/carrier dispatch) on top of the unified workspace hierarchy, records/views database, durable action spine, and connector lifecycle.

Phase 43 (Logistics Core Models) and Phase 44 (Carrier & Driver Dispatching) are complete. Phases 45-48 are pending.

## 2. Architecture & Technical Decisions

- **Decision:** Database Migration (Global Seed)
  - **Why:** The initial collection schemas for Shipment and Load must be seeded via a numbered `.sql` migration file. This ensures they are globally available and strictly enforced across all environments rather than relying on application-level upserts or manual UI creation.
  - **Phase:** 43
- **Decision:** Explicit Relation Property
  - **Why:** Shipments will link to Loads via an explicit relation property rather than hijacking the native `parent_record_id` hierarchy. This provides more flexibility for logistics workflows.
  - **Phase:** 43
- **Decision:** Standard Collection UI
  - **Why:** Dispatchers will create and manage shipments using the generic `collection-view` components. No dedicated custom React form will be built to strictly reuse v4 capabilities.
  - **Phase:** 43
- **Decision:** Properties Only (No Rich Canvas)
  - **Why:** The rich text editor (page canvas) will be hidden/disabled for these records. All shipment and load data must reside entirely within strict schema properties to ensure structured data integrity.
  - **Phase:** 43
- **Decision:** New Collection for Stops
  - **Why:** Create a dedicated Stops collection globally and use a relation property to link them, standardizing entity representation consistency with shipments/loads.
  - **Phase:** 44
- **Decision:** Simple Text Fields for Carrier/Driver
  - **Why:** Add `carrier_name` and `driver_name` as text properties on the Load schema, simplifying implementation without the overhead of dedicated collections initially.
  - **Phase:** 44
- **Decision:** Standard Sorting for Reordering
  - **Why:** Use a standard `sequence_index` number property on the Stop record and edit via standard table view, avoiding the need for custom drag-and-drop components.
  - **Phase:** 44

## 3. Phases Delivered

| Phase | Name | Status | One-Liner |
|-------|------|--------|-----------|
| 43 | Logistics Core Models | Complete | Auto-seeded default Shipments and Loads collections via migration, with explicit schemas and tests. |
| 44 | Carrier & Driver Dispatching | Complete | Added Carrier/Driver fields and Stops collection with sequence ordering |

## 4. Requirements Coverage

- ✅ CORE-01: User can create and manage lifecycle of shipments as collection records
- ✅ CORE-02: User can build loads by grouping multiple shipments together
- ✅ CORE-03: User can assign carriers and drivers to a load
- ✅ CORE-04: User can define and reorder a sequence of stops for a load
- ❌ CORE-05: System blocks load assignment to clients who exceed their credit limit, with visual indicator and 403 response
- ✅ CORE-06: User can manage shipments, loads, and stops using unified collection views (board/table)
- ❌ EXEC-01: User can view driver status updates (dispatched, arrived, loaded, in transit, delivered)
- ❌ EXEC-02: Dispatchers can manually override stop statuses
- ❌ EXEC-03: System automatically updates stop arrival/departure status based on Samsara/Geotab connector events
- ❌ EXEC-04: User can view real-time map displaying active loads and stops
- ❌ NOTIF-01: System sends basic email notifications upon load assignment
- ❌ NOTIF-02: Load dispatch actions emit events to trigger mini-program workflows (e.g. Gmail)

## 5. Key Decisions Log

**ID:** Phase 43 - Schema Definition
**Phase:** 43
**Description:** Database Migration (Global Seed)
**Rationale:** Ensure globally available and strictly enforced models across environments instead of relying on app-level upserts.

**ID:** Phase 43 - Relationship Model
**Phase:** 43
**Description:** Explicit Relation Property
**Rationale:** Provide more flexibility for logistics workflows than native `parent_record_id` hierarchy.

**ID:** Phase 43 - UI Entry Point
**Phase:** 43
**Description:** Standard Collection UI
**Rationale:** Strict reuse of v4 capabilities without dedicated React forms.

**ID:** Phase 43 - Block Usage
**Phase:** 43
**Description:** Properties Only (No Rich Canvas)
**Rationale:** Hide rich text editor to enforce structured data integrity.

**ID:** Phase 44 - Schema Design for Stops
**Phase:** 44
**Description:** New Collection globally and relation property linking
**Rationale:** Consistency with Shipments/Loads and standard entity representation.

**ID:** Phase 44 - Carrier/Driver Definitions
**Phase:** 44
**Description:** Simple text fields `carrier_name` and `driver_name`
**Rationale:** Simplify implementation and avoid overhead of managing new dedicated collections.

**ID:** Phase 44 - Reordering UI
**Phase:** 44
**Description:** Standard sorting via `sequence_index` property
**Rationale:** Reuse standard v4 `CollectionTable` view without custom drag-and-drop React components.

## 6. Tech Debt & Deferred Items

*(No tech debt or deferred items have been logged in Phases 43 and 44)*

## 7. Getting Started

- **Run the project:** `npm run dev`
- **Key directories:** `apps/api/src/domains/records`, `database/migrations/`
- **Tests:** `npm test` or `npx jest`
- **Where to look first:** `036_logistics_collections.sql`, `037_carrier_driver_dispatching.sql`, `logistics_collections.test.ts`

---

## Stats

- **Timeline:** 2026-08-12 → 2026-08-12 (In Progress)
- **Phases:** 2 complete / 6 total
- **Commits:** (Git statistics unavailable — no tag or date range could be determined)
- **Files changed:** (Git statistics unavailable)
- **Contributors:** Vectra Team
