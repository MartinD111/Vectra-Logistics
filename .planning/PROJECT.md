# Vectra Platform

## What This Is

Vectra is a workspace platform for logistics companies. It combines a Notion-like workspace, a configurable records/views database, mini programs, durable automations, integrations, and logistics business modules in one codebase for cloud and on-prem deployments.

The product already has seven shipped foundations:

- v1.0 CRM Rework: CRM dashboard, client detail pages, Excel import, Outlook sent-mail sync, per-project client overrides, and credit-risk semaphore.
- v2.0 Workspace Engine: shared `WorkspaceBlockRegistry` powering Project Pages and Mini Programs, plus native and manifest extensibility seams.
- v3.0 On-Premise GA: deployment mode, migration runner, installer, local AI dispatch, production compose, release/upgrade docs, and deployment hardening.
- v4.0 Workspace Records & Views: generic content blocks, records/views API, record detail pages, collection board/table/list/calendar/gallery/timeline views, and legacy Kanban migration.
- v5.0 Platform Foundation & Durable Execution: baseline truth matrix, typed request/capability spine, durable event outbox, and persisted workflow MVP.
- v6.0 Unified Workspace Hierarchy: tenant-safe folder/project/program/collection tree schema with an ancestor-index, one aggregated tree-read API, lock-safe reorder/move endpoints, a real expand/collapse sidebar tree with breadcrumbs, and full organize flows (create/rename/drag-reorder/drag-reparent/archive with undo).
- v7.0 Mini Program v3 & Connector Lifecycle: action/capability foundation, durable action wiring, backend plugin registry, AI-authored draft plugins, marketplace review gate, connector registry foundation, Outlook/webhooks migration, and end-to-end Gmail connector.

## Core Value

Dispatchers must never be able to assign a load to a client who is over their credit limit or has a bad payment history. The risk semaphore is a hard, visible block, not a suggestion.

## Current Milestone: v8.0 Logistics Vertical Slice

**Goal:** Build the first production logistics vertical slice (shipments, loads, stops, routes, driver/carrier dispatch) on top of the unified workspace hierarchy, records/views database, durable action spine, and connector lifecycle.

**Target features:**

- Shipment & Load data models persisted as collections with real-time dispatcher views.
- Stop & Route execution engine integrated with telematics/GPS connectors (Samsara, Geotab).
- Automated credit-limit & payment-risk checks wired directly into load assignment actions.
- Carrier/Driver dispatch workflow actions with automated status notifications.

## Requirements

### Validated

- CRM module is shipped and uses real backend/client detail flows rather than the old embedded-only block.
- Credit-risk semaphore is wired to the KPI engine while the backend hard 403 remains authoritative.
- Project Pages and Mini Programs share one generic registry engine.
- On-prem uses the same codebase with `DEPLOYMENT_MODE=cloud|on-prem`.
- Migrations run through the API migration runner and numbered SQL files.
- Records/views are persisted through `data_collections`, `collection_records`, and `collection_views`.
- Record bodies reuse the existing page editor and block palette.
- `collection-view` supports board, table, list, calendar, gallery, and timeline over the same records.
- Folder/project/program/collection hierarchy has a tenant-safe, cycle-safe, depth-safe schema with an ancestor-index, and the `folders` domain uses the v5 `RequestContext`/capability/`event_outbox` pattern — v6.0
- One aggregated `GET /folders/tree/full` read API and lock-safe reorder/move endpoints, capability-gated — v6.0
- Workspace sidebar is a real expand/collapse tree (folder → project → page/record) with per-user persisted state, depth-aware module visibility, and live-tree breadcrumbs, replacing the flat hardcoded `ITEMS` list — v6.0
- Users can create, rename, drag-to-reorder, drag-to-reparent, and archive (with descendant-count confirmation + undo) folders/projects from the tree, with illegal drops rejected with a clear reason — v6.0
- Action & capability enforcement (the `actions` domain) established with fixed vocabulary, capability grants, durable execution outbox, and audit logging — v7.0 Phase 35
- Mini programs invoke real durable actions/workflows through the trusted runtime — v7.0 Phase 36
- Backend-persisted, versioned plugin registry with company-scoped installs and version pinning — v7.0 Phase 37
- AI can author new plugin manifests within the fixed vocabulary with explicit human capability consent — v7.0 Phase 38
- Publishing a plugin version across companies is an explicit per-version submission flow gated by a human review gate — v7.0 Phase 39
- Generic connector registry + connection lifecycle with AES-256-GCM secret envelope and health-check sweep — v7.0 Phase 40
- Outlook + webhooks migrated onto generic connector lifecycle, retiring legacy credentials tables — v7.0 Phase 41
- Gmail connector built entirely on generic connector lifecycle, proving the seam — v7.0 Phase 42

### Active

- Requirements for v8.0 Logistics Vertical Slice are being defined.

### Out of Scope

| Item | Reason |
|------|--------|
| App Store/package catalog | Requires enforced action/capability boundary first (shipped in v7.0) |
| Offline licensing/support bundle/HA operations | Important on-prem follow-up, outside v8 scope |

## Current State

**Shipped:** v1.0 CRM Rework (2026-07-06) - 6 phases, 15 plans, 33 tasks. Archived at `.planning/milestones/v1.0-ROADMAP.md`.

**Shipped:** v2.0 Workspace Engine - Engine Unification (2026-07-12) - 7 phases, 8 plans, 10 tasks. Archived at `.planning/milestones/v2.0-ROADMAP.md`.

**Shipped:** v3.0 On-Premise GA (2026-07-13) - 7 phases, 16 plans, 31 tasks. Archived at `.planning/milestones/v3.0-ROADMAP.md`.

**Shipped:** v4.0 Workspace Records & Views (2026-07-15) - 6 phases, 24 plans, all 30 requirements. Archived at `.planning/milestones/v4.0-{ROADMAP,REQUIREMENTS,MILESTONE-AUDIT}.md`.

**Shipped:** v5.0 Platform Foundation & Durable Execution (2026-07-15) - 4 phases, 8 plans, all 20 v5 requirements archived at `.planning/milestones/v5.0-REQUIREMENTS.md`.

**Shipped:** v6.0 Unified Workspace Hierarchy (2026-07-20) - 4 phases, 21 plans, all 22 v6 requirements archived at `.planning/milestones/v6.0-{ROADMAP,REQUIREMENTS,MILESTONE-AUDIT}.md`.

**Shipped:** v7.0 Mini Program v3 & Connector Lifecycle (2026-08-12) - 8 phases (Phases 35-42), 56 plans, all 24 v7 requirements. Archived at `.planning/milestones/v7.0-ROADMAP.md`.

## Next Milestone Goals

To be defined at the end of v8.0.

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-08-12 — Milestone v8.0 started.*
