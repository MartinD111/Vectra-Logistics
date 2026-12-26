# Vectra — prioritete in prvi uporabniški pilot

**Odločitev uporabnika: 2026-10-19 (pregled stanja usklajen 2026-12-26).** Ta dokument ima za aktualni produktni obseg prednost pred starejšimi milestone cilji in referenčnimi specifikacijami. Root ROADMAP/STATE ostajata koordinatorja. Sprememba prioritete ni dokaz dokončanosti kode ali človeškega sprejemnega testa.

**Dopolnitev uporabnika 2026-10-24 — Mini programi:** program in konfiguracijo blokov ustvarja/spreminja samo AI; uporabnik označi blok in opiše popravek. Ročnega `/` dodajanja in urejanja blokov v Mini Program graditelju ni več. Pregled/sprejem, preizkus, Undo/Redo in shranitev ostanejo eksplicitni. Priloženi Toyota standalone HTML je funkcionalna referenca za splošne zmožnosti povezovanja vhodov, izračunov, prikaza, izvozov in zgodovine; ne poseben hardcoded program. Ročno urejanje projektnih strani ostaja v njihovem obsegu. Podrobnosti in vrstni red: [Toyota reference](quick/261024-fh9-make-mini-program-authoring-ai-only-with/261024-fh9-TOYOTA-REFERENCE.md).

**Dopolnitev uporabnika 2026-10-25 — custom avtomatizacije (97.11):** Uporabnik v program vnese celoten proces in priponke. Vectra AI mora postaviti konkretna dodatna vprašanja, kjer procesa ne razume, nato sestaviti uporabniku prilagojen avtomatiziran backend workflow ter predlagati povezane podatkovne views/dashboard. Base44/Lovable sta referenci za izkušnjo describe/clarify/build. SŽ email/TXT, avtomobili na vagonih, šifrant tež po tipu in CIM/CUV/eTL so prvi primeri, ne fiksni proces za vse uporabnike. Podrobnosti: `phases/97.11-ui-redesign-spedition-pipeline-modes-stages-required-documen/97.11-CONTEXT.md`. Cilj vključuje delujočo avtomatizacijo; sam AI pogovor ali dashboard mockup ne zaključita faze.

**Izvedbeni rez 97.11 (01–08 + 09 sintetični E2E):** 97.11-01..08 dodajo shranjen AI pogovor s priponkami/vprašanji, eksplicitno sprejete različice, zasebne originale/šifrante, adapterje za Outlook in strežniško mapo MSG, objavljen unattended tek s korelacijo, adapterje za podprte predloge ter povezane views/CSV/XLSX in zgodovino (`97.11-VERIFICATION.md`, `/pipeline` odstranjen iz `ROADMAP_PATHS` v `5c715e4`). Dejanski SŽ MSG/TXT viri, šifranti enot, originalni CIM/CUV/eTL obrazci in človeški operaterski sprejem (`97.11-09`) ostajajo odprti.

## Vrstni red

| Prioriteta | Obseg | Faze / obstoječa osnova |
|---|---|---|
| P1 — najprej | Notion-style projekti in Vectra AI: iz opisa pripravljena stran v izbranem projektu, nato ročno urejanje | 97.10 + workspace-notion-ai-rework / 01–05; koordinacija 106 |
| P1 | Mini programi: prompt, pregled, urejanje, zagon, shranitev in ponovna uporaba | 97.8 + 97.14 + isti workspace workstream |
| P1 | Ozka uporabna avtomatizacija, povezana s projektom/mini programom; realen rezultat in zgodovina | 97.9 + pilotni del 105 |
| P1 | Špediterska opravila: naročilo, stranka, priloge, ponudba/cena, predaja | 97.11 + 97.5 + pilotni del 100 |
| P1 | Dispečerski center: pravi tovori, statusi, varna ročna dodelitev, izjeme | 97.3/97.4 + pilotni del 98/99 |
| P1 | SPOT izračuni: stroški, break-even, marža, prikazane predpostavke | pilotni del 104 (`104-01/02`); ponovno uporabi SpotQuoteBlock in fleet spot-quote API |
| P1 | Driver-first PWA: priprava namestljive aplikacije in voznikovega terenskega toka | 101 (`720dbb3`, `b787b23`, `5c715e4`); uporabnik izrecno potrdil »Najprej voznik na terenu« |
| P2 | Vectra Delivery: operaterski day planner, last-mile ture in širša optimizacija | 101.1 + Delivery del 97.13; ponovno uporabi driver PWA |
| Kasneje / Coming soon | LTL matching, konsolidacija pošiljk, skladišča, yard upravljanje, marketplace skladišč | brez razvoja/integracijskega zaključevanja/optimizacije do izrecne reprioritizacije (odloženi `"Review LTL"` gumb odstranjen v `5c715e4`) |
| Odstranjeno iz produkta | Marketplace blokov: katalog, distribucija/prodaja, review/publish/import tržnice | prompt-based authoring nad obstoječim block runtime; izvorna koda/podatki niso migracijsko izbrisani |

Marketplace skladišč ni celoten freight marketplace. SPOT kalkulator ni LTL engine in ni odvisen od vključitve Timocom/Transporeon. Freight exchange, širši providerji, napredni waterfall, rail in ostali moduli ostanejo za kasneje, razen če so potrebni za dogovorjen pilotni scenarij. Obstoječih podatkov in reusable plugin/block runtime ne brišemo.

## Kako daleč smo — pregled kode in dokazov (stanje 2026-12-26, vključno z `b787b23` in `5c715e4`)

| Tok | Kaj že obstaja in je verificirano | Kaj manjka do uporabnega pilota / produkcije (`human_needed` & odprti gates) |
|---|---|---|
| Projekti in strani | `projects`/page API; `LivePageCanvas`; multi-turn Vectra AI (`aiWorkflow.ts`), `crm-clients` podpora, `/` opis bloka, review/apply/Undo/Redo, save-failure recovery; realne `UX-06` mutacije (`5c715e4`). Verificirano z live `gemini-3.8-flash` (`ff7bea1`), Ollama `qwen3:4b`/`gemma4:e2b` (`261225-aiw`) ter `test-workspace-pilot.mjs` (7/7 v `b787b23`). | Človeški `110A` operaterski sprejem s pravimi poslovnimi Excel datotekami (ter izboljšava turn-2 zanesljivosti pri manjših lokalnih modelih). |
| AI mini programi | AI-only graditelj, generic two-input key lookup (`261024-k1h`, `261024-lmm`), deklarativni izračuni/agregacije, shared pages, styled XLSX izvozi (SheetJS `0.20.3`), natančni email osnutki in trajni snapshot-i (`97.14`), verificirano s pravim AI in XLSX (`test-workspace-pilot.mjs` `2500 + 1200 = 3700 kg`). | Širše različice referenčnih datotek/predlog (`97.14`) in človeški uporabniški sprejem na pravih dokumentih (`97.8` / `110A`). |
| Avtomatizacije | `97.9` (01–03) ročni program workflow (`action.program.run`), zamrznjeni `program-runs`, nadaljevanje po osvežitvi, `BE-18` doseg vseh članov v `workflows.service.ts` ter varovalka pred zagonom brez snapshot-a (`5c715e4`). Verificirano v `97.9-VERIFICATION.md`. | Človeški sprejem s pravimi datotekami (`97.9` `human_needed`); časovni urniki/EDI sprožilci ter `BE-18` `LIMIT 5` v `dispatch-events.projector.ts` ostajajo odprti. |
| Špedicija / dispečer / CRM | Implementirani in odstranjeni s placeholder seznama: `/dashboard` (`97.3` Today, brez `"Review LTL"` v `5c715e4`), `/tower` (`97.4` Control Tower + Leaflet `SafeMapContainer` v `bb72ad2`), `/clients` (`97.5` CRM + risk drawer + `BE-08`/`BE-21`/`BE-22` v `5c715e4`), `/fleet` (`97.6`), `/pipeline` (`97.11-01..08`). Pridružena varnost (`78f0784` `BE-01`/`02`, `7c901be` `BE-03`/`11`/`12`), Marketplace `My Active Bids` (`UX-09`) in cross-app Navbar (`UX-05`) v `5c715e4`. | Človeški UAT za `97.3`–`97.6`; `97.11-09` pravi SŽ MSG/TXT viri ter originalni CIM/CUV/eTL obrazci; `98-02`/`98-03`/`98-04` (preseti, view switcher, transakcijski email provider); `102` strežniška CMR zgodovina; `103` `FIN-02` politika izpostavljenosti; `99`/`100` operativno zaprtje. |
| SPOT | `104-01` & `104-02` implementirana: validirane dejanske predpostavke, decimalni izračun break-even/pribitka/marže, jasen izvor/čas predpostavk ter ločitev ocene od tržne cene (28 API + 24 web + `test-spot-tower-real.mjs`); `IO-06` `matchingJob.ts` varno degradiran (`5c715e4`). | Dejanski operaterski sprejem v delovnem prostoru; zunanje carrier/exchange/Outlook/telematics integracije (`104` `INT-01..03`). |
| Driver PWA | `101` / `MVP-PWA-01` implementiran in E2E verificiran (`720dbb3`, `b787b23`, `5c715e4`): `105_driver_pwa_tasks.sql`, `/api/v1/driver/*` idempotentne stop tranzicije in magic-byte POD upload, `manifest.webmanifest`, `sw.js` (`v2`, brez predpomnjenja `/api/*`/`/uploads/*`, čiščenje ob odjavi), tenant+user IndexedDB offline queue, `/w/[slug]/driver` z `useDialogFocusTrap`, `test-driver-pwa-e2e.mjs` (9/9). | Val 4 preizkus na fizičnem telefonu (iOS/Android) in nativni NVDA/VoiceOver audio pregled (`107`). |

Viri: `97.3`–`97.14` `VERIFICATION.md` datoteke, `261225-aiw-SUMMARY.md`, `apps/workspaces/src/lib/shell/navModel.ts`, `apps/workspaces/src/components/dispatch/DispatchToday.tsx`, `apps/workspaces/src/components/driver/DriverCockpit.tsx`, `apps/workspaces/public/manifest.webmanifest`, `apps/workspaces/public/sw.js`, `apps/api/src/domains/driver/`, `apps/api/src/domains/workflows/workflows.service.ts`, `apps/api/src/domains/crm/crm.service.ts`, `apps/api/src/domains/fleet/dispatch-credit.service.ts`.

Ocene »90 % pomembnih funkcij« ne pretvarjamo v odstotek dokončane implementacije. Uporabnikova ocena določa vrednost projektov + mini programov + avtomatizacij; pripravljenost dokazujemo s konkretnimi scenariji.

## Prvi rez: projektna stran z Vectra AI

1. V projektu je jasno viden Vectra AI prompt. Opis lahko pripravi novo stran ali predlaga spremembo trenutne; cilj projekta/strani je viden pred shranitvijo.
2. AI dobi le dovoljeni projektni/stranski kontekst. Vsebina strani in prilog je podatkovni kontekst, ne dovoljenje za zunanja dejanja. Velikost konteksta je omejena in pomanjkanje konteksta je jasno.
3. Prva podpora zajema obstoječe varne vsebinske bloke, naslove, sezname, opravila, `crm-clients` in podprte podatkovne poglede; brez novih lastnih engine-ov. Nepodprtih widgetov/akcij AI ne predstavlja kot delujoče.
4. Uporabnik vidi predlog in ga uporabi/zavrne, nato lahko vse ročno ureja, doda/odstrani bloke in razveljavi spremembo. AI ne izvrši operativne avtomatizacije ali pošiljanja brez ločenega dovoljenega dejanja.
5. Save/reopen, neuspešno shranjevanje/retry, cancel, timeout in menjava strani/projekta/tenanta ne izgubijo vsebine ali uporabijo stale odgovora.
6. Mini program se lahko veže v projektno delo; prva avtomatizacija ima razviden vhod, sprožilec, dejanje, rezultat ter error/retry.

## Pilot in nadaljnje dograjevanje

**110A — workspace pilot prej kot celotna logistika/GA.** Izvedemo, ko uporabnik s pravim konfiguriranim providerjem v izbranem testnem podjetju: ustvari projekt; iz prompta pripravi stran; jo ročno uredi ter po refresh/reopen ohrani; pripravi in zažene en uporaben mini program s svojimi podatki; poveže eno ozko avtomatizacijo z vidnim rezultatom in varno ponovitvijo. Zahtevani so avtorizacija/tenant isolation za vključene poti, ohranitev podatkov, osnovni backup in jasna napaka/recovery; ni odprtega P0/P1 v pilotnem obsegu.

**110B — operativni pilot.** Špediter → dispečer → driver PWA/POD, s SPOT računico ter obstoječim backend credit guardom. Zahtevani so varnostni in podatkovni dokazi za dejansko vključene operativne poti (`98-04` email, `102` strežniška CMR zgodovina, `97.11-09` realni SŽ/CIM/CUV/eTL, Val 4 mobilni/a11y preizkus). Driver-first PWA ni odvisna od dokončanega Vectra Delivery. LTL, yard, skladišča in block marketplace niso del sprejema.

**111 — javni GA.** Ločen širši release gate (vključno z opazovanjem hosted CI `108` in monitoring/staging nadgradnjo `109`). Ni predpogoj za začetek omejenega `110A`, prav tako `110A` sam ne pomeni javne produkcijske pripravljenosti. Vectra Delivery pride zatem kot P2.

## Takoj naslednje delo

Tehnični temelj za `110A` (`97.10`, `97.8`/`97.14`, `97.9`) in P1 varnost/PWA/UI utrjevanje (`78f0784`, `7c901be`, `bb7cc20`, `720dbb3`, `b787b23`, `5c715e4` — **957 API**, **841 Web**, **0 npm audit ranljivosti**, live `gemini-3.8-flash` & Ollama E2E) je implementiran in avtomatizirano preverjen. Aktivno je v teku **Val 2 restyle**. Neposredna naslednja vrata za zaprtje pilotov so: človeški `110A` sprejem s pravimi poslovnimi preglednicami, Val 4 test na fizičnem telefonu in nativni NVDA/VoiceOver (`107`), `97.11-09` z resničnimi SŽ MSG/TXT viri ter CIM/CUV/eTL predlogami, `98-04` transakcijska pošta, `102` strežniška CMR zgodovina in `104` zunanje integracije.
