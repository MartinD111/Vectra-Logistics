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

## Current State (Shipped: 2026-09-03)

**Milestone v9.0 AI Project Programs & Dashboards** je zaključen in verificiran.
- Celoten kanonični tok `intake → discuss → plan → run → metrics → dashboard` deluje na dejanskih podatkih.
- Data plane spremlja 4-stopenjsko kakovost podatkov (`exact`, `estimated`, `stale`, `missing`).
- Command Center dashboard združuje opozorilni banner za blokade, podroben Inspector Drawer in filtriranje.
- Odloženi moduli imajo diskretno oznako `Coming Soon` z ničelno stopnjo mock interakcij.
- Pripravljen je operativni paket za pilot (`PILOT-ONBOARDING.md`, `PILOT-AUDIT-RECOVERY.md`, `PILOT-FEEDBACK.md`).

## Next Milestone Goals (v10.0 Candidate)

**Milestone v10.0: Carrier EDI, Direct Telematics & Dispatching Vertical Slice**
- EDI 204 (Load Tender), EDI 214 (Shipment Status) in EDI 210 (Freight Invoice).
- Neposredna telematika za vozila (Samsara, Geotab) ter spremljanje tahografov.
- Operativni modul za dispečiranje z dodeljevanjem tovora in preverjanjem kreditnih limitov.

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
*Last updated: 2026-09-03 — Milestone v9.0 Shipped. Ready for v10.0.*
