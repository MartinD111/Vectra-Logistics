# Vectra: celovita analiza in pot do produkcije

Datum: 2026-10-08. GSD quick: `261008-bpf`. Pregledana delovna kopija vsebuje obsežne že obstoječe spremembe; zaključki veljajo za sedanjo kodo, ne avtomatsko za deployed sistem ali samo Git HEAD.

## Glavni sklep

Vectra ima veliko dejanske implementacije in uspešno sestavljive aplikacije, vendar še ni pripravljena za varno javno produkcijo. Problem ni samo manjkajočih funkcij: več modulov spreminja isto poslovno stanje na različne načine, pravice niso dovolj ločene, del UI obljublja rezultat brez poslovnega učinka, integracije pa pogosto dokazujejo generiranje/simulacijo namesto dostave ponudniku.

Ne predlagam rewrita. Ohranimo Express/PostgreSQL domene, Records, React Query, shared packages, `xlsx` import vzorec in backend kreditni guard. Razvoj usmerimo v zaključene uporabniške tokove, invariants in meritve. Canvas/AI je orodje nad operativnimi podatki; uporabnik ne sme izdelovati programa, da bi lahko preprosto dodelil tovor ali zaključil dostavo.

Za »koliko smo končali« ni poštenega odstotka: obseg prve produkcije doslej ni imel celovitega persona/acceptance contracta. Število arhiviranih milestoneov ne dokazuje zanesljivosti realnih tokov.

## Dokazi in obseg

- Inventar: 874 datotek v apps, 49 v packages, 18 v services, 62 v database, 5 v scripts (izključeni node_modules/dist/.next/lockfile). API ima 32 domenskih direktorijev. Inventar ni trditev, da je bila ročno prebrana vsaka vrstica vseh datotek.
- Trije namenski statični podpregledi: [backend](2026-10-08-BACKEND.md), [UI/UX](2026-10-08-UI-UX.md), [integracije in operativa](2026-10-08-INTEGRATIONS-OPS.md). Skupaj 55 zapisanih ugotovitev; nekatera področja se prekrivajo, ne gre za 55 neodvisnih reproduciranih bugov. Vsaka ima source evidence, scenarij in gate.
- Root pregled GSD, test runnerjev, migracijskega ledgerja, source potrditev ključnih napak, typecheck, test suites, lint, dependency audit in monorepo production build.
- Rezultati: [VALIDATION.md](2026-10-08-VALIDATION.md). Static, unit, real-DB, lokalni probe, browser in provider evidence so ločeni.
- Današnji browser poskus ni dosegel lokalne aplikacije: localhost:3001 connection refused, inventar brez odprte prijavljene aplikacije. Ni izveden nov vizualni pregled niti nov celoten uporabniški browser UAT. Prebran pretekli read-only route smoke z 2026-10-07; render poti ni dokaz mutacijskih tokov. Zunanjih ponudnikov in produkcijskega deploymenta nismo preizkusili.

## Kaj že obstaja in kaj manjka

| Področje | Dejanska osnova | Kaj še potrebuje produkcija |
|---|---|---|
| Platforma/auth | Signup/login, JWT, company workspace, team, capabilities, socket auth, rate limit | Tenant-admin isolation, revocation, poslovne role, real reset/verify mail, jasen onboarding |
| Workspace/canvas/AI | Projekti, strani, zbirke/views, programi, inline canvas, undo, save queue, AI patch/cancel, lazy parserji | Usmeritev na naloge, zaključena WS evidence/UAT, bundle/UX meritve; povezave z realnimi poslovnimi dejanji |
| CRM | Dashboard prek /records, detail/new tab, CRUD, Excel import, project override, timeline, risk endpoint | Email endpoint/blok, per-row error boundary, ownership employee, rate override uporaba, avtoritativni risk prikaz |
| Dispečiranje | LoadBuilder, tabla/map, assignment, stops, exceptions, LTL drawer, Control Tower, kreditni guard | Quick Assign persisted ID, en lifecycle/guard, locks/idempotency, current resources, real audit/event projekcije, delujoči preseti/mobile |
| Logistika | Intake/order-like records, shipments, CRM/dokumenti, cene/EDI | Jasna order queue, validacija/handoff, sled naročilo→pošiljka→load→dokument→račun in permissions |
| Delivery/voznik | POD public token/upload in statusne osnove | Celovit operator/driver workspace še manjka; ture, lastne naloge, failed delivery, offline/retry, POD integracija |
| CMR/dokumenti | Lokalni generator, templates/operator, PDF/ZIP/history; API docs/POD | Account/tenant isolation, skupinski trajni arhiv, load/shipment vezi, authorization download, recovery |
| Finance | Invoice draft/approve/pay, EDI210, balances, shipment settlements API | Atomarnost/številčenje/recovery, kreditna politika, dejanski finance/settlement UX; settlements stran je placeholder |
| Matching/LTL | Python insertion/bundling/ranking, capacity model, API apply | Worker endpoint/table contract, fail-closed missing capacity, concurrency-safe apply, real routing/vehicle/time-window omejitve za avtomatsko uporabo |
| Integracije | Outlook OAuth/sync, EDI parser/serializer, spot adapterji, hardware codecs/webhooks | Varni vsi ingressi, transport/ack/retry, real credential probes/cancel, pagination/delta, provenance/freshness; pogodbe s sandboxom |
| Automations/plugins/KPI | Grants, fixed actions, durable invocation, notification workflow, outbox, metric/run evidence | Runtime ožji od builder površine; unsupported akcije/triggers jasno izključiti ali dokončati; brez lažnih KPI/statusov |
| Marketplace | Freight board/bids/book/history, legacy shipment model | Persistent bids/ownership resources, poenotena poslovna pogodba z Records, account links in provider verification |
| Operativa | Dockerfiles/compose, migration runner, izolirana test DB, health DB/Redis | Build-time URLji, durable uploads/installer secrets, CI, real fresh+upgrade/backup restore/rollback, queue/engine alerting |

## Najpomembnejše blokade po prioriteti

P0 v tem agregatu pomeni nujno varnostno ali temeljno invariant blokado pred javno izpostavitvijo; podpregledi uporabljajo tudi P1 za production blocker. Razlike v oznaki ne zmanjšajo obveznosti odprave. Večina spodnjih ugotovitev je potrjena iz kode, ne iz live exploit testa.

| Prioriteta | Ugotovitev / učinek | Dokaz v podpregledu | Faza |
|---|---|---|---|
| P0 | Tenant admin A prebere workspace B; HTTP token zaupa starim pravicam po odstranitvi člana | BE-01/02 | 94.1, 98 |
| P0 | Javna Samsara/Geotab connector pot preveri prisotnost headerja, ne podpis; tenant vzame iz body | IO-01 | 94.1 |
| P0 | Hardware ingress sprejme company UUID kot »secret«; ILIKE ni credential verification | IO-02 | 94.1 |
| P0 | Overdue klient je v CRM at_risk, shared assignment guard pa preveri le znesek; waterfall guard obide | BE-04/07/08, UX-07 | 94.1, 103 |
| P0 | CMR local history/templates/signature/PDF keys niso scope-ani po podjetju | UX-04 | 94.1, 102 |
| P1 | Quick Assign pošlje load_number brez load_id; handler vrne success in event brez persisted dodelitve | UX-01, actions.handlers.ts:77–125 | 94.1, 99 |
| P1 | Waterfall start check→INSERT ni load-locked; tender accept commit in load update sta ločena | BE-06/07/15 | 94.1, 105 |
| P1 | Generic Records obide statusni lifecycle/events; poslovna vrsta je odvisna od mutable imena zbirke | BE-13/14/16 | 99, 105 |
| P1 | Legacy marketplace assignment ne preveri tenant lastništva vozila in ločeno zapiše assignment/vehicle povezavo | BE-23 | 94.1, 99 |
| P1 | LTL retry/concurrency podvoji stop ali preveže shipment; pending outbox se projicira še pred claim in pozneje ponovno | BE-09/10 | 99, 105 |
| P1 | Invoice status/balance ločeno zapisovanje in COUNT+1 numbering; crash/collision pusti napačen saldo/manjkajoč draft | BE-11/12 | 103 |
| P1 | Seed preseti nimajo dispatch; mobile menu izgubi CRM/Dispatch/Fleet/Documents/Team | UX-02/03 | 98, 107 |
| P1 | Dashboard Approve/Retry/Resolve/Recalculate odpira pojasnilo; account links v CMR/Marketplace vodijo na lokalne manjkajoče poti | UX-05/06 | 98, 105, 107 |
| P1 | Queue assignment scoring kliče neobstoječ /api/predict in manjkajočo assignment_scores tabelo | IO-06 | 104 |
| P1 | Python nepopolni capacity leg dobi velik fallback in sprejme 50t; to je lokalno reproducirano | IO-11 | 94.1/99, 104 |
| P1 | Spot »Test Connection« simulira uspeh; failed external cancellation postane local withdrawn | IO-07/08 | 104 |
| P1 | EDI offered dokazuje lokalno generiranje, ne dostave; duplicate 204 import podvoji operativne zapise | IO-09/10 | 104, 105 |
| P1 | Docker bundle nima build-time javnih URLjev; uploads in installer .env niso durable | IO-03/04/05 | 102, 109 |
| Release gate | npm audit: 32 dependency entries, 2 critical/22 high/8 moderate; exposure posebej analizirati | VALIDATION, npm-audit.json | 94.1 po nujnosti, 108 |
| P2 | CRM email API vedno []; UI current-situation podatke ignorira; per-row import/override napake | BE-19..22, UX-08/15 | 100 |
| P2 | Outlook watermark race/sent-only zgodovina, notifications prvih pet članov, časovni triggerji/actions delno | IO-12/13, BE-17/18/24 | 100, 104, 105 |
| P2 | Legacy Excel/profile controls, persisted bids, ETA parsing, a11y/focus/mobile in metrika »freshness« | UX-09..14 | 107; bids/legacy scope 104/108 |
| P2 | Verify/reset mail je TODO; password reset uporablja pool BEGIN brez zagotovljene ene povezave | BE-25 | 98 |

Policy gap BE-05: kreditna rezervacija aktivnih transportov ni implementirana. Najprej določiti, ali limit pomeni terjatve ali celotno tekočo izpostavljenost. Ne predstavljamo tega kot dokaz že dogovorjene politike. Če vključuje aktivne transporte, je atomic reserve/release obvezna v 103.

## Predlagana ločitev delovnih okolij

En tenant/company in skupni operativni podatki; različni role/capability in home/navigation/task pogledi. Preset tipa Fleet/Container je poslovni paket podjetja, ni vloga zaposlenega. UI persona ni varnostna meja. Ne ustvarjamo treh podvojenih baz ali treh neodvisnih load modelov.

| Pogled | Home in glavni menu | Glavni uporabniški tok | Pravice |
|---|---|---|---|
| Dispečer | Današnji razpored, nedodeljeni tovori, izjeme; Dispatch/Map/Loads/Fleet/Clients/Documents | Pregled tovora → preverjanje risk/capacity → voznik/vozilo/carrier → dispatch → milestone/exception | Operativna dodelitev; brez poljubnega kreditnega limita/payment odobritve |
| Logist | Naročila za obdelavo, ponudbe in handoff; Orders/Shipments/CRM/Documents/Intake | Vnos/uvoz → stranka/podatki/cena → shipment → predaja dispečerju → dokument/račun | Poslovni podatki/ponudbe; dogovorjene finance/approval meje |
| Delivery operater | Dnevne ture, zamude/neuspele dostave; Orders/Tours/Drivers/Live/POD/Exceptions | Naročila → grupiranje/razpored → driver → spremljanje → recovery/closed | Dostavne operacije svojega tenant-a |
| Voznik | Moje današnje naloge, naslednji postanek, kontakt/navigacija | Prevzem → prihod → dostavljeno/neuspeh → POD; offline retry | Samo njegove dodeljene naloge/dokazila; ne tenant-wide finance/CRM |
| Finance/vodja | Terjatve, overdue/limit approvals, invoice/settlement queue, operativni kazalniki | Pregled/approve/pay/reconcile/audit | Izrecno dovoljenje za finance in nastavitve; viewer samo bere |

»Vectra Delivery« za zdaj pomeni zadnji kilometer. Asinhrono vprašanje za razlago je odprto; pred spec faze 101 je treba potrditi, ali uporabnik misli operatorjev sistem, naročniški portal ali drugo storitev. Portal bi potreboval dodatno customer-scoped API avtentikacijo; local Customer View ni zaščita.

## UI/UX pristop

Vizualna prenova je že prisotna. Nadaljnje delo mora prvenstveno izboljšati opravljanje nalog: pravo dejanje, razumljiv rezultat, jasno napako/retry, varno shranjevanje in dostopen pogled. Mešana terminologija Program/Automation/Workspace/Records ter več legacy površin potrebujeta jasen canonical menu in redirects brez izgube obstoječih URLjev/podatkov.

Pred vsakim večjim UI sklopom določimo task/design contract: glavna naloga, prvi CTA, potrebni podatki in error/loading/empty/saving stanja. Preverimo desktop 1280/1440, tablet 768 in mobile 360/390 px, light/dark, keyboard/touch, focus/Escape/return focus, map/table overflow. Oceno »dober UI« podpre pilotni uporabnik, ne samo screenshot ali Tailwind tokens.

Build kaže First Load JS okoli 503–505 kB za project/page in 501 kB za client detail, dispatch 210 kB. To je velikost iz build reporta, ne izmerjen LCP/INP. Za WS performance closure izmeri najprej navigacijo, editing latency in initial chunks na realnih podatkih; ne prenavljaj že lazy parserja brez dokaza težave.

## GSD uskladitev in zaporedje

Globalni **94** in lokalni **WS-01** sta različna namespacea. Root STATE je prepisan s workstream stanjem; nameščeni SDK ob named workstream.set dejansko kliče syncRootStateMirror. Popravljen aggregate root ohrani quick history; original root state/roadmap sta audit snapshots. Privzeti marker je po GSD workstreams postopku cleared; init.plan-phase94.1 zdaj najde pravi globalni context in milestone-op v15.0. Lokalno delo naj uporablja izrecni --ws brez named switch mirrorja. Izbrisani 87–92 artefakti in staged source rename ostanejo nedotaknjeni. Globalna94 ni zaključena; WS-01 potrebuje autosave HUMAN-UAT. Podrobnosti: [GSD-CONTINUITY](../GSD-CONTINUITY.md).

[Roadmap](../ROADMAP.md) predvideva:

1. **94.1:** varnost, tenant izolacija, ingress, assignment/kredit/award invariant, lokalni CMR isolation.
2. **98:** persona/capability/onboarding in navigacija.
3. **99–103:** zaključeni dispatcher, logist/CRM, Delivery/driver, CMR/POD in finančni tokovi.
4. **104–105:** dejanske integracije, matching in durable recovery/actions.
5. **106–107:** verifikacija že implementiranega WS/AI workstreama in operativni UI/mobile/a11y.
6. **108–109:** regression/CI/dependency gates, production Docker/fresh+upgrade/backup/restore/monitoring.
7. **110–111:** persona pilot, odprava blokad, reproducibilen release candidate/GA.

Originalne **95–97** ohranimo. Reconcile že prisotne kose waterfall/spot/controltower, preden jih ponovno implementiramo. Za ročni operativni GA napredna avtomatizacija lahko ostane izključena; če je del produkcijske obljube, mora skozi vse originalne CORE/RANK/FALL/UI gate pred pilotom. Tudi ob izključenem waterfall so manual dispatch, credit in podatkovna pravilnost obvezni.

## Kaj ni nujno za prvo produkcijo

Polni marketplace plugin ekosistem, kampanje, napredni IoT/CAN/tahograf, epsilon exploration, samodejni rate bump, širši spot exchange, CRDT in optimizacija yarda lahko počakajo. Obstoječe kode ne brišemo. Funkcije vključimo glede na dokazano pogodbo in pripravljenost, ne glede na številko zaključenega milestonea. Pravna/računovodska skladnost ni avtomatsko potrjena s tem source auditom.

## Release gate in obseg dela

Produkcija je sprejemljiva, ko ni odprtih P0/P1 za omogočene funkcije, pravice/tenant/credit/concurrency testi merijo dejanski učinek, driver/POD/document tok preživi retry, izbrani ponudniki imajo sandbox dokaz, UX pilot je potrjen in clean install/upgrade/restore/rollback so izvedeni. Phase summaries sami ne zadostujejo.

To zahteva več razvojnih sklopov in pilot; ni samo nekaj UI popravkov. Ko sta 94.1 in 98 načrtovana z velikostjo nalog ter potrjenim Delivery/provider obsegom, lahko naredimo odgovorno časovnico glede na velikost ekipe. Sedaj obljubljen točen datum bi bil ugibanje.

Ta naloga je izvedla audit in posodobila planning dokumente. Ugotovljeni application bugi še niso popravljeni; rollout/migracije na produkcijo niso izvedene.
