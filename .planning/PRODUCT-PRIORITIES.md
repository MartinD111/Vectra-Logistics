# Vectra — prioritete in prvi uporabniški pilot

**Odločitev uporabnika: 2026-10-19.** Ta dokument ima za aktualni produktni obseg prednost pred starejšimi milestone cilji in referenčnimi specifikacijami. Root ROADMAP/STATE ostajata koordinatorja. Sprememba prioritete ni dokaz dokončanosti kode ali sprejemnega testa.

**Dopolnitev uporabnika 2026-10-24 — Mini programi:** program in konfiguracijo blokov ustvarja/spreminja samo AI; uporabnik označi blok in opiše popravek. Ročnega `/` dodajanja in urejanja blokov v Mini Program graditelju ni več. Pregled/sprejem, preizkus, Undo/Redo in shranitev ostanejo eksplicitni. Priloženi Toyota standalone HTML je funkcionalna referenca za splošne zmožnosti povezovanja vhodov, izračunov, prikaza, izvozov in zgodovine; ne poseben hardcoded program. Ročno urejanje projektnih strani ostaja v njihovem obsegu. Podrobnosti in vrstni red: [Toyota reference](quick/261024-fh9-make-mini-program-authoring-ai-only-with/261024-fh9-TOYOTA-REFERENCE.md).

## Vrstni red

| Prioriteta | Obseg | Faze / obstoječa osnova |
|---|---|---|
| P1 — najprej | Notion-style projekti in Vectra AI: iz opisa pripravljena stran v izbranem projektu, nato ročno urejanje | 97.10 + workspace-notion-ai-rework / 01–05; koordinacija 106 |
| P1 | Mini programi: prompt, pregled, urejanje, zagon, shranitev in ponovna uporaba | 97.8 + isti workspace workstream |
| P1 | Ozka uporabna avtomatizacija, povezana s projektom/mini programom; realen rezultat in zgodovina | 97.9 + pilotni del 105 |
| P1 | Špediterska opravila: naročilo, stranka, priloge, ponudba/cena, predaja | 97.11 + pilotni del 100 |
| P1 | Dispečerski center: pravi tovori, statusi, varna ročna dodelitev, izjeme | 97.3/97.4 + pilotni del 98/99 |
| P1 | SPOT izračuni: stroški, break-even, marža, prikazane predpostavke | pilotni del 104; ponovno uporabi SpotQuoteBlock in fleet spot-quote API |
| P1 | Driver-first PWA: priprava namestljive aplikacije in voznikovega terenskega toka | 101; uporabnik izrecno potrdil »Najprej voznik na terenu« |
| P2 | Vectra Delivery: operaterski day planner, last-mile ture in širša optimizacija | 101.1 + Delivery del 97.13; ponovno uporabi driver PWA |
| Kasneje / Coming soon | LTL matching, konsolidacija pošiljk, skladišča, yard upravljanje, marketplace skladišč | brez razvoja/integracijskega zaključevanja/optimizacije do izrecne reprioritizacije |
| Odstranjeno iz produkta | Marketplace blokov: katalog, distribucija/prodaja, review/publish/import tržnice | prompt-based authoring nad obstoječim block runtime; izvorna koda/podatki niso migracijsko izbrisani |

Marketplace skladišč ni celoten freight marketplace. SPOT kalkulator ni LTL engine in ni odvisen od vključitve Timocom/Transporeon. Freight exchange, širši providerji, napredni waterfall, rail in ostali moduli ostanejo za kasneje, razen če so potrebni za dogovorjen pilotni scenarij. Obstoječih podatkov in reusable plugin/block runtime ne brišemo.

## Kako daleč smo — pregled kode in dokazov

| Tok | Kaj že obstaja | Kaj manjka do uporabnega pilota |
|---|---|---|
| Projekti in strani | projects/page API; LivePageCanvas; zgodovina/save queue; implementiran Vectra AI page chat in `/` opis bloka s pregledom, eksplicitnim sprejemom ter scoped recovery | 97.10 human_needed: veljaven provider predlog/sprejem, browser recovery/retry in celoten isolation/responsive UAT; konfigurirani Gemini model `test` vrne 404. Ročni save/reopen in slash vstop opažena v aplikaciji. Glej 97.10-VALIDATION.md. |
| AI mini programi | AiChatBuilder, AiGeneratePanel, tipiziran aiPatch, review/apply/reject/undo; scoped ProgramsWorkspace; 97.8 checkpoint approved | real-provider kakovost za dejanske naloge, authenticated save/run/reopen in zavrnitev zastarelega predloga; 97.8 browser matrika ostaja pending/blocked |
| Avtomatizacije | persisted workflows/runs, ročni in dispatch trigger, notification action, zgodovina; service omeji graf na 1 trigger + 1 notification | uporabna projekt/program povezava in izbrano poslovno dejanje; splošni program.run, urniki in večstopenjska logika niso dokazano podprti |
| Špedicija/dispečer | intake, CRM, records, stari dispatch in assignment/credit osnova | /pipeline in /tower sta roadmap placeholderja; 97.3/97.4/97.11 brez izvedbenih načrtov; 99/100 operativni zaključek odprt |
| SPOT | SpotQuoteBlock + useSpotQuote: relacija/oprema, fuel/tolls/driver/overhead, break-even in predlagana cena | ciljni preizkus računice, izvor/starost predpostavk in obravnava neveljavnega vnosa; tržna cena mora ostati ločena od ocene |
| Driver PWA | POD/public-upload in mobile UI gradniki | v pregledanih apps/workspaces in apps/cmr ni PWA manifest/service-worker implementacije; instalacija, driver-scoped naloge in offline/retry end-to-end niso pripravljeni |

Viri: `workstreams/workspace-notion-ai-rework/phases/03-unified-notion-style-canvas/03-PROJECT-PAGE-IMPLEMENTATION.md`, `.../04-inline-ai-copilot/04-IMPLEMENTATION.md`, `phases/97.8-ui-redesign-programs-ai-chat-builder/97.8-VALIDATION.md`, `apps/workspaces/src/components/automations/WorkflowBuilder.tsx`, `apps/api/src/domains/workflows/workflows.service.ts`, `apps/workspaces/src/lib/shell/navModel.ts`, `apps/workspaces/src/components/projectPage/SpotQuoteBlock.tsx`.

Ocene »90 % pomembnih funkcij« ne pretvarjamo v odstotek dokončane implementacije. Uporabnikova ocena določa vrednost projektov + mini programov + avtomatizacij; pripravljenost dokazujemo s konkretnimi scenariji.

## Prvi rez: projektna stran z Vectra AI

1. V projektu je jasno viden Vectra AI prompt. Opis lahko pripravi novo stran ali predlaga spremembo trenutne; cilj projekta/strani je viden pred shranitvijo.
2. AI dobi le dovoljeni projektni/stranski kontekst. Vsebina strani in prilog je podatkovni kontekst, ne dovoljenje za zunanja dejanja. Velikost konteksta je omejena in pomanjkanje konteksta je jasno.
3. Prva podpora zajema obstoječe varne vsebinske bloke, naslove, sezname, opravila in podprte podatkovne poglede; brez novih lastnih engine-ov. Nepodprtih widgetov/akcij AI ne predstavlja kot delujoče.
4. Uporabnik vidi predlog in ga uporabi/zavrne, nato lahko vse ročno ureja, doda/odstrani bloke in razveljavi spremembo. AI ne izvrši operativne avtomatizacije ali pošiljanja brez ločenega dovoljenega dejanja.
5. Save/reopen, neuspešno shranjevanje/retry, cancel, timeout in menjava strani/projekta/tenanta ne izgubijo vsebine ali uporabijo starega AI odgovora.
6. Mini program se lahko veže v projektno delo; prva avtomatizacija ima razviden vhod, sprožilec, dejanje, rezultat ter error/retry. Podprto program.run dejanje je treba šele načrtovati in preveriti, ne zgolj dodati v paleto.

## Pilot in nadaljnje dograjevanje

**110A — workspace pilot prej kot celotna logistika/GA.** Izvedemo, ko uporabnik s pravim konfiguriranim providerjem v izbranem testnem podjetju: ustvari projekt; iz prompta pripravi stran; jo ročno uredi ter po refresh/reopen ohrani; pripravi in zažene en uporaben mini program s svojimi podatki; poveže eno ozko avtomatizacijo z vidnim rezultatom in varno ponovitvijo. Izberemo en resničen ponavljajoči se uporabniški problem; ne gradimo celotnega kataloga avtomatizacij. Zahtevani so avtorizacija/tenant isolation za vključene poti, ohranitev podatkov, osnovni backup in jasna napaka/recovery; ni odprtega P0/P1 v pilotnem obsegu.

**110B — operativni pilot.** Špediter → dispečer → driver PWA/POD, s SPOT računico ter obstoječim backend credit guardom. Zahteva varnostne in podatkovne dokaze za dejansko vključene operativne poti. Driver-first PWA ni odvisna od dokončanega Vectra Delivery. LTL, yard, skladišča in block marketplace niso del sprejema.

**111 — javni GA.** Ločen širši release gate. Ni predpogoj za začetek omejenega 110A, prav tako 110A sam ne pomeni javne produkcijske pripravljenosti. Vectra Delivery pride zatem kot P2.

## Takoj naslednje delo

97.10 ima tri implementirane načrte nad obstoječim canvas/AI/save temeljem. Naslednji korak je sveža prijava, dokončanje browser recovery/retry in podprt provider model za resničen proposal → review → accept/reject → Undo → save/reopen. Uporabnik je dodatno potrdil chat za navodila projektne strani in `/` opis izpolnjenega bloka; oboje je implementirano v istem review/canvas toku. Mini-programski prostori ostanejo nekonfigurirani; live boardi se v prvem rezu dodajo ročno. Faza ostane human_needed. Nato 97.8 real-provider/save/run dokazi in ena uporabna 97.9 avtomatizacija za 110A. Obstoječi varnostni blokatorji ostanejo zapisani; deferred moduli ne širijo tega obsega.
