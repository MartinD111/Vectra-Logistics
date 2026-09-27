# Milestones

## v11.0 Intelligent LTL Consolidation & Algorithmic Route Optimization (Shipped: 2026-09-27)

**Goal:** Povezava zbirk `Shipments`, `Loads` in `Stops` z Matching Engine v2 (FastAPI), 3D kapacitete (teža, palete, volumen), temperaturni/ADR režimi, algoritemsko paketiranje tovora (freight bundling) ter interaktivni LTL Consolidation Hub v `/dispatch` s credit-risk zaščito.

**Phases completed:** 6 phases (73–78), 10 plans

**Key accomplishments:**
- Real-time logistics collection bridge (Shipments, Loads, Stops) to Python LTL solver with European freight gazetteer.
- Multi-dimensional vehicle capacity calculator (24t, 33 EUR pallets, 90m³) with intermediate transit leg delta simulation.
- Matching Engine v2 with multi-stop detour heuristics, European marginal operating cost model (€1.20/km base + €0.10/km reefer), and international ADR/temperature compatibility matrices.
- Combinatorial multi-shipment co-loading heuristics (freight bundling) grouping unassigned partials into consolidated loads ranked by profit margin.
- LTL Optimization API endpoints (`/scan`, `/bundle`, `/apply`) with atomic load mutations, transactional outbox events (`dispatch.ltl.consolidated`), and strict HTTP 403 credit-risk guard enforcement.
- Interactive LTL Consolidation Hub sliding drawer in `/dispatch` with 3-tier capacity gauges, Leaflet detour route comparisons, and `@dnd-kit/sortable` waypoint sequence editor.
- Automated end-to-end integration test suite (`ltl.e2e.test.ts`), latency benchmark script (8.88 ms detour, 158.02 ms bundling vs 1,500 ms budget), and operational playbook (`LTL-CONSOLIDATION-PLAYBOOK.md` and `LtlPlaybookDrawer.tsx`).

**Archived artifacts:**
- `.planning/milestones/v11.0-ROADMAP.md`
- `.planning/milestones/v11.0-REQUIREMENTS.md`
- `.planning/milestones/v11.0-MILESTONE-AUDIT.md`
- `.planning/milestones/v11.0-phases/`

---

## v10.0 Carrier EDI, Direct Telematics & Dispatching Vertical Slice (Shipped: 2026-09-05)

**Goal:** Carrier EDI izmenjava (204, 990, 214, 210), neposredna telematika (Samsara, Geotab) z AETR tahografi ter operativno dispečiranje s striktnim kreditnim varovalom.

**Phases completed:** 9 phases (64–72), 18 plans

**Archived artifacts:**
- `.planning/milestones/v10.0-ROADMAP.md`
- `.planning/milestones/v10.0-REQUIREMENTS.md`
- `.planning/milestones/v10.0-MILESTONE-AUDIT.md`
- `.planning/milestones/v10.0-phases/`

---

## v9.0 AI Project Programs & Dashboards (Shipped: 2026-09-03)

**Goal:** Prvi tržni produkt iz customer inputa in prilog skozi GSD `discuss → plan → execute` pripravi project-specific mini program in pregleden dashboard z dejanskimi statistikami.

**Phases completed:** 9 phases (55–63), 16 plans

**Key accomplishments:**
- Project-based program catalogue & unified canonical entity lifecycle (`Project → Program → Run → Result → Metric`).
- Multi-format AI intake & attachment understanding (Excel, CSV, PDF) with source citations.
- Integrated GSD discuss & plan workflow producing validated mini program blueprints.
- Trusted runtime execution with human-in-the-loop approval gates, detailed error stacks, and audit trails.
- Statistics & Metrics data plane with 4-state data quality classification (`exact`, `estimated`, `stale`, `missing`) and WebSocket broadcasting.
- Global Command Center dashboard with high-priority Roadblocks Banner, drill-down Inspector Drawer, multi-criteria FilterBar, and Customer View mode.
- Strict product boundary badging future modules as `Coming Soon` with zero mock execution paths.
- Automated end-to-end market pilot verification test and operational runbook suite (`PILOT-ONBOARDING.md`, `PILOT-AUDIT-RECOVERY.md`, `PILOT-FEEDBACK.md`).

**Archived artifacts:**
- `.planning/milestones/v9.0-ROADMAP.md`
- `.planning/milestones/v9.0-REQUIREMENTS.md`
- `.planning/milestones/v9.0-MILESTONE-AUDIT.md`
- `.planning/milestones/v9.0-phases/`

---

## v8.0 Logistics Vertical Slice (Superseded: 2026-08-12)

v8.0 je bil med analizo preusmerjen in arhiviran, ker logistični vertical slice ni več prvi tržni cilj. Zgodovinski roadmap, requirements, state, audit, workstreams in fazni MD artefakti so ohranjeni v:

- `.planning/milestones/v8.0-ROADMAP.md`
- `.planning/milestones/v8.0-REQUIREMENTS.md`
- `.planning/milestones/v8.0-STATE.md`
- `.planning/milestones/v8.0-MILESTONE-AUDIT.md`
- `.planning/milestones/v8.0-phases/`
- `.planning/milestones/v8.0-research/`
- `.planning/milestones/v8.0-reports/`

---

## v7.0 Mini Program v3 & Connector Lifecycle (Shipped: 2026-08-12)

**Phases completed:** 8 phases, 56 plans, 104 tasks

**Key accomplishments:**

- Action/capability foundation, durable action wiring and trusted runtime.
- Backend plugin registry, AI-authored drafts and marketplace review gate.
- Generic connector lifecycle with Outlook/webhooks migration and Gmail connector.

---

## Earlier Shipped Milestones

- v6.0 Unified Workspace Hierarchy — archived in `.planning/milestones/v6.0-*`.
- v5.0 Platform Foundation & Durable Execution — archived in `.planning/milestones/v5.0-*`.
- v4.0 Workspace Records & Views — archived in `.planning/milestones/v4.0-*`.
- v3.0 On-Premise GA — archived in `.planning/milestones/v3.0-*`.
- v2.0 Workspace Engine — archived in `.planning/milestones/v2.0-*`.
- v1.0 CRM Rework — archived in `.planning/milestones/v1.0-*`.
