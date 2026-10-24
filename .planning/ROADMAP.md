# Vectra Platform — avtoritativni roadmap do produkcije

**Usklajeno:** 2026-10-08. **Release status:** ni pripravljeno za javno produkcijo.

Ta dokument ohrani v15 faze 93–97 in doda produkcijsko pripravo v16 faze 98–111. Workspace prenova uporablja ločen namespace `workspace-notion-ai-rework / 01–05`; ni ponovni začetek platforme. Pravila: [GSD-CONTINUITY.md](GSD-CONTINUITY.md). Dokazi: [produkcijski audit](audits/2026-10-08-PRODUCTION-READINESS.md). Zahteve: [PRODUCTION-REQUIREMENTS.md](PRODUCTION-REQUIREMENTS.md).

## Trenutno stanje in vrstni red

| Cilj | Status | Kaj manjka |
|---|---|---|
| global 93 | Izvedeno; zgodovinski verification passed | Aktualna ponovna verifikacija provider transporta/ranking pogodbe in migracijskega ledgerja |
| global 94 | Implementirano delno; NI verified complete | Končni verification manjka; 6/6 UAT pending; audit razkrije vrzeli pri start/accept/invariant |
| global 94.1 | Implementacija prisotna; končna verifikacija čaka človeške UAT/provider dokaze | Tenant/webhook/credit/assignment varnostna osnova; Marketplace ponudbeni tok je po odločitvi uporabnika prestavljen v fazo 100 |
| global 95–97 | Ohranjeno; deloma že prisotna koda, brez fazne verifikacije | Reconcile pred implementacijo; napredna avtomatizacija ni predpogoj ročnemu operativnemu GA |
| WS-01 | 4/4 planov izvedenih; human_needed | Autosave browser HUMAN-UAT |
| WS-02..05 | Deloma implementirano; odprta fazna verifikacija | Primerjati obstoječo kodo in artefakte; ne ponavljati že izvedenega |
| global 98–111 | Načrtovano | Persona operativni tokovi, integracije, UX, release dokazi |

**Izvajanje:** `94.1 → 97.1 → 97.2 → 97.3 → 97.4 → 97.5 → 97.6 → 97.7 → 97.8 → 97.9 → 97.10 → 97.11 → 97.12 → 97.13 → 98 → 99 → 100 → 102 → 101 → 103 → 104 → 105 → 106 → 107 → 108 → 109 → 110 → 111`.

Faza102 pripravi trajni POD/document contract pred zaključkom Delivery faze101; številke ostanejo stabilne, odvisnosti določajo izvajanje.

Vrstni red je določen z odvisnostmi in tveganjem, ne s staro številko milestonea. Kritične dependency popravke iz 108 je dovoljeno prenesti v 94.1, preden se karkoli javno izpostavi. Faze 95–97 najprej uskladi; za prvo izdajo jih lahko držiš izključene. Če je avtomatski waterfall del obljubljenega GA, se njegovi CORE/RANK/FALL/UI kriteriji izvedejo in preverijo po 104/105 ter pred 110. Ročna varna dodelitev ostaja obvezna v vsakem primeru.

**Produkcija pomeni:** dispečer, logist in Delivery operater/voznik zaključijo svoje glavne tokove s trajnimi pravilnimi podatki, pravicami in uporabnim mobilnim/desktop UI. Generičen canvas in število zaključenih faz sama po sebi nista produkcijska kriterija.

## Milestone v15.0: Automated Load Tendering Waterfall (ohranjen)

## Overview
This roadmap outlines the phases to build the Automated Load Tendering Waterfall, spanning database updates, state machine integration with EDI, Spot Market fallback, and Control Tower observability.

## Phase 93: Tendering Schema, Ranking Config & Bridge
**Goal:** Setup DB extensions for EDI transaction correlation and configure dispatcher ranking criteria profiles bridging to the Python Ranking API.
**Requirements:** `RANK-01`, `RANK-02`, `CORE-02`
**Success Criteria:**
1. Database migration successfully adds `edi_204_transaction_id` and `edi_990_transaction_id` to `load_tenders` and ranking criteria props to collection records.
2. Dispatcher can select from pre-configured ranking presets (Balanced, Cost, Reliability) which successfully retrieve correctly weighted ordered candidates from the Python Matching Engine API.
3. Outbound EDI 204 Original (`00`) generation is programmatically triggered when a new `load_tenders` record is inserted with `status = 'offered'`.

## Phase 94: Closed-Loop EDI Cascade & Atomic Transitions
**Audit status 2026-10-08:** three execution summaries exist; no final VERIFICATION; six UAT items remain pending. Do not archive or mark complete. Tender row locks do not by themselves guarantee one award per load.
**Goal:** Intercept inbound EDI 990 rejections to atomically cascade the waterfall, auto-dispatch EDI 204 cancellations, and harden concurrency controls.
**Requirements:** `CORE-01`, `CORE-03`, `CORE-04`
**Success Criteria:**
1. Inbound EDI 990 decline (`D`) instantly aborts the active BullMQ timeout job and immediately offers the load to the next ranked carrier (triggering EDI 204).
2. Outbound EDI 204 Cancellation (`01`) is correctly transmitted to any carrier whose tender times out or is force-cancelled.
3. Atomic `UPDATE ... RETURNING *` guarantees block concurrent race conditions (e.g., late EDI 990 Accept vs BullMQ timeout).

## Phase 94.1: Production Safety Baseline

**Status:** human_needed — 7/7 execution summaries; browser/provider acceptance remains open before further operational feature rollout.
**Goal:** Zapreti potrjene varnostne in pravilnostne luknje, ki lahko razkrijejo drugega tenanta, ponaredijo dogodke ali obidejo dodelitev/kredit.
**Requirements:** `SAFE-01`, `SAFE-02`, `SAFE-03`, `SAFE-04`, `SAFE-05`, fail-closed osnova `SAFE-07`, osnovni `QA-02`.
**Success Criteria:**
1. Tenant admin ne prebere tujega workspace; demoted/deleted uporabnik izgubi veljavne pravice tudi z obstoječim tokenom.
2. Neveljaven/prazen/replayed podpis in company UUID na vseh telematics/webhook vstopih vrneta 401/403 brez DB poslovnih sprememb; tenant se določi iz preverjene connection/device vezi.
3. Quick Assign posodobi točno izbrani persisted load; manjkajoči load ID ne vrne lažnega uspeha. Vse CRM-povezane assignment/accept poti uporabijo isti backend credit guard, vključno s politiko za overdue račune.
4. Dva sočasna waterfall starta ter accept/timeout/crash ne podvojijo aktivne ponudbe/award; load, tender in event so atomarni.
5. CMR company switch/logout ne razkrije starih lokalnih podatkov ali PDFjev; obstoječi lokalni podatki imajo varno migracijsko politiko.
6. Negativni testi z dvema pravima tenantoma in realen PostgreSQL concurrency test dokažejo zgornje kriterije. Source-string/mock testi so dopolnilo.
7. Missing/invalid capacity leg ne dovoli pretežke pošiljke ali veljavne avtomatske dodelitve; regression pokrije reproducirani Python50t primer.
8. Legacy Marketplace assignment preveri ownership vozila/voznika in atomarno zapiše assignment/event; cross-company dostop zahteva točno potrjeno bookings vrstico. Obstoječi `/book` je fail-closed brez sprejete ponudbe; quote/acceptance ter cenovni in provizijski snapshot se izvedejo v fazi 100.
**Entry point:** [94.1 context](phases/94.1-production-safety-baseline/94.1-CONTEXT.md).

## Phase 95: Tendering Intelligence, Semaphores & Edge-cases
**Audit status:** Planned/reconcile existing implementation; held behind production safety and reliable integrations. Reuse existing credit guard; do not introduce another enforcement path.
**Goal:** Implement Epsilon exploration, Urgency-Adaptive timeouts, Credit-Risk invariant re-checks, and post-exhaustion rate bumping.
**Requirements:** `RANK-03`, `RANK-04`, `FALL-03`, `FALL-04`
**Success Criteria:**
1. `Tender Response Time (TRT)` timeout window is dynamically calculated based on proximity to scheduled pickup.
2. Epsilon-greedy exploration ($\epsilon = 0.10$) randomly promotes lower-ranked carriers during ranking to prevent starvation.
3. The client's Credit-Risk status is synchronously evaluated before finalizing a carrier acceptance, halting assignment and issuing an alert if deteriorated.
4. On sequence exhaustion, target rate is escalated (e.g. +5%) and a re-tender cycle initiated prior to spot market release.

## Phase 96: Spot Market Auto-Fallback & Exhaustion Pipeline
**Audit status:** Existing spot-publishing/email code is partial evidence, not completed provider verification. Signed action buttons and real withdrawal/delivery acknowledgement require explicit validation.
**Goal:** Gracefully handle waterfall exhaustion by auto-posting to the Spot Market (subject to margin semaphore) and emitting high-urgency alerts.
**Requirements:** `FALL-01`, `FALL-02`, `FALL-05`, `UI-02`
**Success Criteria:**
1. Sequence exhaustion routes the load to the Timocom/Transporeon spot exchange adapters.
2. The dynamic rate intelligence margin gate synchronously blocks publishing and flags for manual review if the current spot market pricing is unfavorable.
3. High-priority alerts (WebSocket, audio chime, and email) are fired exclusively on exhaustion or margin violation events.
4. Non-EDI carriers receive an interactive Microsoft Graph email dispatch packet with clickable, cryptographic Accept/Decline web buttons in lieu of EDI.

## Phase 97: Control Tower Waterfall Observability & Manual Overrides
**Audit status:** Control Tower/manual endpoint code already exists. Audit it against requirements before writing duplicate components; permissions and actual outcomes are part of completion.
**Goal:** Provide dispatchers with real-time visual tracking of the waterfall audit trail and manual intervention controls in the UI.
**Requirements:** `CORE-05`, `UI-01`
**Success Criteria:**
1. `TenderDetailDrawer` visually renders a chronological audit timeline of the waterfall, displaying carrier rank, response elapsed time, and EDI transmission status.
2. Dispatchers can manually force a timeout on a lagging carrier, bumping the waterfall to the next candidate instantly.
3. Dispatchers can manually extend a timeout window or withdraw an active tender entirely, resetting the state machine safely.

## Completed Phases
- **Phase 93: Tendering Schema, Ranking Config & Bridge** (Completed 2026-09-29) — Added EDI 204/990 correlation columns, weight preset normalization, synchronous outbound EDI 204 trigger, resilient error handling, email fallback, and dispatcher UI components.

## UI Redesign (vstavljen pred fazo 98)

Vir resnice za videz: `docs/design/redesign-2026-10/Vectra.dc.html` (prototip "Complete program redesign brief"). Odločitve: light 1:1 + dark iz tokenov; angleška besedila prek i18n; CRM drawer + "Open full page"; zasloni brez backenda najprej UI z Roadmap/empty-state. Po zaključku je treba revidirati `98-UI-SPEC.md` in WS-01 `01-UI-SPEC.md` na novi dizajn.

### Phase 97.14: AI Authored Multi-page Data Applications (INSERTED)

**Goal:** Vectra's own AI authors multi-page data applications with real Excel inputs, bounded calculations, independent Excel/email outputs and durable execution restoration.
**Requirements**: MVP-PROG-01 (capability extension; broader acceptance remains open)
**Depends on:** Phase 97
**Plans:** 4 plans
**Status:** Four implementation plans executed; advanced-app real-provider browser path passes. Wider reference variants and rollout acceptance remain human_needed; see 97.14-VERIFICATION.md.

Plans:
- [x] 97.14-01-PLAN.md — Declarative calculations, aggregation and active-source selection
- [x] 97.14-02-PLAN.md — Shared pages, styled workbook outputs and exact email drafts
- [x] 97.14-03-PLAN.md — Scoped draft/final execution snapshots and explicit restore
- [x] 97.14-04-PLAN.md — AI contracts and real-provider browser acceptance

### Phase 97.1: UI Redesign: Design foundation (tokens, Geist, @vectra/ui vx primitives, i18n layer, prototype reference) (INSERTED)

**Goal:** Tokeni iz prototipa (ink #0E1726, canvas #F5F6F8, ws akcenti oklch 245/295/40, status ST, risk g/a/r), Geist + Geist Mono, keyframes vx*, primitivi v `packages/ui/src/vx/`, i18n sloj (`en` 1:1), assets in referenca prototipa v repo; dark varianta iz tokenov.
**Requirements**: VX-TOK, VX-TW, VX-FONT, VX-MOTION, VX-PRIM, VX-I18N, VX-A11Y, VX-DARK, VX-REF, VX-GAL, VX-GUARD (working IDs from 97.1-RESEARCH.md)
**Depends on:** Phase 94.1
**Plans:** 14/15 plans executed

Plans:
- [x] 97.1-01-PLAN.md — Prototype hand-off checkpoint, package legitimacy gate, install geist and culori (exact pins)
- [x] 97.1-02-PLAN.md — Test runner extended to packages/ui and .test.tsx, vx/cn and vx/styles, docs/design reference scaffold
- [x] 97.1-03-PLAN.md — tokens.css (light, dark, three data-ws accents, ST, risk, keyframes, reduced motion) with structural test
- [x] 97.1-04-PLAN.md — Typed i18n layer, label-specificity guards, VxI18nProvider mounted in both provider trees
- [x] 97.1-05-PLAN.md — Pure a11y logic (roving tabindex, focus-trap math, risk tier, scroll lock, Kbd platform)
- [x] 97.1-06-PLAN.md — Geist Sans and Mono replace Inter in the three root layouts, transpilePackages, three-app build gate
- [x] 97.1-07-PLAN.md — culori token resolver, generated sRGB fallback block and contrast data, bounded WCAG AA tuning
- [x] 97.1-08-PLAN.md — Shared Tailwind preset (vx colours, fonts, sizes, radii, shadows, keyframes), workspaces switched to preset
- [x] 97.1-09-PLAN.md — tokens.css imported first in all three globals.css, font smoothing, three-app build gate with bundle check
- [x] 97.1-10-PLAN.md — Display primitives: VxBadge, VxStatusPill, VxRiskBadge, VxMeter, VxKbd, VxAvatar, VxSkeleton, VxCard, VxKpiTile
- [x] 97.1-11-PLAN.md — Control primitives: VxTooltip, VxButton, VxIconButton, VxInput, VxSearchInput, VxSelect, VxSwitch, VxTabs
- [x] 97.1-12-PLAN.md — Overlays and wiring: VxDrawer, VxDialog (required labels), VxEmptyState, vx barrel and @vectra/ui re-export
- [x] 97.1-13-PLAN.md — Guards: dictionary-key and hard-coded-English AST scans, source hygiene rules, @ts-expect-error contracts, typecheck:ui
- [x] 97.1-14-PLAN.md — Dev gallery /dev/vx (production 404 gate, swatches, type scale, keyframes, contrast table, primitives, theme x accent matrix)
- [ ] 97.1-15-PLAN.md — TOKEN-AUDIT reconciliation (may end BLOCKED), VX-REF smoke, final gates incl. production /dev/vx 404, human review

### Phase 97.2: UI Redesign: App shell, Auth, Launch and Cmd-K palette (workspace kind + list API) (INSERTED)

**Goal:** Nov AppShell s tremi layouti po `workspace.kind` (Dispatcher rail / Spedition topbar / Delivery dock), header (ws switcher, search, bell, avatar), Launch, Auth split-screen, Cmd-K palette in bližnjice. Backend: `workspaces.kind`, per-workspace modules, `GET /workspaces`.
**Requirements**: SHELL-01, SHELL-02, SHELL-03, SHELL-04, SHELL-05, SHELL-06, SHELL-07, SHELL-08, SHELL-09, SHELL-10
**Depends on:** Phase 97.1
**Plans:** 13/13 plans complete
**Status:** Complete — 2026-10-13 (user-confirmed UAT; detailed UAT record remains partial)

Plans:
- [x] 97.2-01-PLAN.md — Backend: migration 092 (workspaces.kind + enabled_modules), workspaces domain, GET/POST /workspaces
- [x] 97.2-02-PLAN.md — Token deltas, Alt glyph in VxKbd, VxSheet bottom-sheet primitive, brand assets
- [x] 97.2-03-PLAN.md — shell / launch / auth dictionaries and dictionary-key + hard-coded-English guards
- [x] 97.2-04-PLAN.md — VxMenu and VxCommandPalette primitives
- [x] 97.2-05-PLAN.md — Nav model, /w/[slug] URL helpers, shortcut resolver, Launch logic and workspace hooks
- [x] 97.2-06-PLAN.md — Shared shell header (workspace switcher, search trigger, bell, avatar menu)
- [x] 97.2-07-PLAN.md — Dispatcher rail, Spedition topbar, Delivery dock and mobile bottom dock
- [x] 97.2-08-PLAN.md — Auth split-screen over the existing login/signup flows
- [x] 97.2-09-PLAN.md — Kind-driven AppShell, PublicFrame and removal of the legacy chrome
- [x] 97.2-10-PLAN.md — Launch screen at / with three kind tiles and create-on-open
- [x] 97.2-11-PLAN.md — Cmd-K palette container, NewProjectDialog and global shortcuts wiring
- [x] 97.2-12-PLAN.md — /w/[slug] route tree, slug resolution, Roadmap placeholders and flat-path redirects
- [x] 97.2-13-PLAN.md — Requirements/validation docs, dev gallery, full automated gate and manual UAT

### Phase 97.3: UI Redesign: Dispatch Today (KPIs, load queue, needs attention, LTL card, tender funnel) (INSERTED)

**Goal:** Today zaslon 1:1: KPI tiles, Load queue (J/K/A/Enter), Needs attention, LTL kartica, Tender funnel. Backend: agregacija `GET /fleet/dispatch/today`, status mapping open/assigned/transit/exception, ldm/weight/fill na loadu.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 97.3 to break down)

### Phase 97.4: UI Redesign: Control tower map (live loads, load detail, credit block, LTL match) (INSERTED)

**Goal:** Control tower z Leaflet mapo, Live loads panel s filtri, load detail (timeline, capacity, LTL match, credit block, exception akcije). Credit block le prikazuje obstoječi 403 — brez druge enforcement poti.
**Requirements**: TBD
**Depends on:** Phase 97.3
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 97.4 to break down)

### Phase 97.5: UI Redesign: CRM clients list and risk drawer (DSO, last email, open loads, emails fix) (INSERTED)

**Goal:** CRM seznam + statistike + filtri + drawer s semaforjem (Overview/Emails/Loads) + "Open full page" (`/clients/[id]`, nov zavihek); Excel import reuse. Backend: DSO, last_email_at, open_loads, risk_tier g/a/r, popravek emails stub-a, client loads endpoint.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 4/4 plans complete

Plans:
- [x] TBD (run /gsd-plan-phase 97.5 to break down) (completed 2026-10-15)

### Phase 97.6: UI Redesign: Fleet vehicles and drivers (telematics merge, health) (INSERTED)

**Goal:** My Fleet: Vehicles (fuel/health/DTC/service) in Drivers (drive time, score) iz merge `/fleet/vehicles` + telematike; izpeljan health %.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 3 plans

Plans:
**Wave 1**

- [ ] 97.6-01-PLAN.md — Authoritative tenant-scoped persisted Fleet Overview and deterministic vehicle health

**Wave 2** *(blocked on Wave 1 completion)*

- [ ] 97.6-02-PLAN.md — Typed Workspaces overview query, refresh, and truthful data-state presentation model

**Wave 3** *(blocked on Wave 2 completion)*

- [ ] 97.6-03-PLAN.md — Responsive Vehicles/Drivers surface, scoped detail/add integration, and browser UAT

### Phase 97.7: UI Redesign: Settings (General, Modules, Team invites and roles, Integrations) (INSERTED)

**Goal:** Settings tabs General/Modules/Team/Integrations. Backend: locale/currency, per-workspace module toggle, email invite flow; vloge usklajene s fazo 98 permissions.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 2 plans (2/2 execution summaries; phase verification absent)
**Status:** Executed; final verification and browser/provider acceptance outstanding. Summaries do not establish phase closure.

Plans:
- [x] 97.7-01-PLAN.md — Settings and invitation backend
- [x] 97.7-02-PLAN.md — Settings workspace and invite redemption

### Phase 97.8: UI Redesign: Programs AI chat builder (INSERTED)

**Goal:** Programs start + chat build view (preview/code, desktop/mobile, izbira bloka) nad obstoječim MiniProgramBuilder runtime + aiPatch.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 2 plans (0/2 execution summaries)
**Status:** Planned; existing plans reviewed 2026-10-16, execution gated. See [planning reconciliation](phases/97.8-ui-redesign-programs-ai-chat-builder/97.8-PLANNING-RECONCILIATION.md).

Plans:
**Wave 1**
- [ ] 97.8-01-PLAN.md — Workspace-scoped Programs launcher and explicit persisted creation

**Wave 2** *(blocked on Wave 1 completion)*
- [ ] 97.8-02-PLAN.md — Chat/review workbench over the existing AI patch and draft lifecycle

Planning may proceed independently of sibling 97.6 browser UAT. Execution retains the transitive 94.1 safety acceptance gate and unresolved prerequisite evidence; this is not approval to implement.

### Phase 97.9: UI Redesign: Automations step builder (extended triggers, logic, actions, on-off) (INSERTED)

**Goal:** Automations vertikalni step builder + palette + test run + on/off. Backend: triggers schedule/EDI 214, logic filter/delay/paths, actions outlook.send/record.update/cmr.create/spot.publish/program.run, status toggle.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 3/3 plans complete

Plans:
- [ ] TBD (run /gsd-plan-phase 97.9 to break down)

### Phase 97.10: Vectra AI project pages and editable Notion-style projects (P1 — FIRST)

**Goal:** Uporabnik v projektu opiše želeno stran; Vectra AI uporabi dovoljeni kontekst strani/projekta, pripravi validiran predlog in ga po sprejemu shrani v pravi projekt. Uporabnik stran normalno ročno ureja na obstoječem canvasu. Funkcionalni rez pred kozmetičnim restyle.
**Requirements**: `MVP-AI-01..03`; obstoječi STAB/CANVAS/AI kriteriji.
**Depends on:** Phase 97.2
**Coordination:** workspace-notion-ai-rework / 01–05 in 106; ne podvajaj 97.8 ali canvas engine-a. Relevantna avtorizacija/izolacija ostaneta gate za ta tok.
**Success Criteria:** create/update z eksplicitnim projektom/stranjo; review/apply/reject/undo; ročno urejanje in save/reopen; cancel/provider error/retry brez izgube dela; stale rezultat ne spremeni druge strani/projekta/tenanta; sprejem s pravo nalogo in providerjem. Obstoječi varni bloki; brez obljubljanja nepodprtih widgetov/akcij.
**Plans:** 3 plans (3 implemented; phase acceptance pending)
**Status:** human_needed — valid provider proposal and remaining browser/recovery/isolation UAT pending; see 97.10-VALIDATION.md.

Plans:
- [x] 97.10-01-PLAN.md — Shared typed review and bounded page adapter
- [x] 97.10-02-PLAN.md — Existing canvas/history/save integration and scoped recovery
- [x] 97.10-03-PLAN.md — Slash-to-filled-block intent and honest mini-program spaces

Implementation checkboxes do not imply phase verification. Actual Gemini models/test returned 404; manual browser save/reopen and slash entry observed. Fresh login and successful-provider acceptance remain required.

### Phase 97.11: UI Redesign: Spedition pipeline (modes, stages, required documents) (INSERTED)

**Goal:** Spedition pipeline po modih (Container/Car/Animal/Air) s stolpci Inquiry→Delivered in obveznimi dokumenti. Backend: shipment mode/stage + matrika obveznih dokumentov.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 97.11 to break down)

### Phase 97.12: UI Redesign: Rail terminal (trains, wagons, AI intent, rules, CIM-CUV docs) (INSERTED)

**Goal:** Rail terminal: vlaki, consist vagonov, AI intent + potrditev, rules (learned/draft), CIM/CUV/CIT obrazci. Backend: rail_trains, razširjeni rail_wagons, rail_rules, PDF dokumenti.
**Requirements**: TBD
**Depends on:** Phase 97.11
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 97.12 to break down)

### Phase 97.13: UI Redesign: Delivery roadmap preview, Microsoft SSO login and global search (INSERTED)

**Goal:** Delivery day planner kot "Roadmap preview" (lanes, stops, POD), Microsoft SSO prijava (Entra OIDC), `GET /search` za Cmd-K.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 97.13 to break down)

## Produkcijska priprava v16.0 (predlagan milestone, še ni izveden)

Faze spodaj so načrtovane; faza 108 ima izveden prvi avtomatizirani rez in ostaja odprta. Pred vsakim execute nastanejo spec/context, načrt z nalogami in fazni verification kriteriji. Audit ne pomeni implementacije.

## Phase 98: Persona Workspaces, Onboarding & Permissions

**Goal:** Ločiti tip podjetja, operativni pogled in pravice. Ena skupna platforma, jasni pogledi dispečer/logist/Delivery.
**Requirements:** `ROLE-01..04`, fine-grained `SAFE-01`.
**Depends on:** 94.1.
**Deliverables:** persona/capability matrika; shranjena izbira pogleda; pravilni preseti/zbirke; server enforcement; primeren home in navigacija za vsako vlogo; cross-app linki.
**Success Criteria:** Svež tenant pride do Dispatch; driver vidi le svoje naloge; finance lahko odobri dovoljene račune, viewer ne more mutirati; direct URL/API ne obide pravic; mobile ponudi vse dovoljene ključne module. Izbira pogleda ne ustvari podvojene baze/workspace za isto podjetje.
Verify/reset mail je dejansko dostavljen prek konfiguriranega providerja; enkratni token je porabljen atomarno, password reset prekliče stare pravice in ne razkrije obstoja tujih računov.
Plans:
**Wave 1**

- [ ] 98-01-PLAN.md — Dodeljene vloge in strežniška matrika pravic

**Wave 2** *(blocked on Wave 1 completion)*

- [ ] 98-02-PLAN.md — Tip podjetja, preseti in začetna nastavitev

**Wave 3** *(blocked on Wave 2 completion)*

- [ ] 98-03-PLAN.md — Shranjeni dovoljeni pogled in skupna navigacija
- [ ] 98-04-PLAN.md — Dostava verifikacijske in ponastavitvene pošte

## Phase 99: Dispatcher Operational Vertical Slice

**Goal:** Dokončati zanesljiv tok load → razpored → izvedba → exception → completed.
**Requirements:** `DISP-01..03`.
**Depends on:** 98.
**Deliverables:** poenotene Assign poti; prava povezava klient/pošiljka/vozilo/voznik; veljavne statusne tranzicije; LTL/attach/reorder locks in idempotency; operativna tabla in audit.
**Success Criteria:** Osvežitev/ponovitev ohrani dejansko dodelitev; podvojena ali vzporedna LTL zahteva ne podvoji postankov in ne ukrade pošiljke; blokirana stranka ne doseže assigned; spremembe manual override ostanejo vidne.

## Phase 100: Logistics Workspace, CRM & Order Handoff

**Goal:** Logist iz naročila in prilog pripravi preverjeno pošiljko ter jo preda dispečerju.
**Requirements:** `LOG-01`, `CRM-01`.
**Depends on:** 98, osnovni load contract iz 99.
**Deliverables:** order/intake queue; stranke/ponudbe/cene; uvoz z row feedback/duplicate politiko; timeline/email list; dokumenti in jasen handoff; Marketplace quote/acceptance flow, ki ob sprejemu zapiše `agreed_price` iz ponudbe in `commission_fee` iz vidnega centralno nastavljenega pravila kot booking snapshot.
**Success Criteria:** API za email history vrne shranjene email zapise; failed sync se razlikuje od »ni emailov«; napaka uvoza ne prikrije uspešnih vrstic; stranka/projekt/kredit so pravilni; logist opravi tok brez sestavljanja mini programa kot predpogoja; sprejeta ponudba ustvari eno trajno booking vrstico s preglednimi cenovnimi/provizijskimi vrednostmi, ki omogoča preverjeno cross-company dodelitev.

## Phase 101: Vectra Delivery & Driver Mobile MVP

**Goal:** Dostava zadnjega kilometra z operaterskim in voznikovim pogledom. Pomen Delivery je delovna predpostavka, potrditi v spec.
**Requirements:** `DEL-01..02`.
**Depends on:** 98, 99, 102 (trajni POD/document contract).
**Deliverables:** delivery order/tour/stop lifecycle; driver scoped API in mobile/PWA; prevzem/dostava/failed delivery; POD; offline queue/retry; dispatch/operator izjeme in kontaktne informacije.
**Success Criteria:** Operater dodeli turo; voznik na telefonu zaključi več postankov; izguba povezave/retry ne podvojita statusa/POD; druga podjetja/vozniki ne vidijo nalog; neuspešna dostava gre v jasen recovery tok.

## Phase 102: Shared CMR, POD & Document Lifecycle

**Goal:** Povezati lokalni generator dokumentov s trajnim, varnim operativnim arhivom.
**Requirements:** `DOC-01`, dokončanje `SAFE-05`.
**Depends on:** 98, load/shipment identity iz 99.
**Deliverables:** tenant-scoped storage/index; CMR/POD povezava s load/shipment/client; zgodovina in controlled download/share; migracija obstoječih lokalnih dokumentov brez napačne pripisave podjetju.
**Success Criteria:** Dokument ustvarjen pri loadu je dosegljiv dovoljeni drugi napravi/uporabniku; PDF/download auth test zavrne tuj tenant; lokalni company switch ne pokaže stare zgodovine; podatki se povrnejo z restore testom.

## Phase 103: Financial Integrity, Credit Policy & Settlements

**Goal:** Kreditni semafor in finančni zapisi imajo eno konsistentno poslovno resnico.
**Requirements:** `FIN-01..02`, finančni `SAFE-03`.
**Depends on:** 94.1, 99, 100, POD contract iz 102.
**Deliverables:** transakcijski approve/pay/balance/audit; concurrency-safe invoice numbering; retry/reconciliation; dogovor za overdue/reserved exposure in per-project override; settlement state validation.
**Success Criteria:** Crash med payment/balance rollbacka celotno operacijo; dve sočasni fakturi imata različni številki; POD retry ne ustvari druge fakture; UI razlog se ujema s backend 403; regresije preverijo manual/action/LTL/tender/EDI poti.

## Phase 104: Real Integrations & Matching Contract

**Goal:** Vsaka vključena integracija ima preverjen realen tok in pošten status.
**Requirements:** `INT-01..03`.
**Depends on:** 94.1, 99, 100.
**Deliverables:** /predict worker/API pogodba in manjkajoča assignment_scores shema ali odstranitev zastarele poti; Python workload test; provider sandbox adapterji; Outlook refresh/sync; EDI delivery/ack; pravi spot withdraw; telematics freshness/provenance.
**Success Criteria:** Enqueued assignment vrne trajen score; realen testni Outlook email doseže CRM; provider decline/cancel/expiry se obnovi po retry; neuspešen spot withdraw ostane failed/pending, ne »withdrawn«; demo nikoli ni live. Nedostopne zunanje pogodbe ostanejo izključene in vidno označene.

## Phase 105: Durable Actions, Outbox & Operational Recovery

**Goal:** Crash/ponovitev/neuspešna povezava ne izgubijo in ne podvojijo poslovnega dejanja.
**Requirements:** `DUR-01..02`, restart del `SAFE-04`.
**Depends on:** 99, 103, 104.
**Deliverables:** enoten outbox publishing; idempotentni projektorji/prejemniki; queue reconciliation/DLQ; durable timerji; dejanski dashboard Approve/Retry/Resolve/Recalculate; izvrševanje podprtih workflow triggerjev.
**Success Criteria:** Crash po commit pred publish po recovery ustvari natanko en poslovni učinek; LTL pending event se ne objavi dvakrat; Redis restart obnovi aktivne tender timerje; nedelujoča/deferred avtomatizacija je izključena, ne predstavljena kot dokončana.

## Phase 106: Workspace & AI Workstream Closure

**Goal:** Dokončati in verificirati obstoječo WS-01..05 prenovo brez ponavljanja že implementirane kode.
**Requirements:** `WS-01` in izvorni `STAB`, `PERF`, `CANVAS`, `AI`, `UX`.
**Depends on:** 98; izvede se v obstoječem workstream namespaceu.
**Deliverables:** source→requirement reconciliation; autosave HUMAN-UAT; chunk/runtime meritve; en canvas/undo; validiran AI diff/cancel; provider/error/capability izkušnja; fazni summaries/verification/traceability.
**Success Criteria:** Hitro urejanje/navigacija/offline/retry/company switch ohranijo zadnjo vsebino; pozni AI rezultat ne spremeni drugega programa; exported/imported podatki ostanejo združljivi; obstoječi testi so dopolnjeni z dejanskim browser lifecycle dokazom.

## Phase 107: Product UI/UX, Mobile & Accessibility

**Goal:** Vsak operativni pogled je jasen in praktičen v dnevnem delu, na velikem zaslonu in telefonu.
**Requirements:** `UX-01..02`.
**Depends on:** 98–106 relevantni tokovi.
**Deliverables:** skupni design/interaction contract; konsistentna slovenščina; action feedback; mobile navigacija; dostopni modali; tastatura/touch; tabela/map responsive split; performance budget.
**Success Criteria:** Preverjen pri 360/390/768/1280/1440 px; brez izgubljenih ključnih dejanj ali vodoravnega page overflow; modal upravlja fokus/Escape/return focus; semafor uporablja razlog/ikono/besedilo; nov uporabnik prepozna naslednjo nalogo brez razlage arhitekture.

## Phase 108: Regression System, CI & Dependency Release Gate

**Status 2026-10-22:** In progress. User requested automated work while 97.10 real-world testing waits. 108-01 through 108-03 implemented; full API baseline 820/820, migration gate 4/4, focused installer/connector 60/60 and builds pass. Broader Phase 108 and requirement closure remain open.

**Plans:**
- [x] 108-01-PLAN.md — All-surface frontend discovery, strict baseline repair and independent CI; 716 frontend + 3 runner and 55 clean Python tests pass; builds/typechecks pass.
- [x] 108-02-PLAN.md — API fixture/timing/teardown repair; 820 tests pass, no failures/skips or forced-success exits; API build passes; production auth/credit/deferred gates preserved.
- [x] 108-03-PLAN.md — Real CLI fresh/base-only/legacy-upgrade/concurrent migration checks; 4/4 pass. Fixed retired-table bootstrap replay; 60 focused regressions and API build pass.

Hosted CI, browser E2E, real-DB business concurrency/tenant coverage, broader historical upgrade/restore, dependency remediation and performance gates remain open. Next automated slice: plan dependency reachability triage and bounded remediation. Evidence: `phases/108-regression-system-ci-dependency-release-gate/108-VALIDATION.md`. 97.10 and 97.8 remain human_needed.

**Goal:** Release gate odkrije napake uporabniških tokov, pravic in infrastrukture.
**Requirements:** `SAFE-06`, `QA-01..02`.
**Depends on:** implementirani tokovi 94.1/98–107; kritične popravke je dovoljeno izvesti prej.
**Deliverables:** CI za API/Workspaces/Marketplace/CMR/Python; browser E2E; real-DB concurrency/tenant negative tests; migrations fresh+upgrade; varni dependency upgrades; locked reproducible install; performance evidence.
**Success Criteria:** Običajni runner vključi tudi CMR/Marketplace teste; CI blokira false-success Assign in forged webhook; zeleni mock ne nadomesti concurrency testa; dependency audit nima nerešenega dosegljivega critical/high problema.

## Phase 109: Deployment, Migration, Backup & Operations

**Goal:** Vectra se ponovljivo namesti in nadgradi ter obnovi po okvari.
**Requirements:** `OPS-01..02`.
**Depends on:** 104, 105, 108.
**Deliverables:** build-time javni URLji; persistent installer/secrets/uploads; PostgreSQL/Redis recovery; migrations ledger upgrade 021→087/088; readiness/dependency health; centralni logi/metrike/alerti; backup/restore/rollback runbook.
**Success Criteria:** Clean production Docker install in upgrade starega snapshot-a uspeta; image nikjer ne kliče uporabnikovega localhost API; backup povrne dokumente in poslovne povezave; izpad queue/providerja je viden in obnovljiv. Cloud/on-prem se preverjata ločeno, če se oba izdajata.

## Phase 110: Persona Pilot & Acceptance

**Goal:** Dokazati uporabnost in zanesljivost z reprezentativnimi operaterji.
**Requirements:** `PILOT-01`.
**Depends on:** 94.1, 98–109; 95–97 samo, če je avtomatski tendering del izdaje.
**Deliverables:** pilot tenant in realistični testni podatki; dispečer/logist/Delivery/finance scenariji; feedback in popravki; dogovorjeni p95/SLO/obremenitev; incident drill; operativni playbook.
**Success Criteria:** Celotni order→delivery→POD→invoice tok potrjen; ni odprtih P0/P1; meritve in izboljšave UX so zapisane; sprejem podpišejo dejanski uporabniki, ne samo razvijalec.

## Phase 111: Production Release Candidate & GA

**Goal:** Pripraviti dokazano izdajo in nadzorovan prehod v produkcijo.
**Requirements:** `GA-01`.
**Depends on:** 110.
**Deliverables:** release tag/image; zaključeni requirement/verification/UAT register; deploy/rollback/support lastniki; tenant onboarding; postopna vključitev preverjenih funkcij in spremljanje.
**Success Criteria:** Ponovljiva izdaja prestane vse gate; restore/rollback je demonstriran; deferred funkcije niso obljubljene kot live. Dejansko javno objavo potrdi lastnik posebej; ta audit je ne izvaja.

## Obseg po prvi produkciji

Napredni epsilon ranking/rate escalation, širše spot mreže, polni IoT/CAN/tahograf, yard optimizacija, marketplace ekosistem pluginov, napredne kampanje in kolaborativni CRDT niso obvezni za varen osnovni dispatch/logistics/Delivery tok. Obstoječo kodo ohranimo, vendar vključimo le dokazano delujoče funkcije. Specifična pravna/računovodska skladnost zahteva ločen strokovni sprejem; sam evaluator ni certifikat.

## Ocena dela in način planiranja

To je več razvojnih sklopov, ne zadnji kozmetični sprint. Brez potrjene ekipe, Delivery definicije, provider računov in pilotnega obsega ni odgovorne koledarske napovedi. Začasni vrstni red: safety → persona contract → po en operativni vertikalni tok → integracije/recovery → UX → CI/ops → pilot/GA. Po 94.1 in 98 ocenimo načrte z dejanskimi nalogami/odvisnostmi in postavimo časovnico; potem jo popravljamo po vsaki zaključeni fazi.
