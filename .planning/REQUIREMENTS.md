# Milestone v15.0 Requirements

**Audit2026-10-08:** Keep original waterfall scope here; production requirements are in `PRODUCTION-REQUIREMENTS.md`. Phase93 proves weight normalization/local204 generation, but its RANK-02 description differs from the Python ranking requirement here and CORE-02 does not prove carrier transmission. Phase94 lacks final VERIFICATION and has6 pending UAT. Reconcile existing spot/controltower/override code before new implementation. Checkboxes stay open until actual requirements have matching evidence; summaries alone do not close them.

## Active Requirements

### Core Tendering State Machine (CORE)
- [ ] **CORE-01**: System executes atomic offer, accept, reject, and expire state transitions for load tenders, preventing double-booking race conditions.
- [ ] **CORE-02**: System automatically transmits outbound EDI 204 Original (`00`) to the selected carrier upon entering the `offered` state.
- [ ] **CORE-03**: System processes inbound EDI 990 Rejects (`D`) and instantly cascades to the next ranked carrier, cancelling the pending timeout job.
- [ ] **CORE-04**: System automatically transmits an EDI 204 Cancellation (`01`) to a carrier if their tender times out, is force-timed-out, or is manually withdrawn.
- [ ] **CORE-05**: Dispatcher can manually force a timeout, extend a timeout (+15/30 min), or withdraw an active tender via the Control Tower UI.

### Dispatcher Ranking & Intelligence (RANK)
- [ ] **RANK-01**: Dispatcher can select a ranking profile preset (Balanced, Cost, Reliability, Speed, Custom) for a load, persisting the criteria on the load record.
- [ ] **RANK-02**: System ranks eligible carriers synchronously using the Python Matching Engine API, applying the selected ranking profile weights.
- [ ] **RANK-03**: System applies Epsilon-greedy exploration to carrier ranking to ensure new or lower-ranked carriers receive occasional evaluation volume.
- [ ] **RANK-04**: System automatically scales the Tender Response Time (TRT) timeout window dynamically based on the urgency of the scheduled pickup time (Adaptive TRT).

### Fallback & Protection (FALL)
- [ ] **FALL-01**: System auto-publishes the load to spot exchanges (Timocom/Transporeon) upon waterfall sequence exhaustion, if enabled.
- [ ] **FALL-02**: System enforces a synchronous margin semaphore gate before spot publishing, blocking the load and flagging for review if margin is unfavorable.
- [ ] **FALL-03**: System synchronously re-evaluates the client credit-risk semaphore before accepting a tender, blocking assignment if credit has deteriorated.
- [ ] **FALL-04**: System executes an automated post-exhaustion rate escalation (e.g., +5%) and re-tenders to Tier 1 carriers before proceeding to spot market fallback.
- [ ] **FALL-05**: System emits high-urgency notifications (WebSocket, audio chime, and outbox) to dispatchers for margin violations or waterfall exhaustion events.

### UI & Observability (UI)
- [ ] **UI-01**: Dispatcher can view a step-by-step visual waterfall audit timeline in the Control Tower, including carrier rank, elapsed response time, and exact EDI control numbers.
- [ ] **UI-02**: System sends an interactive Outlook email dispatch packet with cryptographically signed single-use Accept/Decline action buttons as a fallback for non-EDI carriers.

## UI Redesign: App shell (Phase 97.2)
- [ ] **SHELL-01**: `workspaces.kind` column with backfill to `dispatcher` (D-01, D-02).
- [ ] **SHELL-02**: `workspaces.enabled_modules` column seeded per kind, backfilled from the applied-preset union, and read by navigation (D-05).
- [ ] **SHELL-03**: `GET /workspaces` list plus idempotent admin-only create-on-open for Spedition; `delivery` creation is rejected (D-02, D-04).
- [ ] **SHELL-04**: AppShell with Dispatcher rail, Spedition topbar and Delivery dock, mobile dock with More sheet, shared header and `data-ws` accent (D-06, D-07, D-10).
- [ ] **SHELL-05**: `/w/[slug]` route tree, slug resolution and flat-path redirects preserving deep links and query (D-03, D-09).
- [ ] **SHELL-06**: Launch screen at `/` (D-12, D-02, D-03).
- [ ] **SHELL-07**: Auth split-screen over the existing flows with disabled SSO (D-11).
- [ ] **SHELL-08**: Cmd-K palette: navigation, switch workspace, actions and a reserved entity slot (D-13).
- [ ] **SHELL-09**: Shortcuts Mod+K, Alt+1..n, 1/2/3 on Launch and Esc; typing-safe (D-14).
- [ ] **SHELL-10**: shell/auth/launch i18n namespaces, brand assets, and token/primitive deltas from UI-SPEC.

## Future Requirements
*(None explicitly deferred for this milestone)*

## Out of Scope
- **Simultaneous Broadcast to Contract Carriers**: Ruins carrier trust; broadcast is strictly reserved for the external Spot Market.
- **Unconstrained Spot Market Dumping**: Automated spot publishing without dynamic margin validation is strictly prohibited to prevent financial losses.
- **Black-Box Ranking UI**: Dispatchers must always be able to view explainable sub-score breakdowns (Cost, On-Time, Acceptance) for carrier selection.

## Traceability
- **Phase 93**: `RANK-01`, `RANK-02`, `CORE-02`
- **Phase 94**: `CORE-01`, `CORE-03`, `CORE-04`
- **Phase 95**: `RANK-03`, `RANK-04`, `FALL-03`, `FALL-04`
- **Phase 96**: `FALL-01`, `FALL-02`, `FALL-05`, `UI-02`
- **Phase 97**: `CORE-05`, `UI-01`
- **Phase 97.2**: `SHELL-01`..`SHELL-10`

---

## Production readiness register — audit snapshot 2026-10-08

GSD root init resolves this file. The following entries mirror PRODUCTION-REQUIREMENTS.md so global phase planning can read SAFE/ROLE/etc directly. Keep both in sync when a requirement changes; original v15 requirements above remain intact.

# Produkcijske zahteve: Vectra Platform v16.0

Datum: 2026-10-08. Vse spodnje zahteve so odprte. To je spremljevalni register k obstoječim v15 in WS zahtevam; zgodovinski register se ne nadomesti.

## Varnost in pravilnost

- [ ] **SAFE-01** — Tenant administrator ne more brati/pisati drugega podjetja; preklic članstva/pravic velja tudi za že izdane seje in socket.
- [ ] **SAFE-02** — Vsi javni webhooki preverijo pravo skrivnost/podpis, vezavo na tenant/device/connection ter replay; company UUID in prisotnost headerja nikoli nista avtentikacija.
- [ ] **SAFE-03** — Vse poti dodelitve (drawer, quick Assign, records, action, LTL, tender accept, EDI in legacy marketplace) upoštevajo avtoritativno poslovno politiko; kjer so povezane s CRM uporabljajo obstoječi backend kreditni guard. UI prikazuje isti razlog blokade in nikoli lažnega uspeha; izbrani vehicle/driver pripada dovoljenemu tenant-u in assignment/relationship zapis je atomaren.
- [ ] **SAFE-04** — Sočasni start/accept/expire ne ustvarijo več aktivnih ponudb ali dodelitev; tender/load/event zapis je konsistenten ob crash/retry.
- [ ] **SAFE-05** — CMR lokalni podatki, PDFji in cache so izolirani po podjetju/seji; sprememba uporabnika ne pokaže prejšnjih dokumentov.
- [ ] **SAFE-06** — Prijavljene dependency ranljivosti dobijo preverjeno odpravo ali dokumentirano analizo dosegljivosti; nobena dosegljiva critical/high luknja ne ostane za izdajo. Ohraniti Excel vedenje/podatke; brez slepega `audit fix --force`.
- [ ] **SAFE-07** — Manjkajoča/invalid capacity, geometrija ali relation ne postane optimistična veljavna dodelitev; matching/LTL preveri podatke in omejitve pred zapisom.

## Produkt in uporabniki

- [ ] **ROLE-01** — Ločeni operativni pogledi dispečer/logist/Delivery, shranjena izbira in jasna aktivna persona; tip podjetja je ločen od uporabnikove vloge.
- [ ] **ROLE-02** — API capability matrika za owner/admin/dispatcher/logist/delivery operator/driver/finance/viewer; rola v prikaznem naslovu ne nadomesti pravic.
- [ ] **ROLE-03** — Svež tenant dobi primerne zbirke, presete, navigacijo in onboarding; tudi na mobile so dosegljivi Dispatch, CRM, Fleet in Documents.
- [ ] **ROLE-04** — Verify/reset email dejansko doseže providerja; token consumption/password sprememba sta atomarna, ponovitev ne uspe in stare seje po resetu izgubijo pravice.
- [ ] **DISP-01** — Iz pravega naročila/pošiljke nastane load, veljaven voznik/vozilo/prevoznik in razpored; osvežitev ohrani vse spremembe.
- [ ] **DISP-02** — Attach/detach/LTL/reorder/reassign so transakcijski in idempotentni, ne kradejo pošiljk drugim loadom, upoštevajo kapaciteto in manual override.
- [ ] **DISP-03** — Statusi/izjeme/audit/notifikacije so sledljivi od draft do completed; dejanja napake pokažejo in omogočijo varno ponovitev.
- [ ] **LOG-01** — Logist upravlja naročila, stranke, uvoz, ponudbo/ceno, pošiljke, dokumente in predajo dispečerju brez urejanja infrastrukturnega canvasa za vsako opravilo.
- [ ] **CRM-01** — Kartica stranke vsebuje pravilne kontaktne/projektne podatke, zgodovino emailov/računov in avtoritativni kreditni razlog; import podpira preview, duplicate politiko in delne napake.
- [ ] **DEL-01** — Delivery operater upravlja naročila, ture, postanke, voznike in izjeme; voznik vidi samo svoje naloge. Predpostavka: zadnji kilometer; potrditi ob spec faze 101.
- [ ] **DEL-02** — Mobilni driver tok podpira prevzem/dostavo/neuspelo dostavo in POD foto/podpis/čas; offline/retry ne podvoji postankov/dokazil.
- [ ] **DOC-01** — CMR/POD/attachments imajo tenant/load/shipment povezavo, dostop, trajno hrambo, zgodovino in ponovno uporabo; lokalni generator sam ne pomeni skupinskega arhiva.
- [ ] **FIN-01** — Invoice approve/pay, balance in audit so atomarni; številčenje je varno pri concurrency; neuspešna samodejna faktura ni tiho izgubljena.
- [ ] **FIN-02** — Dogovorjena kreditna politika razlikuje limit, zapadlost in rezervirano izpostavljenost; potrjena semantika velja na vseh poteh, brez drugega enforcement sistema.

## Integracije, zanesljivost in izkušnja

- [ ] **INT-01** — Matching queue in Python imata usklajen endpoint/schema/timeouts, prisotno DB shemo in end-to-end dokaz iz API v rezultat; približna razdalja je jasno označena.
- [ ] **INT-02** — Outlook sync/refresh in email history delujeta z realnim testnim računom; EDI/spot ponudnik ima dokaz dostave/ack/preklica, ne samo generiranja payloadov.
- [ ] **INT-03** — Telematika kaže verified/live/demo/stale/unavailable; realen provider je preverjen; demo/fiksne koordinate ne sprožajo live odločitev.
- [ ] **DUR-01** — En outbox claim/publish/retry tok, idempotentni prejemniki, DLQ/recovery; crash in queue loss ne izgubita niti ne podvojita poslovnega dejanja.
- [ ] **DUR-02** — Avtomatizacije in dashboard Approve/Retry/Resolve/Recalculate dejansko izvedejo pooblaščeno dejanje ali so jasno označene nedostopne; časovni triggerji so izvršeni.
- [ ] **WS-01** — Lokalni workstream faze 1–5 je usklajen z obstoječo implementacijo; autosave/undo/AI patch/cancel/lazy loading imajo zaključene verification in browser UAT.
- [ ] **UX-01** — Enotna navigacija, slovenščina, empty/error/loading/saving stanja ter cross-app SSO/linki; vsak glavni CTA ima dejanski rezultat.
- [ ] **UX-02** — Kritični tokovi so uporabni pri 360/390/768/1280/1440 px, z dotikom in tipkovnico; focus/Escape/dialog semantika, kontrast in nebarvna razlaga semaforja so preverjeni.
- [ ] **QA-01** — CI odkrije vse tri frontend testne sklope in Python ter API; izvaja typecheck/lint/build/migrations/security in dejanske browser E2E z ločenima tenantoma.
- [ ] **QA-02** — Ločeno označene static/unit/real-DB/concurrency/browser/provider/restore meritve; string-contract test ni dokaz dejanske atomarnosti ali UX.
- [ ] **OPS-01** — Produkcijski image ima pravilne vgrajene javne URLje/SSO/CORS, durable secrets/uploads/DB/Redis, readiness in varno konfiguracijo; fresh install ter upgrade iz starega ledgerja uspešno preverjena.
- [ ] **OPS-02** — Backup in restore drill, monitoring/alerting, redakcija logov, runbook, incident/rollback in merjeni pilotni SLO so pripravljeni.
- [ ] **PILOT-01** — Reprezentativni dispečer/logist/Delivery voznik opravi dogovorjene scenarije s pravimi testnimi podatki; odprti P0/P1 blokirajo sprejem.
- [ ] **GA-01** — Reproducibilen release candidate, zaključena traceability in UAT, uspešen rollback/restore in odgovoren lastnik podpore; javna izdaja je ločeno potrjeno dejanje.

## Traceability

| Faza | Zahteve |
|---|---|
| 94.1 | SAFE-01..05, fail-closed osnova SAFE-07, osnovni negativni QA-02 |
| 98 | ROLE-01..04, fine-grained del SAFE-01 |
| 99 | DISP-01..03, SAFE-07 |
| 100 | LOG-01, CRM-01 |
| 101 | DEL-01..02 |
| 102 | DOC-01, dokončanje SAFE-05 |
| 103 | FIN-01..02, finančni del SAFE-03 |
| 104 | INT-01..03 |
| 105 | DUR-01..02, restart del SAFE-04 |
| 106 | WS-01, obstoječe STAB/PERF/CANVAS/AI/UX workstream zahteve |
| 107 | UX-01..02 |
| 108 | SAFE-06, QA-01..02 |
| 109 | OPS-01..02 |
| 110 | PILOT-01 |
| 111 | GA-01 |

Večfazna zahteva se ne zaključi, dokler niso zaključeni vsi navedeni deli. Originalni v15 CORE/RANK/FALL/UI ostanejo odprti, če niso potrjeni z ustrezno verifikacijo; planiranje po številkah ni dokaz dokončanosti.
