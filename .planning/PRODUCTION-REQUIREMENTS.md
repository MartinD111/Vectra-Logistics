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
