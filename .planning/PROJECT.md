# Vectra Platform

## What This Is

Vectra je workspace platforma, v kateri se projekti, podatki, mini programi, avtomatizacije in AI združijo v en operativni tok.

Platforma združuje:
1. Notion-style projekte z Vectra AI za pripravo in ročno urejanje strani, prompt-based mini programe in uporabne avtomatizacije — prva prioriteta.
2. Špediterska opravila, dispečerski center, SPOT izračune in driver-first PWA — visoka prioriteta.
3. Vectra Delivery — srednja prioriteta. LTL/konsolidacija, skladišča, yard in marketplace skladišč ostanejo Coming soon. Marketplace blokov je odstranjen iz produkta.

**Odločitev uporabnika 2026-10-19:** [PRODUCT-PRIORITIES.md](PRODUCT-PRIORITIES.md) določa aktualni obseg pred starejšimi milestone cilji. Zgodovinske implementacije ne pomenijo aktivnega release obsega.

## Core Value

Stranka opiše želeno projektno stran, program ali opravilo, Vectra AI pripravi uporaben predlog, uporabnik ga ročno dopolni in shrani ter rezultat uporabi pri delu. Prvi pilot dokazujejo projekti + mini programi + uporabna avtomatizacija. Operativno dispečiranje uporablja obstoječe strežniško kreditno varovalo.

## Current State: v15.0 Automated Load Tendering Waterfall

**Production audit 2026-10-08:** Substantial implementation, not release-ready. Global94 has three summaries and pending UAT, not final verification. Workspace Notion/AI phase01 is a separate local namespace with human autosave UAT pending. Authoritative continuation: root `ROADMAP.md`/`STATE.md`; production requirements/evidence: `PRODUCTION-REQUIREMENTS.md`, `audits/2026-10-08-PRODUCTION-READINESS.md`.

**Immediate priority (2026-10-19):** 97.10 Vectra AI projektne strani + obstoječi workspace/106 zaključek → 97.8 real-provider/save/run dokazi → 97.9 ena uporabna avtomatizacija → 110A workspace pilot. Špedicija, dispatch, SPOT in driver PWA sestavijo nadaljnji 110B operativni pilot. 94.1 in relevantna varnost ostajata gate za vključene operativne poti; celotni Delivery, LTL, yard in vsi providerji ne blokirajo 110A.

**Aktualni cilj:** čim prej izpopolniti in v praksi preizkusiti projekt → AI stran → mini program → avtomatizacija. v15 waterfall ostaja zgodovinski milestone in odložena razširitev.

**Cilji prvega reza:** AI uporabi izbrani projektni kontekst; pripravi stran; omogoči pregled, ročno urejanje, undo in save/reopen; mini program se zažene s pravimi podatki; podprta avtomatizacija ima trajen rezultat in error/retry.

*Zgodovina: Milestone v14.0 arhiviran 2026-09-29. Milestone v13.0 arhiviran 2026-09-28. Milestone v12.0 arhiviran 2026-09-28. Milestone v11.0 arhiviran 2026-09-27.*

## Next Milestone Goals (v16.0 Candidates)

- **Driver PWA MVP (P1)**: namestljiva aplikacija najprej za voznika na terenu, njegove naloge, dokumente/POD in varen retry; ločena od širšega Vectra Delivery (P2). Uporabnik potrdil 2026-10-19.

## Historically Delivered Foundations — Reverify for Production

The following list records prior milestone claims, not current production certification. The2026-10-08 source audit identifies conflicting/incomplete credit/tender/LTL/EDI/telematics/CRM/deployment wiring. Reuse existing modules, but require current acceptance evidence. v14 archive is absent locally and phase87–92 documents were already locally deleted before the audit; Git history remains available.

- CRM dashboard, client detail pages, Excel import, Outlook sent-mail sync in credit-risk osnova.
- Shared WorkspaceBlockRegistry za Project Pages in Mini Programs.
- Cloud/on-prem deployment, migration runner in local AI provider seam.
- Records/Views API in persisted collection hierarchy.
- Durable actions, event outbox in workflow MVP.
- Tenant-safe workspace hierarchy in organizacijski tree.
- Versioned plugin registry, AI-authored plugin drafts in marketplace review lifecycle.
- Generic connector lifecycle z encrypted credentials in health checks.
- AI Project Programs & Dashboards data plane, Command Center in zero-mock Coming Soon guard (v9.0).
- Logistics Core Records & Load Builder: multi-stop route sequencing, collection records for Loads, Shipments, Stops, manual overrides (Phase 64).
- Credit-Risk Semaphore Guard: 3-tier frosted glass risk semaphore, unbypassable server-side 403 enforcement on action.load.assign and assignEquipmentAndDriver (Phase 65).
- Direct Telematics & Tachograph: Samsara/Geotab connectors, geofence stop triggers, and EU AETR / EC 561-2006 driving compliance calculator (Phase 66).
- Interactive Dispatch Map: Leaflet real-time map with vehicle telemetry, corridor progression, and split-view dispatching (Phase 67).
- Carrier EDI Exchange: ANSI ASC X12 Release 004010 204, 990, 214, and 210 with European Smart-VAT (Phases 68, 69, 70).
- Dispatch Outbox Events & Automations: Transactional outbox events, Outlook Graph API email dispatch packets, and HMAC-SHA256 signed webhooks (Phase 71).
- Vertical Slice Verification: Automated E2E integration test suite (`vertical-slice-e2e.test.ts`), operational playbook (`DISPATCH-PLAYBOOK.md`), and EDI guide (`EDI-INTEGRATION-GUIDE.md`) (Phase 72).
- Logistics Collection Bridge & Multi-Dimensional Capacity: Real collection records (Shipments, Loads, Stops) bridged to LTL domain, 30+ European freight hub gazetteer, 3D trailer capacity limits (24t / 33pal / 90m³), route leg delta simulation, and event-driven invalidation (Phase 73).
- Matching Engine v2 & Cargo Compatibility: Multi-stop detour heuristics across sequenced stops, onboard leg capacity span enforcement, European marginal operating cost model (€1.20/km base + €0.10/km reefer), temperature regimes, and ADR 7.5.2/7.5.4 hazmat segregation matrices (Phase 74).
- Multi-Shipment Co-Loading & Freight Bundler: Combinatorial optimization in Python assembling 2-5 unassigned partial shipments into consolidated multi-stop loads with longest-seed heuristics, dynamic detour geofencing, cargo compatibility, and profit margin ranking (Phase 75).
- LTL Optimization API & Dispatch Synchronization: Synchronous credit checks on unpayable freight consolidation, backend API endpoints for scans and multi-shipment bundles, and durable outbox emission to active dispatch records (Phase 76).
- Interactive Consolidation Hub & Route Preview in Dispatch: Dedicated drawer in `/dispatch`, 3-tier capacity gauges, Leaflet detour comparisons with dashed indigo polylines, and sortable stop sequence editor (Phase 77).
- LTL End-to-End Verification, Benchmarks & Playbook: Automated E2E test suite (`ltl.e2e.test.ts`), latency benchmark script (8.88 ms detour, 158.02 ms bundling), operational playbook (`LTL-CONSOLIDATION-PLAYBOOK.md`), and in-app `LtlPlaybookDrawer.tsx` (Phase 78).
- Dynamic Spot Market Intelligence (SPOT-01 & SPOT-02): Encrypted multi-tenant credentials for Timocom & Transporeon (Phase 83), and live rate intelligence engine with Haversine 1.28x winding factor, European tariff curve, compounding equipment multipliers, parallel exchange aggregation, dual delta margin/arbitrage, three-tier status semaphore, 4h Redis caching, Postgres snapshots, and Control Tower drawer integration (Phase 84).
- Direct Fleet IoT & CAN-bus Telematics (Milestone v14.0): Webhook/MQTT J1939 ingestion, real-time geofence autonomous stop progression, tachograph AETR compliance, driver safety scorecards, and mini-program integration (Phases 87-92).
- Automated Tendering Schema, Ranking Bridge & Dual-Mode UI (Phase 93): Migration 021 adding EDI 204/990 correlation, weight preset normalizer (Balanced, Cost, Reliability, Speed), synchronous outbound EDI 204 generation with resilient error handling, email fallback routing, and dispatcher quick launch / configure waterfall UI.

## Historical Milestones

- v1.0 CRM Rework — archived in `.planning/milestones/`.
- v2.0 Workspace Engine — archived in `.planning/milestones/`.
- v3.0 On-Premise GA — archived in `.planning/milestones/`.
- v4.0 Workspace Records & Views — archived in `.planning/milestones/`.
- v5.0 Platform Foundation & Durable Execution — archived in `.planning/milestones/`.
- v6.0 Unified Workspace Hierarchy — archived in `.planning/milestones/`.
- v7.0 Mini Program v3 & Connector Lifecycle — archived in `.planning/milestones/`.
- v8.0 Logistics Vertical Slice — superseded and archived in `.planning/milestones/v8.0-*`.
- v9.0 AI Project Programs & Dashboards — archived in `.planning/milestones/v9.0-*`.
- v10.0 Carrier EDI, Direct Telematics & Dispatching Vertical Slice — archived in `.planning/milestones/v10.0-*`.
- v11.0 Intelligent LTL Consolidation & Algorithmic Route Optimization — archived in `.planning/milestones/v11.0-*`.

- v12.0 Spot Market Connectors & Exchange — archived in `.planning/milestones/v12.0-*`.
- v13.0 Fleet Equipment & Driver Onboarding — archived in `.planning/milestones/v13.0-*`.
- v14.0 Direct Fleet IoT & CAN-bus Telematics — archived in `.planning/milestones/v14.0-*`.

## Key Decisions

- Prvi tržni cilj je AI project-to-program-to-dashboard tok.
- GSD `discuss`, `plan` in `execute` so produktne funkcije, ne samo interni proces.
- Mini programi se organizirajo po projektih in merljivih rezultatih.
- Logistični modul za dispečiranje je operativen z vertikalnim rezom (EDI, telematika, varovalo).
- Pri kreditnih limitih je varovalo striktno (HTTP 403) in neobhodljivo.
- LTL konsolidacija mora temeljiti na realnih pošiljkah iz zbirk podatkov (`collection_records`), ne na izoliranih demo tabelah.
- Algoritmična optimizacija poti se izvaja v specializiranem mikroservisu (FastAPI/Python), medtem ko orkestracija in avtomatizacije ostajajo v Express/PostgreSQL.

## Evolution

Ta dokument se posodablja ob prehodih faz in milestoneov.

**Po vsakem milestoneu:**
1. izvedi audit prvega tržnega toka,
2. preveri AI kakovost in human approval meje,
3. preveri, ali statistika temelji na realnih runih,
4. arhiviraj zaključene planning artefakte,
5. določi naslednji produktni razširitveni milestone.

---
*Last updated: 2026-10-08 — production-readiness audit and roadmap reconciliation; implementation fixes remain open.*


