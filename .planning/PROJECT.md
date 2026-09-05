# Vectra Platform

## What This Is

Vectra je workspace platforma, v kateri se projekti, podatki, mini programi, avtomatizacije in AI združijo v en operativni tok.

Prvi tržni produkt je AI Project Program Builder & Dashboard, nadgrajen z integriranim operativnim modulom za logistično dispečiranje, telematiko in elektronsko izmenjavo podatkov (EDI).

## Core Value

Stranka lahko iz neurejenega poslovnega vnosa in prilog hitro pride do preverjenega, uporabnega programa, ki je vezan na njen projekt in katerega rezultat je merljiv. Dispečerji lahko varno upravljajo tovore, telematiko in prevozniški EDI ob strogem finančnem varovalu (credit-risk semaphore guard).

## Current State (Shipped: 2026-09-05)

**Milestone v10.0: Carrier EDI, Direct Telematics & Dispatching Vertical Slice** je uspešno zaključen in arhiviran.
- Celoten logistični vertikalni rez: Carrier EDI (204, 990, 214, 210), neposredna telematika (Samsara, Geotab), AETR tahograf ter dispečiranje s kreditnim varovalom.
- Nadgradnja zbirke `collection_records` za pošiljke in tovore ter load builder z zaporedjem postankov.
- 9 zaključenih faz (64–72) in 16 zahtev uspešno verificiranih z E2E testom in operativnim priročnikom.

*Status: Pripravljen na nov milestone (`/gsd-new-milestone`).*

## Next Milestone Goals

Pripravljeno za zagon naslednjega razvojnega cikla preko `/gsd-new-milestone`. Možna področja:
- Napredna LTL konsolidacija in algoritemsko optimiziranje poti (matching engine v2).
- Razširitev neposrednih strojne telematike (CAN-bus FMS J1939 streaming).
- WMS skladiščni moduli ali javni marketplace za prevoznike.

## Validated Foundations

- CRM dashboard, client detail pages, Excel import, Outlook sent-mail sync in credit-risk osnova.
- Shared WorkspaceBlockRegistry za Project Pages in Mini Programs.
- Cloud/on-prem deployment, migration runner in local AI provider seam.
- Records/Views API in persisted collection hierarchy.
- Durable actions, event outbox in workflow MVP.
- Tenant-safe workspace hierarchy in organizacijski tree.
- Versioned plugin registry, AI-authored plugin drafts in marketplace review lifecycle.
- Generic connector lifecycle z encrypted credentials in health checks.
- AI Project Programs & Dashboards data plane, Command Center in zero-mock Coming Soon guard (v9.0).
- Logistics Core Records & Load Builder: shipment and load lifecycle states, stop sequencing, manual overrides (Phase 64).
- Credit-Risk Semaphore & Dispatch Guard: 3-tier frosted glass risk semaphore, server-side 403 enforcement on action.load.assign, and load assignment synchronization (Phase 65).
- Direct Telematics & Tachograph: Samsara/Geotab webhook connectors, geofence stop triggers, and EU AETR / EC 561-2006 driving compliance calculator (Phase 66).
- Interactive Dispatch Map: Leaflet real-time map with vehicle telemetry, corridor progression, and split-view dispatching (Phase 67).
- Carrier EDI Exchange: ANSI ASC X12 Release 004010 204 (Tender), 990 (Response), 214 (Milestone Tracking), and 210 (Freight Invoicing with European Smart-VAT) (Phases 68, 69, 70).
- Dispatch Outbox Events & Automations: Transactional outbox events, Outlook Graph API email dispatch packets, and HMAC-SHA256 signed webhooks (Phase 71).
- Vertical Slice Verification: Automated E2E integration test suite (`vertical-slice-e2e.test.ts`), operational playbook (`DISPATCH-PLAYBOOK.md`), and EDI guide (`EDI-INTEGRATION-GUIDE.md`) (Phase 72).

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

## Key Decisions

- Prvi tržni cilj je AI project-to-program-to-dashboard tok.
- GSD `discuss`, `plan` in `execute` so produktne funkcije, ne samo interni proces.
- Mini programi se organizirajo po projektih in merljivih rezultatih.
- AI ne sme avtomatsko izvajati neodobrenih ali zunanje učinkovitih dejanj.
- Logistični modul za dispečiranje je operativen z vertikalnim rezom (EDI, telematika, varovalo).
- Pri kreditnih limitih je varovalo striktno (HTTP 403) in neobhodljivo.
- Pri statistikah so dejanski dogodki in rezultati pomembnejši od predstavitvenih demo številk.

## Evolution

Ta dokument se posodablja ob prehodih faz in milestoneov.

**Po vsakem milestoneu:**
1. izvedi audit prvega tržnega toka,
2. preveri AI kakovost in human approval meje,
3. preveri, ali statistika temelji na realnih runih,
4. arhiviraj zaključene planning artefakte,
5. določi naslednji produktni razširitveni milestone.

---
*Last updated: 2026-09-05 — Milestone v10.0 Shipped.*
