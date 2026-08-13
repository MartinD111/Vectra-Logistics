# Milestone v9.0 Roadmap

**AI Project Programs & Dashboards**

Prvi tržni cilj Vectre je sistem, ki iz vnosa stranke in prilog razume projekt, skozi GSD AI tok `discuss → plan → execute` pripravi uporaben mini program po projektu ter rezultate spremlja v jasnem dashboardu.

Vse ostale logistične in horizontalne funkcije ostanejo v produktu vidne, vendar so v prvi fazi označene kot sivo `Coming Soon`. Ne smejo zamegliti prvega uporabnega tržnega toka.

| # | Phase | Goal | Requirements | Success Criteria |
|---|-------|------|--------------|------------------|
| 55 | Product Direction & Project Operating Model | 1/1 | Complete   | 2026-08-13 |
| 56 | Project-Based Program Catalogue | Mini programe preurediti po projektih, z jasnimi template metadata in lifecycle statusom | PROG-01, PROG-02, PROG-03 | 4 |
| 57 | AI Intake & Attachment Understanding | Iz vnosa stranke in prilog ustvariti strukturiran, sledljiv projektni brief | AI-01, AI-02, AI-03 | 4 |
| 58 | GSD Discuss Skill Integration | AI iz briefa izvede razumevanje, vprašanja, nejasnosti in odločitve | AI-04, AI-05 | 4 |
| 59 | GSD Plan Skill & Program Blueprint | AI izdela preverljiv plan in mini-program blueprint z odobritvenimi točkami | AI-06, AI-07, PROG-04 | 4 |
| 60 | GSD Execute Skill & Program Runtime | AI pripravi in zažene delujoč mini program z varnim human-in-the-loop nadzorom | AI-08, PROG-05, PROG-06 | 5 |
| 61 | Statistics & Metrics Data Plane | Vsak projekt in program dosledno beleži napredek, rezultate, kakovost in napake | STAT-01, STAT-02, STAT-03 | 4 |
| 62 | Project Dashboard & Customer View | Zgraditi pregleden dashboard za status, statistiko, rezultate in naslednje akcije | DASH-01, DASH-02, DASH-03 | 5 |
| 63 | Coming Soon Surface & Market Pilot | Jasno ločiti aktivni produkt od prihodnjih modulov in pripraviti prvi pilot | UX-01, UX-02, PILOT-01, PILOT-02 | 5 |

## Phase Details

### Phase 55: Product Direction & Project Operating Model

**Goal:** Določiti, kaj je projekt, kateri tipi projektov obstajajo in kaj pomeni uspešen rezultat mini programa.

**Depends on:** Existing v7.0 foundations

**Success criteria:**

1. Prvi tržni uporabniški tok je zapisan od vnosa stranke do dashboard rezultata.
2. Določeni so minimalni tipi projektov, owner, statusi, milestone-i in zaključni rezultat.
3. Definiran je kanonični `Project → Program → Run → Result → Metric` model brez uvajanja novega vzporednega koncepta.
4. Za vsako metriko obstajata definicija, vir podatkov in način prikaza.

### Phase 56: Project-Based Program Catalogue

**Goal:** Obstoječe mini programe organizirati po projektih, ne kot nepovezan seznam funkcij.

**Depends on:** Phase 55

**Success criteria:**

1. Uporabnik lahko izbere projektni tip in vidi samo relevantne programe.
2. Vsak program ima namen, inpute, priloge, output, metrike, ownerja in status.
3. Starter programi, AI-generirani programi in marketplace templatei uporabljajo isti katalog.
4. Program lifecycle podpira `draft`, `review`, `approved`, `active`, `archived`.

### Phase 57: AI Intake & Attachment Understanding

**Goal:** Iz uporabniškega vnosa in priponk ustvariti strukturiran brief z dokazi in nejasnostmi.

**Depends on:** Phase 55, Phase 56

**Success criteria:**

1. AI sprejme tekstovni brief in podprte priloge.
2. Izloči cilje, input datoteke, pričakovani output, omejitve, metrike in manjkajoče podatke.
3. Vsak pomemben sklep je povezan z virom oziroma prilogo.
4. Nejasnosti so prikazane uporabniku in ne vodijo avtomatsko v izvajanje.

### Phase 58: GSD Discuss Skill Integration

**Goal:** V Vectro vključiti GSD `discuss` kot strukturiran discovery korak.

**Depends on:** Phase 57

**Success criteria:**

1. AI zna iz briefa sestaviti vprašanja z največjim vplivom na rezultat.
2. Odgovori, odločitve in odprte točke se shranijo kot del projektnega konteksta.
3. Uporabnik lahko potrdi ali popravi AI-jevo razumevanje pred planiranjem.
4. Rezultat `discuss` je strojno berljiv input za `plan`.

### Phase 59: GSD Plan Skill & Program Blueprint

**Goal:** Iz potrjenega konteksta izdelati preverljiv plan in blueprint mini programa.

**Depends on:** Phase 58

**Success criteria:**

1. AI izdela faze, korake, input/output pogodbe, metrike in verification checkpoints.
2. Blueprint uporablja dovoljene mini-program bloke in obstoječi registry.
3. Neznane ali nevarne operacije so označene za human approval.
4. Uporabnik lahko plan in blueprint pregleda, popravi ter potrdi.

### Phase 60: GSD Execute Skill & Program Runtime

**Goal:** Potrjen blueprint pretvoriti v delujoč mini program in zabeležiti njegov run.

**Depends on:** Phase 59

**Success criteria:**

1. AI izvede samo potrjene korake in uporablja obstoječi trusted runtime.
2. Vsak run ima status, inpute, outpute, napake, trajanje in audit trail.
3. Neuspeh je razložljiv in omogoča ponovni zagon ali popravek plana.
4. Program lahko ustvari končni rezultat v Recordsu, dokumentu, tabeli ali drugem dogovorjenem outputu.
5. Uporabnik lahko pred dejanji z zunanjim učinkom zahteva human approval.

### Phase 61: Statistics & Metrics Data Plane

**Goal:** Zagotoviti, da dashboard ne prikazuje ročnih ali demo številk, ampak rezultate iz dejanskih projektnih in programskih dogodkov.

**Depends on:** Phase 60

**Success criteria:**

1. Project, program, run, result in metric dogodki imajo skupne identifikatorje.
2. Metrike imajo definiran vir, časovno obdobje, status kakovosti in lastnika.
3. Dashboard lahko loči `calculated`, `reported`, `estimated` in `missing` podatke.
4. Napake, zamude, human approvals in retryji so vključeni v statistiko.

### Phase 62: Project Dashboard & Customer View

**Goal:** Uporabniku dati en pregleden command center za projekte, programe in rezultate.

**Depends on:** Phase 61

**Success criteria:**

1. Dashboard pokaže status projektov, napredek, ključne metrike, blokade in naslednje akcije.
2. Uporabnik lahko iz dashboarda odpre brief, plan, program run, rezultat in dokazila.
3. Pogledi so prilagojeni tipu projekta, vendar temeljijo na skupnem modelu.
4. Dashboard podpira filter po projektu, ownerju, statusu, kakovosti in časovnem obdobju.
5. Nobena ključna statistika ni hardcoded ali vezana samo na lokalni UI state.

### Phase 63: Coming Soon Surface & Market Pilot

**Goal:** Pripraviti jasen produktni boundary in prvi pilot brez pretvarjanja, da so prihodnji moduli že produkcijski.

**Depends on:** Phase 60, Phase 62

**Success criteria:**

1. Prihodnji moduli so v UI katalogu vidni v sivem stanju z majhnim napisom `Coming Soon`.
2. Coming Soon elementi ne omogočajo delnega ali lažnega izvajanja.
3. Pilotni tenant lahko izvede celoten AI project-program-dashboard tok z realnimi vnosi in prilogami.
4. Pripravljeni so onboarding, support, audit in recovery postopki za prvi pilot.
5. Zabeleženi so pilotni feedback, failure modes in prioritete za naslednji milestone.

## Delayed Product Surface

Naslednje funkcije ostanejo načrtovane, vendar niso del prvega tržnega produkta: dispatching, Vectra Delivery, Vectra Routes, railway agency, live GPS, tachograph, Samsara/Geotab, Sombara in drugi zahtevni API-ji, LTL, warehouse marketplace, letalski freight, pomorski freight, ERP/EDI/SFTP ter komercialni marketplace zunanjih programov.

Te funkcije se v produktu obravnavajo kot `Coming Soon`, dokler ne dobijo lastnega milestonea, jasnih zahtev, realnega vira podatkov in end-to-end verificationa.
