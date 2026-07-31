# Vectra Platform

## What This Is

Vectra is a workspace platform for logistics companies. It combines a Notion-like workspace, a configurable records/views database, mini programs, durable automations, integrations, and logistics business modules in one codebase for cloud and on-prem deployments.

The product already has six shipped foundations:

- v1.0 CRM Rework: CRM dashboard, client detail pages, Excel import, Outlook sent-mail sync, per-project client overrides, and credit-risk semaphore.
- v2.0 Workspace Engine: shared `WorkspaceBlockRegistry` powering Project Pages and Mini Programs, plus native and manifest extensibility seams.
- v3.0 On-Premise GA: deployment mode, migration runner, installer, local AI dispatch, production compose, release/upgrade docs, and deployment hardening.
- v4.0 Workspace Records & Views: generic content blocks, records/views API, record detail pages, collection board/table/list/calendar/gallery/timeline views, and legacy Kanban migration.
- v5.0 Platform Foundation & Durable Execution: baseline truth matrix, typed request/capability spine, durable event outbox, and persisted workflow MVP.
- v6.0 Unified Workspace Hierarchy: tenant-safe folder/project/program/collection tree schema with an ancestor-index, one aggregated tree-read API, lock-safe reorder/move endpoints, a real expand/collapse sidebar tree with breadcrumbs, and full organize flows (create/rename/drag-reorder/drag-reparent/archive with undo).

## Core Value

Dispatchers must never be able to assign a load to a client who is over their credit limit or has a bad payment history. The risk semaphore is a hard, visible block, not a suggestion.

## Current Milestone: v7.0 Mini Program v3 & Connector Lifecycle

**Goal:** Make mini programs first-class extensible tools — durable, persisted, installable, and publishable — and mature the Integration Engine from hardcoded Outlook/webhooks into a generic connector lifecycle.

**Target features:**

- Action/capability enforcement (the empty `actions` domain) established as the prerequisite that unblocks cross-company publishing.
- Mini programs invoke real durable actions/workflows (the v5 `event_outbox` + `workflows` spine) instead of browser-only runtime.
- Backend-persisted plugin registry (replacing in-memory `registry.ts`) with company-scoped install + version-pin.
- Marketplace: cross-company publish flow gated by an approval/curation review gate.
- AI authors new plugin manifests when the fixed vocabulary is insufficient, installed company-local/unpublished by default.
- Generic connector registry + connection lifecycle (install / auth / health / enable-disable / logs).
- Outlook + webhooks migrated onto the new connector lifecycle, retiring the parallel hardcoded paths, plus one new connector built end-to-end to prove the seam.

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
- AI can author new plugin manifests within the fixed vocabulary, validated through the unmodified `validateManifest()` path with no AI-only bypass; installs company-local/unpublished (`origin: 'ai'`) with zero default capability until a human explicitly grants specific actions via the existing consent affordance — v7.0 Phase 38
- Publishing a plugin version across companies is an explicit per-version submission flow, always human-reviewed on the first cross-company publish (patch releases with no action-set change may auto-approve); every cross-company catalog read routes through one centralized visibility function with tenant-isolation proven by a real-Postgres test; reject/revoke surface as a visible flag to installing companies rather than a silent uninstall; on-prem sync is gated by `deploymentCapabilities`, never assumed network-reachable — v7.0 Phase 39

### Active

- v7.0 requirements being defined — Mini Program v3 (durable actions, plugin persistence, marketplace + review gate, AI-authored plugins) and connector lifecycle (generic registry + Outlook/webhooks migration + one new connector). Prerequisite: action/capability enforcement.

### Out of Scope

| Item | Reason |
|------|--------|
| App Store/package catalog | Requires enforced action/capability boundary first |
| Mini Program v3 | Planned as v7 after actions and workflow contracts stabilize |
| Logistics vertical slice | Planned as v8 after foundation avoids duplicate state |
| Offline licensing/support bundle/HA operations | Important on-prem follow-up, outside v5 foundation |

## Current State

**Shipped:** v1.0 CRM Rework (2026-07-06) - 6 phases, 15 plans, 33 tasks. Archived at `.planning/milestones/v1.0-ROADMAP.md`.

**Shipped:** v2.0 Workspace Engine - Engine Unification (2026-07-12) - 7 phases, 8 plans, 10 tasks. Archived at `.planning/milestones/v2.0-ROADMAP.md`.

**Shipped:** v3.0 On-Premise GA (2026-07-13) - 7 phases, 16 plans, 31 tasks. Archived at `.planning/milestones/v3.0-ROADMAP.md`.

**Shipped:** v4.0 Workspace Records & Views (2026-07-15) - 6 phases, 24 plans, all 30 requirements. Archived at `.planning/milestones/v4.0-{ROADMAP,REQUIREMENTS,MILESTONE-AUDIT}.md`. Known deferred items are manual UAT and warning-level UI follow-ups, not missing requirements.

**Completed:** v5.0 Phase 29 Event Spine & Durable Outbox (2026-07-15) - versioned `event_outbox` envelope, records collection-created transactional pilot, dispatcher retry/failure lifecycle, and durable event catalog for Phase 30 workflows.

**Completed:** v5.0 Phase 30 Workflow MVP Persistence & Manual Trigger (2026-07-15) - persisted workflow drafts, active publish state, manual notification-action runs, idempotent `workflow_runs`, step logs, and real automation dashboard/builder API state.

**Shipped:** v5.0 Platform Foundation & Durable Execution (2026-07-15) - 4 phases, 8 plans, all 20 v5 requirements archived at `.planning/milestones/v5.0-REQUIREMENTS.md`.

**Shipped:** v6.0 Unified Workspace Hierarchy (2026-07-20) - 4 phases, 21 plans, all 22 v6 requirements. Archived at `.planning/milestones/v6.0-{ROADMAP,REQUIREMENTS,MILESTONE-AUDIT}.md`. Milestone audit found one critical gap (folder-move non-atomicity + unvalidated descendant depth, reachable via the shipped drag-to-reparent UI) and fixed it inline rather than deferring; remaining deferred items are UI-polish tech debt and outstanding human UAT, not missing requirements.

**Completed:** v7.0 Phase 38 AI-Authored Draft Plugins (2026-07-26) - 7 plans, all 3 requirements (AIP-01/02/03). Code review found and fixed a critical builtin-shadowing data-integrity bug (CR-01) plus 5 warnings before verification; live end-to-end checkpoint approved by operator.

**Completed:** v7.0 Phase 39 Marketplace Publish Review Gate (2026-07-27) - 10 plans across 7 waves, all 5 requirements (MKT-01/02/03/04/05). Code review found and fixed a critical review-state race condition (CR-01: `markPublished()` missing its status guard, unlike every sibling mutator) plus an ambiguous cross-tenant version-collision lookup (WR-01) and two smaller warnings, before verification; live end-to-end checkpoint (submit → review → approve → cross-tenant install-from-catalog → reject → revoke → on-prem gate) approved by operator.

**Completed:** v7.0 Phase 40 Connector Registry Foundation (2026-07-28) - 8 plans across 7 waves, all 6 requirements (CONN-01/02/03/04/05/06). Code review found and fixed 2 critical issues (CR-01: disconnected connections silently resurrected to "connected" by the background health-check sweep; CR-02: connector API responses leaked the encrypted credential envelope and lock metadata to any authenticated tenant user) plus 4 warnings, before verification. Live end-to-end checkpoint (connect → toggle → test → scheduled sweep → forced re-auth → disconnect → action-invoke) approved by operator, but predated the code-review fixes — two fixed behaviors (CR-01, WR-02) are tracked as pending human UAT in `40-HUMAN-UAT.md` rather than re-verified live in this environment (no functioning Docker/Postgres/Redis available).

**Completed:** v7.0 Phase 41 Outlook + Webhooks Migration (2026-07-31) - 10 plans across 2 waves plus 3 gap-closure plans, all 3 requirements (CMIG-01/02/03). Outlook's OAuth2 mechanics and data layer were migrated onto the generic connector lifecycle; the legacy `integration_credentials`/`api_credentials` tables were reconciled into `connections` and retired; Samsara/Geotab webhooks moved from global per-provider-type secrets to per-connection encrypted secrets; the dead, unauthenticated legacy webhook/integration mount was deleted. First code review found 3 BLOCKER-severity gaps (CR-01: the webhook raw-body stream was consumed by the global `express.json()` parser before the route-local listener could ever attach, hanging every request; CR-02: `saveIntegration` never generated a `webhook_secret`, so new/re-saved connections would 404 on webhook verification; CR-03: the new shared `oauth2.ts::ensureFreshToken` threw uncaught on refresh failure, breaking a "never throws" contract 3 callers relied on) — all 3 closed by gap-closure plans 41-08/09/10 and independently re-verified against current code. Live-Postgres confirmation of the DB-backed webhook tests is tracked as pending human UAT in `41-HUMAN-UAT.md` (no functioning Docker/Postgres available in this environment).

## Next Milestone Goals

v7.0 Mini Program v3 & Connector Lifecycle is the active milestone (see Current Milestone above). Phase numbering continues from v6 (ended at Phase 34) → v7 starts at Phase 35.

The concrete agent ownership map lives in `.planning/AGENT-WORKSTREAMS.md`.

Deferred beyond v7: the first production logistics vertical slice (v8), offline licensing/support bundles, and broad SLO/chaos/commercial readiness. Also carried forward from v6.0 as tech debt (see MILESTONES.md): Phase 33's expand-state anon-bucket race, Phase 34's 5 warning/5 info code-review findings, and the outstanding Phase 34 human-UAT pass.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Preserve v1-v4 shipped work instead of restarting the imported roadmap at Phase 0 | The repo already has CRM, workspace engine, on-prem, and records/views foundations | Good |
| Continue phase numbering at Phase 27 | Prevents collisions with existing planning history and phase archives | Good |
| Make v5 foundation-first | Durable automations, integrations, and logistics verticals need one request/capability/event/action contract | Good |
| Treat v4 manual UAT as deferred tech debt | v4 requirements are implemented, but some live-browser sign-offs remain manual | Good |
| Block App Store work until capabilities/actions are enforced | Package installation must not grant undeclared powers | Good |
| Fix a critical, milestone-audit-found data-integrity gap (folder-move atomicity/depth) inline instead of deferring to a closure phase | Gap was reachable via the drag-to-reparent feature shipped this same milestone, well-understood, and mirrored an existing pattern (`archiveFolder`) already in the file | Good |
| Reuse `@dnd-kit` (already used by the Kanban board) for tree drag-to-reorder/reparent instead of a new DnD library | Consistency, less new surface area — matches `BoardCard.tsx`/`BoardColumn.tsx` idiom | Good |

## Platform Vision & Architecture

### Platform Core vs Logistics Modules

Platform core owns workspace, folder, project, page, block, collection, property, record, view, program, workflow, trigger, action, integration connection, event, notification, permission, template, and package primitives.

Logistics modules own shipment, load, stop, route, carrier, driver, vehicle, trailer, RFQ, quote, award, CMR, POD, invoice, yard asset, storage capacity, and logistics-specific blocks/actions/triggers/templates.

### Five Engines

1. Workspace Engine - pages, blocks, project knowledge, and operational surfaces.
2. Database Engine - configurable records, properties, relations, views, and record pages.
3. Automation Engine - durable workflow definitions, triggers, actions, runs, retries, and logs.
4. Integration Engine - Outlook, webhooks, polling, ERP/accounting, telematics, storage, and provider capabilities.
5. Business Modules - CRM, procurement, fleet, marketplace, CMR/POD, billing, yard, LTL, routes, and delivery.

### AI Constraint

AI remains a support tool only: mini-program generation, automation suggestions, OCR fallback/document analysis, spot-quote extraction, and email inquiry extraction. It must respect cloud/on-prem deployment mode and never become required for core deterministic operations.

## Evolution

This document evolves at phase transitions and milestone boundaries.

After each phase transition:

1. Move validated requirements to `Validated`.
2. Add new requirements or decisions discovered during implementation.
3. Update current state if product shape changed.

After each milestone:

1. Archive milestone roadmap, requirements, audit, and phase artifacts.
2. Refresh current milestone, current state, and next milestone goals.
3. Preserve core value unless the business priority explicitly changes.

---
*Last updated: 2026-07-31 — v7.0 Phase 41 (Outlook + Webhooks Migration) complete.*
