# Vectra Platform

## What This Is

Vectra je workspace platforma, v kateri se projekti, podatki, mini programi, avtomatizacije in AI združijo v en operativni tok.

Prvi tržni produkt je AI Project Program Builder & Dashboard:

1. stranka vnese zahtevo in priloži datoteke,
2. AI razume problem in vodi GSD `discuss`,
3. AI pripravi GSD `plan`,
4. uporabnik plan potrdi ali popravi,
5. AI pripravi in izvede mini program,
6. Vectra prikaže rezultat, statistiko, napake in naslednje akcije v dashboardu.

## Core Value

Stranka lahko iz neurejenega poslovnega vnosa in prilog hitro pride do preverjenega, uporabnega programa, ki je vezan na njen projekt in katerega rezultat je merljiv.

## Current State (Active: 2026-09-03)

**Milestone v10.0: Carrier EDI, Direct Telematics & Dispatching Vertical Slice** je v izvajanju.
- Celoten logistični vertikalni rez: Carrier EDI (204, 990, 214, 210), neposredna telematika (Samsara, Geotab), AETR tahograf ter dispečiranje s kreditnim varovalom.
- Nadgradnja zbirke `collection_records` za pošiljke in tovore ter load builder z zaporedjem postankov.
- 9 načrtovanih faz (64–72) in 13 zahtev, popisanih v `.planning/REQUIREMENTS.md` in `.planning/ROADMAP.md`.

*Zgodovina: Milestone v9.0 AI Project Programs & Dashboards zaključen in arhiviran 2026-09-03.*

## Active Milestone Goals (v10.0)

**Milestone v10.0: Carrier EDI, Direct Telematics & Dispatching Vertical Slice**
- EDI 204 (Load Tender), EDI 990 (Tender Response), EDI 214 (Shipment Status) in EDI 210 (Freight Invoice).
- Neposredna telematika za vozila (Samsara, Geotab), samodejni geofence dogodki ter spremljanje tahografov (AETR / EC 561-2006).
- Operativni modul za dispečiranje z dodeljevanjem tovora, interaktivnim zemljevidom in striktnim preverjanjem kreditnih limitov (403 + UI frosted red glass).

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

## Key Decisions

- Prvi tržni cilj je AI project-to-program-to-dashboard tok.
- GSD `discuss`, `plan` in `execute` so produktne funkcije, ne samo interni proces.
- Mini programi se organizirajo po projektih in merljivih rezultatih.
- AI ne sme avtomatsko izvajati neodobrenih ali zunanje učinkovitih dejanj.
- Prihodnje logistične funkcije ostanejo vidne kot `Coming Soon`, vendar niso del prvega tržnega obljubljenega toka.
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
*Last updated: 2026-09-03 — Milestone v10.0 Active.*
