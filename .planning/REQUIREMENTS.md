# Milestone v9.0 Requirements

## Product Direction (PROD)

- [ ] **PROD-01**: Vectra ima en jasno definiran prvi tržni tok: customer input → AI discovery → plan → mini program → result → dashboard.
- [ ] **PROD-02**: Project, Program, Run, Result in Metric imajo enotno terminologijo in povezljiv lifecycle.
- [ ] **PROD-03**: Vsak pilotni projekt ima ownerja, status, cilj, acceptance criteria in merila uspeha.

## Project-Based Mini Programs (PROG)

- [ ] **PROG-01**: Mini programi so organizirani po projektih in projektnih tipih.
- [ ] **PROG-02**: Program katalog podpira opis inputov, prilog, outputov, metrik, ownerja in statusa.
- [ ] **PROG-03**: Starter, AI-generated in marketplace template programi uporabljajo isti registry in runtime pogodbi.
- [x] **PROG-04**: AI lahko iz potrjenega plana izdela preverljiv mini-program blueprint.
- [x] **PROG-05**: Uporabnik lahko potrjen program zažene z varnim human-in-the-loop nadzorom.
- [x] **PROG-06**: Vsak program run ima status, inpute, outpute, napake, retry podatke in audit trail.

## AI Intake & GSD Skills (AI)

- [ ] **AI-01**: AI sprejme strukturiran ali prost tekstovni vnos stranke.
- [ ] **AI-02**: AI obdela podprte priloge in iz njih izlušči relevantne podatke.
- [ ] **AI-03**: AI pri vsakem pomembnem sklepu prikaže vir, prilogo ali razlog ter označi negotovost.
- [ ] **AI-04**: Integriran GSD `discuss` zbira vprašanja, odgovore, odločitve in odprte točke.
- [ ] **AI-05**: Rezultat `discuss` se lahko potrdi in uporabi kot vhod v `plan`.
- [x] **AI-06**: Integriran GSD `plan` izdela faze, korake, input/output pogodbe, metrike in verification checkpoints.
- [x] **AI-07**: Uporabnik lahko AI plan in program blueprint pregleda, spremeni in odobri.
- [x] **AI-08**: Integriran GSD `execute` izvaja samo potrjene korake, beleži rezultat in zahteva human approval pri tveganih akcijah.

## Statistics & Dashboard (STAT/DASH)

- [ ] **STAT-01**: Projektni in programski dogodki imajo enotne identifikatorje za računanje statistik.
- [ ] **STAT-02**: Metrika ima definicijo, vir, obdobje, kakovost podatkov in lastnika.
- [ ] **STAT-03**: Sistem beleži uspehe, napake, zamude, retryje, approvale in manjkajoče podatke.
- [ ] **DASH-01**: Dashboard prikazuje projektni status, napredek, ključne metrike, blokade in naslednje akcije.
- [ ] **DASH-02**: Dashboard omogoča drill-down v brief, plan, program run, rezultat in dokazila.
- [ ] **DASH-03**: Dashboard podpira filtre po projektu, ownerju, statusu, kakovosti in časovnem obdobju.

## Product Boundary (UX/PILOT)

- [ ] **UX-01**: Prihodnje funkcije so vidne v sivem UI stanju z oznako `Coming Soon`.
- [ ] **UX-02**: Coming Soon funkcije nimajo navideznega ali delno delujočega execution toka.
- [ ] **PILOT-01**: Prvi pilot tenant lahko izvede celoten AI project-program-dashboard tok z realnimi vnosi in prilogami.
- [ ] **PILOT-02**: Pilot ima onboarding, audit, support, recovery in feedback proces.

## Validated Foundations

Obstoječe platformne osnove ostanejo veljavne in se ponovno uporabijo: workspace hierarchy, Records/Views, shared block registry, Mini Program runtime, durable actions, plugin lifecycle, connector lifecycle, CRM, on-prem deployment in AI provider seam.

## Coming Soon / Future Scope

Dispatching, Vectra Delivery, Vectra Routes, railway agency, live GPS, tachograph, Samsara/Geotab, Sombara in druge zahtevne API integracije, LTL, warehouse marketplace, air freight, maritime freight, ERP/EDI/SFTP in komercialni external-program marketplace niso zahteve v9.0. Za njih je potreben kasnejši milestone z lastnim end-to-end scopeom.

## Traceability

Roadmap phases: 55–63.
