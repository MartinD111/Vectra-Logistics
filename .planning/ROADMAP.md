# Vectra Platform — avtoritativni roadmap do produkcije

**Usklajeno:** 2026-12-26 — reprioritizacija 2026-10-19 + posodobljeno dejansko stanje po `78f0784`, `7c901be`, `bb7cc20`, `720dbb3`, `b787b23` in `5c715e4` (aktivni Val 2 restyle v teku). **Release status:** pripravljeno na Pilot `110A` človeški UAT in Val 4 fizični mobilni/NVDA/VoiceOver preizkus; še ni za javno GA brez odprtih človeških/provider/CI vrat.

## Aktualni produktni obseg — velja pred starejšimi faznimi opisi

Odločitev in analiza kode: [PRODUCT-PRIORITIES.md](PRODUCT-PRIORITIES.md). **P1 najprej:** Notion-style projektne strani z Vectra AI → mini programi → uporabna avtomatizacija → 110A testiranje v praksi. **P1 operativno:** špedicija, dispečerski center, SPOT računice, driver-first PWA (uporabnik potrdil voznika na terenu). **P2:** Vectra Delivery. **Coming soon:** LTL matching, konsolidacija pošiljk, skladišča, yard, marketplace skladišč. **Odstranjeno iz produkta:** marketplace blokov; ohranimo reusable runtime za prompt-based gradnjo.

Ne načrtuj razvoja/optimizacije deferred modulov in jih ne uporabljaj kot odvisnost prvega pilota. Ohranimo podatke, zgodovino in obstoječe fazne ID-je. Starejši LTL/yard/marketplace kriteriji spodaj so deferred, ne obvezni aktivni release kriteriji. Varnost in credit guard za vključene operativne poti ostaneta obvezna.

Ta dokument ohrani v15 faze 93–97 in doda produkcijsko pripravo v16 faze 98–111. Workspace prenova uporablja ločen namespace `workspace-notion-ai-rework / 01–05`; ni ponovni začetek platforme. Pravila: [GSD-CONTINUITY.md](GSD-CONTINUITY.md). Dokazi: [produkcijski audit](audits/2026-10-08-PRODUCTION-READINESS.md). Zahteve: [PRODUCTION-REQUIREMENTS.md](PRODUCTION-REQUIREMENTS.md).

## Trenutno stanje in vrstni red

| Cilj | Status (2026-12-26) | Kaj manjka |
|---|---|---|
| global 93 | Izvedeno; zgodovinski verification passed | Aktualna ponovna verifikacija provider transporta/ranking pogodbe in migracijskega ledgerja |
| global 94 | Implementirano delno; NI verified complete | Končni verification manjka; 6/6 UAT pending |
| global 94.1 | Implementacija prisotna (`94.1-VERIFICATION.md`: 7/8 + `78f0784` `BE-01`/`BE-02` + `5c715e4` `BE-08`/`BE-15`) | CMR brskalniški A→B UAT, Quick Assign ročni UAT in live provider sandbox dostava |
| global 95–97 | Ohranjeno; deloma že prisotna koda, brez fazne verifikacije | Reconcile pred implementacijo; napredna avtomatizacija ni predpogoj ročnemu operativnemu GA |
| `97.1`–`97.10`, `97.14` | Implementirani (`97.1`–`97.10` + `97.14`); `97.10` verificiran z live `gemini-3.8-flash` & Ollama (`ff7bea1`, `b787b23`); `human_needed` | Človeški UAT sprejem po fazah (`110A` prave Excel datoteke za `97.10`/`97.8`/`97.9`/`97.14`; podrobni UAT za `97.2`–`97.7`) |
| `97.11` | 01–08 implementirani, 09 sintetični E2E uspešen; `human_needed` | Dejanski SŽ MSG/TXT viri, šifranti enot ter izvirne CIM/CUV/eTL predloge in operaterski sprejem (`97.11-09`) |
| `WS-01`..`05` | `WS-01` 4/4 izveden (`human_needed`); `WS-02..05` delno v `97.10`/`261225-aiw` | Formalna `WS-01` autosave browser UAT & `106` konsolidacija |
| `98` | Jedro vlog/capability matrike & token revocation implementirani (`103`/`104` v `78f0784`/`7c901be`, UI guards v `b787b23`) | `98-02` preseti, `98-03` view switcher, `98-04` dostava verifikacijske/reset pošte |
| `101` | Driver PWA (`105_driver_pwa_tasks.sql`, `/api/v1/driver/*`, `manifest`, `sw.js` `v2`, IndexedDB queue, `/w/[slug]/driver`) implementiran & E2E verificiran | Val 4 fizični telefon in nativni NVDA/VoiceOver (`107`) |
| `102` | Lokalni tenant-scoped CMR + `sw.js` logout purge + POD upload; `CmrWorkspace` mobilni/SL popravki (`5c715e4`) | Strežniška CMR zgodovina & skupinski dokumentni življenjski cikel (`DOC-01`) |
| `103` | `BE-11`/`BE-12` atomarno fakturiranje & števci (`104`/`7c901be`) + `BE-08` load-level credit (`5c715e4`) implementirani | `FIN-02` potrditev politike rezervacije aktivne izpostavljenosti & `autoDraftInvoice` retry vrsta |
| `104` | Omejeni SPOT kalkulator (`104-01/02`) + `IO-06` varna degradacija (`5c715e4`) | Zunanje carrier/exchange/Outlook/telematics integracije (`INT-01..03`) |
| `107` | Avtomatizirani a11y/mobile/SL-i18n/UI popravki opravljeni (`78f0784`, `420c9a7`, `b787b23`, `5c715e4`, `test-a11y-mobile.mjs` 20/20); Val 2 restyle v teku | Val 4 fizični telefon in nativni NVDA/VoiceOver |
| `108` | `SAFE-06` **0** npm audit ranljivosti (`b787b23`), 957 API + 841 Web + 4/4 migracije + ESLint `0` | Opazovanje hosted CI & širša real-DB concurrency/performance verifikacija |
| `109` | Production Docker (`node:20-alpine`), `api_uploads` trajnost (`IO-05`), `INSTALL_ENV_FILE`, `test-backup-restore.mjs` opravljeni | Staging zgodovinska nadgradnja, centralni logi/metrike/alerti & runbook |
| `99`/`100`/`105`/`110`/`111` | `97.9` ozka avtomatizacija + `110A` avtomatizirani E2E skript (`7/7`) | Človeški `110A`/`110B` sprejem, `99`/`100`/`105` operativni zaključek, `111` GA |

**Izvajanje (novi vrstni red, številke ostanejo stabilne):**

1. `97.10 + workspace / 01–05 + koordinacija 106`: Vectra AI projektne strani, ročno urejanje, save/reopen, relevanten performance/undo/provider zaključek.
2. `97.8` & `97.14`: izpopolni obstoječi mini-program tok s pravo nalogo/providerjem; brez drugega gradnika.
3. `97.9 + pilotni 105`: ena uporabna avtomatizacija in njena trajnost/retry → `110A` workspace pilot (čaka človeški UAT s pravimi Excel datotekami).
4. `94.1 + relevantni 98 → 97.11/100 + 97.3/97.4/99 → SPOT del 104 → 102 + 101`: varen špediter/dispečer/driver-PWA tok → `110B` operativni pilot. Pravice/dokumenti/recovery se izvajajo pred funkcijo, ki jih potrebuje.
5. `101.1`: Vectra Delivery (P2); širši 103–109 in `111` GA po obsegu dejanske izdaje. LTL/yard/skladišča/napredni waterfall/rail/ostalo kasneje.

**Prvi pilot pomeni:** uporabnik s pravimi podatki in AI providerjem pripravi projektno stran, jo ročno uredi/shrani/ponovno odpre, zažene uporaben mini program in preveri rezultat ozke avtomatizacije. Tenant isolation, ohranitev podatkov in osnovni recovery za vključene poti so obvezni. **Javni GA** ima ločen širši gate; število summaryjev ali ocena produktne vrednosti »90 %« ni odstotek preverjene implementacije.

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

**Status:** `human_needed` — 7/7 execution summaries + `94.1-VERIFICATION.md` (7/8 automated truths) + subsequent `78f0784` (`BE-01`/`BE-02` session revocation & tenant admin isolation) and `5c715e4` (`BE-08`/`BE-15`). Remaining open gates: CMR browser A→B switch UAT, Quick Assign manual UAT, and live provider delivery.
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

Vir resnice za videz: `docs/design/redesign-2026-10/Vectra.dc.html` (prototip "Complete program redesign brief"). Odločitve: light 1:1 + dark iz tokenov; i18n sloj zdaj vključuje `en` in `sl` (`5c715e4`); CRM drawer + "Open full page"; aktivni Val 2 restyle v teku. Po zaključku je treba revidirati `98-UI-SPEC.md` in WS-01 `01-UI-SPEC.md` na novi dizajn.

### Phase 97.14: AI Authored Multi-page Data Applications (INSERTED)

**Goal:** Vectra's own AI authors multi-page data applications with real Excel inputs, bounded calculations, independent Excel/email outputs and durable execution restoration.
**Requirements**: MVP-PROG-01 (capability extension; broader acceptance remains open)
**Depends on:** Phase 97
**Plans:** 4 plans
**Status:** `human_needed` — 4/4 plans implemented and verified on real-provider browser path (`97.14-VERIFICATION.md`). Wider reference variants and operator acceptance remain open.

Plans:
- [x] 97.14-01-PLAN.md — Declarative calculations, aggregation and active-source selection
- [x] 97.14-02-PLAN.md — Shared pages, styled workbook outputs and exact email drafts
- [x] 97.14-03-PLAN.md — Scoped draft/final execution snapshots and explicit restore
- [x] 97.14-04-PLAN.md — AI contracts and real-provider browser acceptance

### Phase 97.1: UI Redesign: Design foundation (tokens, Geist, @vectra/ui vx primitives, i18n layer, prototype reference) (INSERTED)

**Goal:** Tokeni iz prototipa (ink #0E1726, canvas #F5F6F8, ws akcenti oklch 245/295/40, status ST, risk g/a/r), Geist + Geist Mono, keyframes vx*, primitivi v `packages/ui/src/vx/`, i18n sloj (`en` + `sl` od `5c715e4`), assets in referenca prototipa v repo; dark varianta iz tokenov.
**Requirements**: VX-TOK, VX-TW, VX-FONT, VX-MOTION, VX-PRIM, VX-I18N, VX-A11Y, VX-DARK, VX-REF, VX-GAL, VX-GUARD (working IDs from 97.1-RESEARCH.md)
**Depends on:** Phase 94.1
**Plans:** 15/15 planov izvedenih (`97.1-15-SUMMARY.md` ima `status: checkpoint-pending` za človeški review)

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
- [x] 97.1-15-PLAN.md — TOKEN-AUDIT reconciliation, VX-REF smoke, final gates incl. production /dev/vx 404 (`checkpoint-pending` human review)

### Phase 97.2: UI Redesign: App shell, Auth, Launch and Cmd-K palette (workspace kind + list API) (INSERTED)

**Goal:** Nov AppShell s tremi layouti po `workspace.kind` (Dispatcher rail / Spedition topbar / Delivery dock), header (ws switcher, search, bell, avatar), Launch, Auth split-screen, Cmd-K palette in bližnjice. Backend: `workspaces.kind`, per-workspace modules, `GET /workspaces`.
**Requirements**: SHELL-01, SHELL-02, SHELL-03, SHELL-04, SHELL-05, SHELL-06, SHELL-07, SHELL-08, SHELL-09, SHELL-10
**Depends on:** Phase 97.1
**Plans:** 13/13 plans executed
**Status:** `human_needed` — 13/13 plans executed; quick-glance UAT confirmed 2026-10-13, while detailed UAT (`Alt+1..7`, Spedition tabs, Delivery dock, light theme, auth wordmark, legacy redirects) in `97.2-VERIFICATION.md` remains partial. Launch mobile overflow, `navModel.ts` links, and `/w/[slug]` root redirect hardened in `5c715e4`.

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
- [x] 97.2-13-PLAN.md — Requirements/validation docs, dev gallery, full automated gate and manual UAT (detailed UAT partial)

### Phase 97.3: UI Redesign: Dispatch Today (KPIs, load queue, needs attention, LTL card, tender funnel) (INSERTED)

**Scope override 2026-10-19 (P1):** load queue, pravi KPI/statusi, varna ročna dodelitev in exceptions. Odloženi `"Review LTL"` (`ConsolidationHubDrawer`) je odstranjen iz `DispatchToday.tsx` v `5c715e4`; napredni tender funnel ni odvisnost prvega pilota.

**Goal:** Today zaslon: KPI tiles, Load queue (J/K/A/Enter), Needs attention, Tender funnel. Backend: agregacija `GET /fleet/dispatch/today`, projekcija obstoječega `assertLoadCredit()` guarda.
**Requirements**: `DISP-01`..`DISP-03` (UI slice), `SAFE-03` (credit projection)
**Depends on:** Phase 97.2
**Plans:** 4/4 plans executed
**Status:** `human_needed` — implemented & verified in `97.3-VERIFICATION.md` (`fleet.today.test` + `DispatchToday.test.tsx`, kasneje dopolnjeno s `261223-j6l`, `test-uat-full.mjs` 10/10, in odstranitvijo `"Review LTL"` v `5c715e4`). Ročni brskalniški UAT v realnem dispatcher workspaceu (`97.3-HUMAN-UAT.md`) ostaja odprt.

Plans:
- [x] 97.3-01-PLAN.md — Dispatch Today API read boundary (`GET /fleet/dispatch/today`) and shared credit guard projection
- [x] 97.3-02-PLAN.md — DispatchToday UI queue, KPIs, keyboard shortcuts (`J`/`K`/`A`/`Enter`), and Needs attention
- [x] 97.3-03-PLAN.md — Quick Assign load identity, credit block presentation, and `DispatchToday` regression suite
- [x] 97.3-04-PLAN.md — Verification & human UAT handoff

### Phase 97.4: UI Redesign: Control tower map (live loads, load detail, credit block, LTL match) (INSERTED)

**Scope override 2026-10-19 (P1):** uporaben dispatch/load detail in vidni razlog obstoječega backend 403. LTL/konsolidacija ostaneta Coming soon.

**Goal:** Control tower z Leaflet mapo, Live loads panel s filtri, load detail (timeline, capacity, credit block, exception akcije). Credit block le prikazuje obstoječi 403 — brez druge enforcement poti.
**Requirements**: `DISP-01`..`DISP-03`, `SAFE-03` (tower surface)
**Depends on:** Phase 97.3
**Plans:** 3/3 plans executed
**Status:** `human_needed` — implemented & verified in `97.4-VERIFICATION.md` (`fleet.tower.test.ts` 6/6, `ControlTowerMap` 4/4, `waterfall.service.ts` fix `8b505ce`, `SafeMapContainer` Leaflet StrictMode fix `bb72ad2`, `test-spot-tower-real.mjs`, in odstranitev `/tower` iz `ROADMAP_PATHS` v `5c715e4`). Brskalniški UAT z dispečerjem (`97.4-HUMAN-UAT.md`) ostaja odprt.

Plans:
- [x] 97.4-01-PLAN.md — Tenant-safe Tower read model (`GET /fleet/dispatch/tower`) and truthfulness/credit projection
- [x] 97.4-02-PLAN.md — Map-first Control Tower UI, Live loads panel, and LoadDetailDrawer
- [x] 97.4-03-PLAN.md — Control Tower route integration (`/w/[slug]/tower`) and regression evidence

### Phase 97.5: UI Redesign: CRM clients list and risk drawer (DSO, last email, open loads, emails fix) (INSERTED)

**Goal:** CRM seznam + statistike + filtri + drawer s semaforjem (Overview/Emails/Loads) + "Open full page" (`/clients/[id]`, nov zavihek); Excel import reuse. Backend: DSO, last_email_at, open_loads, risk_tier g/a/r, popravek emails evidence, client loads endpoint.
**Requirements**: `CRM-01` (UI/API slice)
**Depends on:** Phase 97.2
**Plans:** 4/4 plans executed
**Status:** `human_needed` — implemented & verified in `97.5-VERIFICATION.md` (ter razširjeno v `261223-jh4`, `8b505ce`, in `BE-21`/`BE-22` v `5c715e4`). Brskalniški sprejem (`97.5-HUMAN-UAT.md`) ostaja odprt.

Plans:
- [x] 97.5-01-PLAN.md — CRM client list/dashboard, risk tier & email/load evidence API
- [x] 97.5-02-PLAN.md — `ClientsWorkspace` list, risk drawer & `/w/[slug]/clients/[clientId]` detail page
- [x] 97.5-03-PLAN.md — Scoped Excel import with row tracking & duplicate VAT skip
- [x] 97.5-04-PLAN.md — `record.read` enforcement, drawer/page parity & verification

### Phase 97.6: UI Redesign: Fleet vehicles and drivers (telematics merge, health) (INSERTED)

**Goal:** My Fleet: Vehicles (fuel/health/DTC/service) in Drivers (drive time, score) iz merge `/fleet/vehicles` + telematike; izpeljan health %.
**Requirements**: `UX-01`, `INT-03` (truthful state boundary)
**Depends on:** Phase 97.2
**Plans:** 4/4 plans executed
**Status:** `human_needed` — implemented and verified (`97.6-VERIFICATION.md`: 32/32 automated must-haves verified; dopolnjeno v `bb72ad2`). Browser UAT (`97.6-HUMAN-UAT.md`) remains pending.

Plans:
- [x] 97.6-01-PLAN.md — Authoritative tenant-scoped persisted Fleet Overview and deterministic vehicle health
- [x] 97.6-02-PLAN.md — Typed Workspaces overview query, refresh, and truthful data-state presentation model
- [x] 97.6-03-PLAN.md — Responsive Vehicles/Drivers surface and scoped detail/add integration
- [x] 97.6-04-PLAN.md — Freshness boundary hardening and verification

### Phase 97.7: UI Redesign: Settings (General, Modules, Team invites and roles, Integrations) (INSERTED)

**Goal:** Settings tabs General/Modules/Team/Integrations/AI. Backend: locale/currency, per-workspace module toggle, email invite flow; vloge usklajene s fazo 98 permissions.
**Requirements**: `ROLE-02` (partial), `UX-01` (`sl` i18n switch)
**Depends on:** Phase 97.2
**Plans:** 2/2 plans executed (`SettingsWorkspace` WAI-ARIA tablist v `b787b23` + live `sl`/`en` switch v `5c715e4`)
**Status:** `human_needed` — executed; final verification and browser/provider acceptance outstanding.

Plans:
- [x] 97.7-01-PLAN.md — Settings and invitation backend
- [x] 97.7-02-PLAN.md — Settings workspace and invite redemption

### Phase 97.8: UI Redesign: Programs AI chat builder (INSERTED)

**Goal:** Programs start + chat build view (preview/code, desktop/mobile, izbira bloka) nad obstoječim MiniProgramBuilder runtime + aiPatch.
**Requirements**: `MVP-PROG-01`
**Depends on:** Phase 97.2
**Plans:** 2 plans (2/2 accepted; browser follow-ups recorded)
**Status:** `human_needed` — checkpoint approved 2026-10-18 + lookup/97.14 E2E verified (`261024-lmm`, `97.14-VERIFICATION.md`, `test-workspace-pilot.mjs`); remaining real-data operator UAT in `97.8-VALIDATION.md`.

Plans:
- [x] 97.8-01-PLAN.md — Workspace-scoped Programs launcher and explicit persisted creation
- [x] 97.8-02-PLAN.md — Chat/review workbench over the existing AI patch and draft lifecycle

### Phase 97.9: UI Redesign: Automations step builder (extended triggers, logic, actions, on-off) (INSERTED)

**Goal (P1, 2026-10-19):** Ena uporabna projekt/program avtomatizacija od sprožilca do trajnega rezultata in run loga. Uporabi obstoječi persisted runtime; test run, on/off, failure/retry in dovoljenja so del reza. Schedule/EDI 214, filter/delay/paths in celoten katalog akcij so kasnejše razširitve.
**Requirements**: `MVP-AUTO-01`
**Depends on:** Phase 97.2
**Plans:** 3/3 plans executed
**Status:** `human_needed` — implemented & verified (`97.9-VERIFICATION.md`: `workflows` 6/6, `133/133` web; dopolnjeno v `5c715e4` z `BE-18` v `workflows.service.ts` in varovalko za `action.program.run`). Real customer-file pilot and browser account-switch UAT remain open.

Plans:
- [x] 97.9-01-PLAN.md — Durable manual program workflow API (`program-runs` & frozen snapshots)
- [x] 97.9-02-PLAN.md — Program action (`action.program.run`) and explicit browser execution/resume
- [x] 97.9-03-PLAN.md — Integration evidence and bounded acceptance

### Phase 97.10: Vectra AI project pages and editable Notion-style projects (P1 — FIRST)

**Goal:** Uporabnik v projektu opiše želeno stran; Vectra AI uporabi dovoljeni kontekst strani/projekta, pripravi validiran predlog in ga po sprejemu shrani v pravi projekt. Uporabnik stran normalno ročno ureja na obstoječem canvasu.
**Requirements**: `MVP-AI-01..03`; obstoječi STAB/CANVAS/AI kriteriji.
**Depends on:** Phase 97.2
**Coordination:** workspace-notion-ai-rework / 01–05 in 106; ne podvajaj 97.8 ali canvas engine-a.
**Plans:** 3/3 plans implemented + `261225-aiw` multi-turn upgrade + live Gemini/Ollama E2E
**Status:** `human_needed` — 3/3 plans implemented, multi-turn AI workflow + `crm-clients` + save/recovery + real Ollama (`qwen3:4b`, `gemma4:e2b`) and live `gemini-3.8-flash` authenticated browser E2E (`261225-aiw`, `ff7bea1`) + Pilot `110A` script (`test-workspace-pilot.mjs` 7/7 in `b787b23`) + `UX-06` dashboard actions (`5c715e4`) all pass. Human Pilot `110A` acceptance with real business spreadsheets remains open.

Plans:
- [x] 97.10-01-PLAN.md — Shared typed review and bounded page adapter
- [x] 97.10-02-PLAN.md — Existing canvas/history/save integration and scoped recovery
- [x] 97.10-03-PLAN.md — Slash-to-filled-block intent and honest mini-program spaces

### Phase 97.11: UI Redesign: Spedition pipeline (modes, stages, required documents) (INSERTED)

**Scope clarification 2026-10-25:** Splošni AI graditelj custom operativnih avtomatizacij po uporabnikovem celotnem procesu in priponkah (Base44/Lovable interakcija). SŽ email/TXT, avtomobili na vagonih, šifrant tež po tipu in CIM/CUV/eTL so prvi primer. Kontekst: `phases/97.11-.../97.11-CONTEXT.md`.

**Goal (updated 2026-10-25):** Uporabnik opiše proces in doda priponke; AI razjasni neznanke ter sestavi custom avtomatiziran workflow, podatkovne povezave in uporabne views/dashboard.
**Requirements**: User-confirmed D-01..12 in 97.11-CONTEXT.md
**Depends on:** Phase 97.2
**Plans:** 9 total: 01–08 implemented; 09 automated/synthetic proof passed, blocking actual-process human checkpoint remains (`/pipeline` odstranjen iz `ROADMAP_PATHS` v `5c715e4`).
**Status:** `human_needed` — incoming adapters, durable publication/correlation, supported original-template adapters and connected review/results UI implemented & verified on isolated fixtures/browser (`97.11-VERIFICATION.md`). Actual SŽ MSG/TXT source setup, labeled unit/weight rules, original CIM/CUV/eTL templates, and operator acceptance remain open (`97.11-09`).

Plans:
- [x] 97.11-01-PLAN.md — Typed AI discovery, bounded repair, private persistent proposals and revision acceptance
- [x] 97.11-02-PLAN.md — Shared calculation helpers, manual server execution and immutable/idempotent run history
- [x] 97.11-03-PLAN.md — Process workspace, source uploads, connected views and exports
- [x] 97.11-04-PLAN.md — Versioned mappings, private PostgreSQL originals and maintained catalogs pinned in run snapshots
- [x] 97.11-05-PLAN.md — Incoming Outlook and configured server-mounted MSG folder adapters
- [x] 97.11-06-PLAN.md — Published unattended execution, multi-input correlation and durable recovery
- [x] 97.11-07-PLAN.md — Original-template inspection, confirmed field maps and private artifacts
- [x] 97.11-08-PLAN.md — AI readiness, setup/publish UI, connected views and output completion
- [ ] 97.11-09-PLAN.md — Isolated end-to-end recovery, browser/provider and actual-process acceptance (synthetic E2E passed; real SŽ/CIM/CUV/eTL human checkpoint open)

### Phase 97.12: UI Redesign: Rail terminal (trains, wagons, AI intent, rules, CIM-CUV docs) (INSERTED)

**Priority override 2026-10-19 / 2026-10-25:** kasneje; ni predpogoj 110A/110B. Ožji rez avtomobilov na vagonih in CIM/CUV/eTL predlog je vključen v 97.11; celotni terminal in yard ostaneta deferred.
**Goal:** Rail terminal: vlaki, consist vagonov, AI intent + potrditev, rules (learned/draft), CIM/CUV/CIT obrazci.
**Requirements**: TBD (deferred)
**Depends on:** Phase 97.11
**Plans:** 0 plans

Plans:
- [ ] TBD (deferred)

### Phase 97.13: UI Redesign: Delivery roadmap preview, Microsoft SSO login and global search (INSERTED)

**Priority override 2026-10-19:** Delivery preview P2 po osnovnem driver PWA; SSO/search samo ob konkretni potrebi aktivnega pilota.
**Goal:** Delivery day planner kot "Roadmap preview" (lanes, stops, POD), Microsoft SSO prijava (Entra OIDC), `GET /search` za Cmd-K.
**Requirements**: TBD
**Depends on:** Phase 97.2
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 97.13 to break down)

## Produkcijska priprava v16.0

Spodnje faze odražajo dejansko stanje izvedenih varnostnih, vlogo-osnovnih, PWA, finančnih, a11y, regresijskih in ops rezov do `5c715e4` (2026-12-26) ter preostale odprte produkcijske/človeške gates.

## Phase 98: Persona Workspaces, Onboarding & Permissions

**Status (2026-12-26):** Delno izvedeno — jedro vlog, strežniška capability matrika (`BE-03`), preklic sej (`BE-02` / `103_user_token_revocation.sql`, `104_business_roles_and_invoice_sequences.sql` v `78f0784`/`7c901be`), in UI role guards (`InvoicesBlock`, `CrmClientsBlock` v `b787b23`) so implementirani in verificirani. Odprto: `98-02` (tip podjetja/preseti), `98-03` (shranjeni preklopnik dovoljenih pogledov), in `98-04` (dostava verifikacijske in ponastavitvene pošte prek providerja v `authController.ts`).
**Goal:** Ločiti tip podjetja, operativni pogled in pravice. Ena skupna platforma, jasni pogledi dispečer/logist/Delivery.
**Requirements:** `ROLE-01..04`, fine-grained `SAFE-01`.
**Depends on:** 94.1.
**Plans:**
**Wave 1**

- [x] 98-01-PLAN.md — Dodeljene vloge, token revocation (`103`/`104`) in strežniška matrika pravic (`78f0784`, `7c901be`, `b787b23`)

**Wave 2** *(open)*

- [ ] 98-02-PLAN.md — Tip podjetja, preseti in začetna nastavitev

**Wave 3** *(open)*

- [ ] 98-03-PLAN.md — Shranjeni dovoljeni pogled in skupna navigacija
- [ ] 98-04-PLAN.md — Dostava verifikacijske in ponastavitvene pošte (transakcijski email provider)

## Phase 99: Dispatcher Operational Vertical Slice

**Goal:** Dokončati zanesljiv tok load → razpored → izvedba → exception → completed.
**Requirements:** `DISP-01..03`.
**Depends on:** 98.
**Status:** Delno podprto prek `97.3`/`97.4`/`94.1`/`5c715e4` (`BE-08`, `BE-15`, `DispatchToday`, `ControlTower`); celotna faza (`BE-14` locki, `DISP-01..03` končna verifikacija) ostaja odprta.

## Phase 100: Logistics Workspace, CRM & Order Handoff

**Goal:** Logist iz naročila in prilog pripravi preverjeno pošiljko ter jo preda dispečerju; vključuje Marketplace quote/acceptance snapshot in persisted `My Active Bids`.
**Requirements:** `LOG-01`, `CRM-01`.
**Depends on:** 98, osnovni load contract iz 99.
**Status:** Delno podprto (`97.5` CRM & email/load evidence, `97.11` intake/process, `5c715e4` `BE-21`/`BE-22`/`UX-09` persisted `My Active Bids`); Marketplace quote/commission producer, real Outlook sync, in `LOG-01` order→dispatch handoff ostajajo odprti.

## Phase 101: Driver-first PWA MVP (P1)

**Status (2026-12-26):** Implementirano in E2E verificirano (`720dbb3`, `b787b23`, `5c715e4`): `105_driver_pwa_tasks.sql`, `/api/v1/driver/*` idempotentne stop tranzicije in magic-byte POD upload, `manifest.webmanifest`, `sw.js` (`v2`, network-first static, logout cache purge), tenant+user IndexedDB offline queue, `/w/[slug]/driver` mobile-first Vx UI z `useDialogFocusTrap`, in `scripts/test-driver-pwa-e2e.mjs` (9/9). Odprt ostaja Val 4 preizkus na fizičnem telefonu (`107`).
**Goal:** Namestljiva PWA najprej za voznika na terenu, njegove dodeljene naloge, status in dokumente/POD.
**Requirements:** `MVP-PWA-01`, driver del `DEL-01..02`.
**Depends on:** 98, 99, 102 (za skupinski dokumentni arhiv ostaja odprt `102`).

## Phase 101.1: Vectra Delivery operator workspace (P2)

**Goal:** Širši Delivery operaterski day planner, naročila/ture/postanki in last-mile izvedba; ponovno uporabi driver PWA 101.
**Depends on:** 101, 102; po prvem workspace pilotu in P1 operativnem rezu.
**Requirements:** operaterski del DEL-01/02; podrobnejši Delivery obseg potrditi ob spec.

## Phase 102: Shared CMR, POD & Document Lifecycle

**Status (2026-12-26):** Lokalna tenant-scoped CMR izolacija (`94.1-05`), POD upload/povezava (`101`) ter CMR mobilni/SL popravki (`5c715e4`) so implementirani; **strežniška CMR zgodovina, skupinski arhiv in med-napravni življenjski cikel (`DOC-01`) ostajajo odprti**.
**Goal:** Povezati lokalni generator dokumentov s trajnim, varnim operativnim arhivom.
**Requirements:** `DOC-01`, dokončanje `SAFE-05`.
**Depends on:** 98, load/shipment identity iz 99.

## Phase 103: Financial Integrity, Credit Policy & Settlements

**Status (2026-12-26):** Delno izvedeno — `BE-11` atomarni `approveInvoice` / `markPaid` / `adjustBalance` / `insertDurableEvent` in `BE-12` atomarni števci `invoice_number_counters` ter `invoices_company_pod_request_uniq` so implementirani in testirani (`104_business_roles_and_invoice_sequences.sql`, `7c901be`), `BE-08` load-level aggregation pošiljk pa je popravljen v `5c715e4`. Odprto: `FIN-02` potrditev politike rezervacije aktivnih tovorov (`BE-05`), trajna retry vrsta ob napaki `autoDraftInvoice`, in verifikacija poravnav.
**Goal:** Kreditni semafor in finančni zapisi imajo eno konsistentno poslovno resnico.
**Requirements:** `FIN-01..02`, finančni `SAFE-03`.
**Depends on:** 94.1, 99, 100, POD contract iz 102.

## Phase 104: Real Integrations & Matching Contract

**Priority override 2026-10-19:** Najprej SPOT kalkulator (`MVP-SPOT-01`). Matching/LTL contract je deferred in ne blokira SPOT izračuna ali 110A.

**Status (2026-12-26):** Omejeni SPOT kalkulatorski rez (`104-01`, `104-02`) je implementiran in verificiran (28 API + 24 web testov + `test-spot-tower-real.mjs`), v `5c715e4` pa je dodana varna degradacija `matchingJob.ts` (`IO-06`). **Odprto:** dejanski operaterski SPOT sprejem ter vse zunanje carrier, exchange (Timocom/Transporeon), Outlook mail sync, EDI delivery/ack in live telematics integracije (`INT-01..03`).

**SPOT plans:**
- [x] 104-01-PLAN.md — Validirane dejanske predpostavke, decimalna računica, pribitek/marža in izvor podatkov
- [x] 104-02-PLAN.md — Obstoječi blok z vnosom stroškov, varnim edit/retry ter responsive prikazom

**Goal:** Vsaka vključena integracija ima preverjen realen tok in pošten status.
**Requirements:** `INT-01..03`.
**Depends on:** 94.1, 99, 100.

## Phase 105: Durable Actions, Outbox & Operational Recovery

**Pilot split 2026-10-19:** Ozki workflow run/log/error/retry del za `97.9`/`110A` je implementiran. `UX-06` dashboard Approve/Retry/Recalculate in `BE-18` v `workflows.service.ts` sta popravljena v `5c715e4`. Širše operativne poti (`BE-16` projector, `BE-17` delivery log, `BE-18` `dispatch-events.projector.ts` `LIMIT 5`, DLQ/replay, urniki) ostajajo odprte.
**Goal:** Crash/ponovitev/neuspešna povezava ne izgubijo in ne podvojijo poslovnega dejanja.
**Requirements:** `DUR-01..02`, restart del `SAFE-04`.
**Depends on:** 99, 103, 104.

## Phase 106: Workspace & AI Workstream Closure

**Goal:** Dokončati in verificirati obstoječo WS-01..05 prenovo brez ponavljanja že implementirane kode.
**Requirements:** `WS-01` in izvorni `STAB`, `PERF`, `CANVAS`, `AI`, `UX`.
**Depends on:** obstoječi 97.2/workspace save/auth temelj. (Večina tehničnih vrzeli zaprta prek `97.10` + `261225-aiw` + `b787b23`; formalni `WS-01` autosave UAT in workstream closure ostajata odprta.)

## Phase 107: Product UI/UX, Mobile & Accessibility

**Status (2026-12-26):** V teku — avtomatizirani a11y, mobilni, SL-i18n in UI popravki so implementirani in verificirani (`78f0784`, `420c9a7`, `b787b23`, `5c715e4`: odstranjeni gnezdeni `<main>`, popravljena hierarhija naslovov, WAI-ARIA tablist in `useDialogFocusTrap`, `0px` mobile overflow na Launch/CMR/Marketplace/Driver, slovenski `sl` slovar + live preklop v `SettingsWorkspace`, `UX-05` cross-app Navbar, `UX-06` project akcije, `test-a11y-mobile.mjs` 20/20); aktivni Val 2 restyle v teku. **Odprto:** Val 4 ročni preizkus na fizičnih telefonih in nativni NVDA/VoiceOver audio pregled.
**Goal:** Vsak operativni pogled je jasen in praktičen v dnevnem delu, na velikem zaslonu in telefonu.
**Requirements:** `UX-01..02`.
**Depends on:** 98–106 relevantni tokovi.

## Phase 108: Regression System, CI & Dependency Release Gate

**Status (2026-12-26):** Pomemben napredek (`108-01..03`, `261105-qo1`, `bb7cc20`, `b787b23`, `5c715e4`): **`SAFE-06` dosežen (0 npm audit ranljivosti)** brez `--force` z Next.js `16.5.3`, ESLint `9`, SheetJS `0.20.3`, BullMQ `6.9.2` in native `randomUUID`; **957/957 API**, **841/841 Web**, **4/4** migracije, 3-app ESLint (`0` errors) in 4-app produkcijski buildi uspešni. **Odprto:** opazovanje hosted GitHub Actions CI in branch protection, širša real-DB concurrency/tenant matrika in performance benchmarki (`QA-01`, del `QA-02`).

**Plans:**
- [x] 108-01-PLAN.md — All-surface frontend discovery, strict baseline repair and independent CI
- [x] 108-02-PLAN.md — API fixture/timing/teardown repair (forced-success exits removed)
- [x] 108-03-PLAN.md — Real CLI fresh/base-only/legacy-upgrade/concurrent migration checks (4/4 pass)

**Goal:** Release gate odkrije napake uporabniških tokov, pravic in infrastrukture.
**Requirements:** `SAFE-06`, `QA-01..02`.
**Depends on:** implementirani tokovi 94.1/98–107.

## Phase 109: Deployment, Migration, Backup & Operations

**Status (2026-12-26):** V teku — Docker & backup/restore vaje opravljene (`78f0784`, `7c901be`, `b787b23`): popravljeni produkcijski Dockerfile-i (`node:20-alpine`, build-time `NEXT_PUBLIC_*`), trajnost `api_uploads` volumna ob ponovnem ustvarjanju kontejnerja (`IO-05`), `INSTALL_ENV_FILE` v `install.ts`, ter `scripts/test-backup-restore.mjs` (`pg_dump`/`pg_restore` + idempotentni `migrate`). **Odprto:** staging nadgradnja starega snapshot-a, centralni logi/metrike/alerti, redakcija logov in operativni runbook/SLO.
**Goal:** Vectra se ponovljivo namesti in nadgradi ter obnovi po okvari.
**Requirements:** `OPS-01..02`.
**Depends on:** 104, 105, 108.

## Phase 110: Persona Pilot & Acceptance

**Scope override 2026-10-19:** dva sprejema: **110A workspace pilot** (`test-workspace-pilot.mjs` 7/7 avtomatizirano opravljen z live Ollama `qwen3:4b`/`gemma4:e2b`; čaka človeški sprejem s pravimi poslovnimi Excel datotekami); **110B operativni pilot** (špedicija/dispatch/SPOT/driver PWA).
**Goal:** Dokazati uporabnost in zanesljivost z reprezentativnimi operaterji.
**Requirements:** `PILOT-01`, `PILOT-CORE-01`.
**Depends on:** 110A: 97.10/97.8/ozki 97.9 ter relevantni workspace/105/107–109 deli. 110B: relevantni deli 94.1/98/99/100/101/102/104/105/107–109.

## Phase 111: Production Release Candidate & GA

**Goal:** Pripraviti dokazano izdajo in nadzorovan prehod v produkcijo.
**Requirements:** `GA-01`.
**Depends on:** 110.

## Obseg po prvi produkciji

LTL matching/konsolidacija, skladišča, yard in marketplace skladišč so Coming soon. Napredni waterfall/ranking, širše spot mreže, polni IoT/CAN/tahograf, rail, napredne kampanje in CRDT pridejo kasneje. Marketplace blokov je odstranjen iz produktnega načrta; ohranimo skupni runtime in obstoječe podatke za prompt-based authoring. Vključimo le dokazano delujoče funkcije.

## Ocena dela in način planiranja

Najprej zaključimo aktivni Val 2 restyle in izvedemo človeški `110A` sprejem s pravimi poslovnimi preglednicami (`97.10`/`97.8`/`97.9`/`97.14`) ter Val 4 fizični telefon + NVDA/VoiceOver (`107`). Za `110B` in GA sledijo `97.11-09` z resničnimi SŽ MSG/TXT viri in originalnimi CIM/CUV/eTL predlogami, `98-02..04` (preseti, preklopnik pogledov, transakcijski email provider), `102` strežniška CMR zgodovina, `103` `FIN-02` politika izpostavljenosti, `104` zunanji ponudniki ter opazovanje hosted CI (`108`) in monitoring/staging nadgradnja (`109`).
