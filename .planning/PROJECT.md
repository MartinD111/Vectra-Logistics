# Vectra Platform

## What This Is

Vectra je workspace platforma, v kateri se projekti, podatki, mini programi, avtomatizacije in AI združijo v en operativni tok.

Prvi tržni produkt ni še celotna logistična platforma. Prvi produkt je AI Project Program Builder & Dashboard:

1. stranka vnese zahtevo in priloži datoteke,
2. AI razume problem in vodi GSD `discuss`,
3. AI pripravi GSD `plan`,
4. uporabnik plan potrdi ali popravi,
5. AI pripravi in izvede mini program,
6. Vectra prikaže rezultat, statistiko, napake in naslednje akcije v dashboardu.

## Core Value

Stranka lahko iz neurejenega poslovnega vnosa in prilog hitro pride do preverjenega, uporabnega programa, ki je vezan na njen projekt in katerega rezultat je merljiv.

## Current Milestone: v9.0 AI Project Programs & Dashboards

**Goal:** Prvi tržni release naj bo zanesljiv AI tok `discuss → plan → execute`, ki mini programe organizira po projektih in napolni pregleden dashboard z dejanskimi statistikami.

**Target features:**

- Project-based program catalogue.
- AI intake iz teksta in prilog z evidence/uncertainty podatki.
- Integrirani GSD skills: discuss, plan in execute.
- Human-in-the-loop odobritve za plan, blueprint in zunanje učinke.
- Program runs, results, metrics in audit trail.
- Project command-center dashboard.
- Siva `Coming Soon` predstavitev vseh prihodnjih Vectra modulov.

## Validated Foundations

- CRM dashboard, client detail pages, Excel import, Outlook sent-mail sync in credit-risk osnova.
- Shared WorkspaceBlockRegistry za Project Pages in Mini Programs.
- Cloud/on-prem deployment, migration runner in local AI provider seam.
- Records/Views API in persisted collection hierarchy.
- Durable actions, event outbox in workflow MVP.
- Tenant-safe workspace hierarchy in organizacijski tree.
- Versioned plugin registry, AI-authored plugin drafts in marketplace review lifecycle.
- Generic connector lifecycle z encrypted credentials in health checks.

## Active Requirements

Aktivne zahteve so v `.planning/REQUIREMENTS.md` in so razdeljene na:

- Product Direction,
- Project-Based Mini Programs,
- AI Intake & GSD Skills,
- Statistics & Dashboard,
- Product Boundary & Pilot.

## Out of Scope for v9.0

Dispatching, Vectra Delivery, Vectra Routes, railway agency, live GPS, tachograph, Samsara/Geotab, Sombara in druge zahtevne API integracije, LTL, warehouse marketplace, air freight, maritime freight, ERP/EDI/SFTP in komercialni marketplace zunanjih programov.

Ti moduli niso odstranjeni iz produkta. V produktu so prihodnja površina in se prikazujejo kot sivo `Coming Soon`, dokler ne dobijo lastnega milestonea.

## Historical Milestones

- v1.0 CRM Rework — archived in `.planning/milestones/`.
- v2.0 Workspace Engine — archived in `.planning/milestones/`.
- v3.0 On-Premise GA — archived in `.planning/milestones/`.
- v4.0 Workspace Records & Views — archived in `.planning/milestones/`.
- v5.0 Platform Foundation & Durable Execution — archived in `.planning/milestones/`.
- v6.0 Unified Workspace Hierarchy — archived in `.planning/milestones/`.
- v7.0 Mini Program v3 & Connector Lifecycle — archived in `.planning/milestones/`.
- v8.0 Logistics Vertical Slice — superseded and archived in `.planning/milestones/v8.0-*`.

## Key Decisions

- Prvi tržni cilj je AI project-to-program-to-dashboard tok.
- GSD `discuss`, `plan` in `execute` so produktne funkcije, ne samo interni proces.
- Mini programi se organizirajo po projektih in merljivih rezultatih.
- AI ne sme avtomatsko izvajati neodobrenih ali zunanje učinkovitih dejanj.
- Prihodnje logistične funkcije ostanejo vidne kot `Coming Soon`, vendar niso del prvega tržnega obljubljenega toka.
- Pri statistikah so dejanski dogodki in rezultati pomembnejši od predstavitvenih demo številk.

## Evolution

Ta dokument se posodablja ob prehodih faz in milestoneov.

**Po vsaki fazi:**

1. preveri, ali zahteve še ustrezajo prvemu tržnemu toku,
2. potrjene zahteve premakni v Validated,
3. nove zahteve dodaj v Active ali Future Scope,
4. preveri, ali dashboard temelji na dejanskih podatkih,
5. zabeleži odločitve in odstopanja.

**Po vsakem milestoneu:**

1. izvedi audit prvega tržnega toka,
2. preveri AI kakovost in human approval meje,
3. preveri, ali statistika temelji na realnih runih,
4. arhiviraj zaključene planning artefakte,
5. določi naslednji produktni razširitveni milestone.

---
*Last updated: 2026-08-12 — Milestone v9.0 started.*
