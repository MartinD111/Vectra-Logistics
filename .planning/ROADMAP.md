# Vectra Platform — avtoritativni roadmap do produkcije

**Usklajeno:** 2026-10-08. **Release status:** ni pripravljeno za javno produkcijo.

Ta dokument ohrani v15 faze 93–97 in doda produkcijsko pripravo v16 faze 98–111. Workspace prenova uporablja ločen namespace `workspace-notion-ai-rework / 01–05`; ni ponovni začetek platforme. Pravila: [GSD-CONTINUITY.md](GSD-CONTINUITY.md). Dokazi: [produkcijski audit](audits/2026-10-08-PRODUCTION-READINESS.md). Zahteve: [PRODUCTION-REQUIREMENTS.md](PRODUCTION-REQUIREMENTS.md).

## Trenutno stanje in vrstni red

| Cilj | Status | Kaj manjka |
|---|---|---|
| global 93 | Izvedeno; zgodovinski verification passed | Aktualna ponovna verifikacija provider transporta/ranking pogodbe in migracijskega ledgerja |
| global 94 | Implementirano delno; NI verified complete | Končni verification manjka; 6/6 UAT pending; audit razkrije vrzeli pri start/accept/invariant |
| global 94.1 | Načrtovano; naslednja prioriteta | Tenant/webhook/credit/assignment varnostna osnova |
| global 95–97 | Ohranjeno; deloma že prisotna koda, brez fazne verifikacije | Reconcile pred implementacijo; napredna avtomatizacija ni predpogoj ročnemu operativnemu GA |
| WS-01 | 4/4 planov izvedenih; human_needed | Autosave browser HUMAN-UAT |
| WS-02..05 | Deloma implementirano; odprta fazna verifikacija | Primerjati obstoječo kodo in artefakte; ne ponavljati že izvedenega |
| global 98–111 | Načrtovano | Persona operativni tokovi, integracije, UX, release dokazi |

**Izvajanje:** `94.1 → 98 → 99 → 100 → 102 → 101 → 103 → 104 → 105 → 106 → 107 → 108 → 109 → 110 → 111`.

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

**Status:** Planned — execute before further operational feature rollout.
**Goal:** Zapreti potrjene varnostne in pravilnostne luknje, ki lahko razkrijejo drugega tenanta, ponaredijo dogodke ali obidejo dodelitev/kredit.
**Requirements:** `SAFE-01`, `SAFE-02`, `SAFE-03`, `SAFE-04`, `SAFE-05`, fail-closed osnova `SAFE-07`, osnovni `QA-02`.
**Success Criteria:**
1. Tenant admin ne prebere tujega workspace; demoted/deleted uporabnik izgubi veljavne pravice tudi z obstoječim tokenom.
2. Neveljaven/prazen/replayed podpis in company UUID na vseh telematics/webhook vstopih vrneta 401/403 brez DB poslovnih sprememb; tenant se določi iz preverjene connection/device vezi.
3. Quick Assign posodobi točno izbrani persisted load; manjkajoči load ID ne vrne lažnega uspeha. Vse assignment/accept poti uporabijo isti backend credit guard, tudi overdue politiko.
4. Dva sočasna waterfall starta ter accept/timeout/crash ne podvojijo aktivne ponudbe/award; load, tender in event so atomarni.
5. CMR company switch/logout ne razkrije starih lokalnih podatkov ali PDFjev; obstoječi lokalni podatki imajo varno migracijsko politiko.
6. Negativni testi z dvema pravima tenantoma in realen PostgreSQL concurrency test dokažejo zgornje kriterije. Source-string/mock testi so dopolnilo.
7. Missing/invalid capacity leg ne dovoli pretežke pošiljke ali veljavne avtomatske dodelitve; regression pokrije reproducirani Python50t primer.
8. Legacy marketplace assignment preveri tenant ownership izbranega vozila in atomarno zapiše assignment/vehicle vez; tuje vozilo ali vmesna napaka ne pustita napol dodeljenega tovora.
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

## Produkcijska priprava v16.0 (predlagan milestone, še ni izveden)

Vse faze spodaj imajo status **planned**. Pred vsakim execute nastanejo spec/context, načrt z nalogami in fazni verification kriteriji. Audit ne pomeni implementacije.

## Phase 98: Persona Workspaces, Onboarding & Permissions

**Goal:** Ločiti tip podjetja, operativni pogled in pravice. Ena skupna platforma, jasni pogledi dispečer/logist/Delivery.
**Requirements:** `ROLE-01..04`, fine-grained `SAFE-01`.
**Depends on:** 94.1.
**Deliverables:** persona/capability matrika; shranjena izbira pogleda; pravilni preseti/zbirke; server enforcement; primeren home in navigacija za vsako vlogo; cross-app linki.
**Success Criteria:** Svež tenant pride do Dispatch; driver vidi le svoje naloge; finance lahko odobri dovoljene račune, viewer ne more mutirati; direct URL/API ne obide pravic; mobile ponudi vse dovoljene ključne module. Izbira pogleda ne ustvari podvojene baze/workspace za isto podjetje.
Verify/reset mail je dejansko dostavljen prek konfiguriranega providerja; enkratni token je porabljen atomarno, password reset prekliče stare pravice in ne razkrije obstoja tujih računov.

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
**Deliverables:** order/intake queue; stranke/ponudbe/cene; uvoz z row feedback/duplicate politiko; timeline/email list; dokumenti in jasen handoff.
**Success Criteria:** API za email history vrne shranjene email zapise; failed sync se razlikuje od »ni emailov«; napaka uvoza ne prikrije uspešnih vrstic; stranka/projekt/kredit so pravilni; logist opravi tok brez sestavljanja mini programa kot predpogoja.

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
