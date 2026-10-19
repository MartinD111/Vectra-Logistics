# Requirements: Vectra Workspace Notion & AI Rework

**Defined:** 2026-10-04
**Core Value:** Uporabnik iz ideje ali podatkov hitro sestavi mini program na enem platnu, brez izgube sprememb in nepotrebnega čakanja.

**Reconciliation 2026-10-08:** STAB-01/02/03/05 imajo dokaz v 01-VERIFICATION.md (2026-10-07), plan summaries in današnji zeleni celotni verifikaciji. STAB-04 ostaja pending zaradi browser HUMAN-UAT. Obstoječa koda za PERF/CANVAS/AI se mora še primerjati z vsemi kriteriji; ni avtomatsko označena zaključena.

## v1 Requirements

### Prvi produktni rez — Vectra AI projektne strani (2026-10-19)

Root `PRODUCT-PRIORITIES.md` in global 97.10 določata prvi cilj; mini-program copilot sam ne dokazuje page-AI podpore. Root `MVP-AI-01..03` se tukaj ponovno uporabi brez podvojenega engine-a: prompt s kontekstom izbrane strani/projekta; create/update s pregledom; ročno urejanje/undo; save/reopen; cancel/stale/error/tenant varovala. Obstoječe odprte zahteve ostanejo odprte do dokazov. 97.8 mini programi in ozki 97.9 workflow dopolnijo prvi 110A uporabniški pilot; LTL/yard/warehouses/Delivery ga ne blokirajo.

### Stabilnost in pravilnost

- [x] **STAB-01**: Razvijalec lahko požene workspace typecheck, kritični lint in web teste brez potrjenih regresijskih napak v Control Tower in AI generatorju.
- [x] **STAB-02**: React komponente uporabljajo hooke v stabilnem vrstnem redu pri vseh render poteh.
- [x] **STAB-03**: Navadni prijavljeni uporabnik lahko uporabi konfiguriran AI brez dostopa do skrivnosti ali admin nastavitev.
- [ ] **STAB-04**: Uporabnik ne izgubi sprememb strani ob hitrem zaporednem urejanju, neuspelem shranjevanju, menjavi strani ali unmountu.
- [x] **STAB-05**: Strežnik zavrne parent page, ki ne pripada istemu tenant/project kontekstu, activity query cache pa loči različne limite.

### Zmogljivost

- [ ] **PERF-01**: Globalni shell za navigacijo ne prenaša celotnih program/page JSON konfiguracij na vsaki avtenticirani poti.
- [ ] **PERF-02**: Block in mini-program rendererji se razdelijo po funkcionalnosti ter se naložijo šele, ko so prikazani.
- [ ] **PERF-03**: `xlsx`, `jszip`, `jspdf` in sorodne export knjižnice niso del začetnega mini-program builder chunka.
- [ ] **PERF-04**: Runtime ne preračuna celotne pipeline za vsak ne-debounced vnos in ignorira zastarele async rezultate.
- [ ] **PERF-05**: Interakcije ne uporabljajo globalnega `transition-all`, kjer to povzroča nepotrebno layout/paint delo.

### Notion-style canvas

- [ ] **CANVAS-01**: Uporabnik gradi in poganja mini program na istem neprekinjenem canvasu brez ločenega »preview window«.
- [ ] **CANVAS-02**: Uporabnik lahko doda blok inline z gumbom ali `/` ukazom na mestu vstavljanja.
- [ ] **CANVAS-03**: Izbran blok pokaže kontekstualne nastavitve v lahkem inspectorju; canvas ostane glavni fokus.
- [ ] **CANVAS-04**: Uporabnik lahko z Enter, Backspace, puščicami in bližnjicami ureja/navigira bloke ter ima undo/redo.
- [ ] **CANVAS-05**: Obstoječe shranjene konfiguracije se odprejo in shranijo brez spremembe podatkovnega formata.
- [ ] **CANVAS-06**: Desktop, tablet in mobile postavitve nimajo fiksne šest-stolpčne ali »window in window« omejitve.

### AI copilot

- [ ] **AI-01**: Uporabnik prikliče AI inline iz canvasa in poda cilj v kontekstu trenutno izbranega programa/bloka.
- [ ] **AI-02**: AI rezultat je globoko validiran pred prikazom ali uporabo; napačne nested vrednosti ne dosežejo runtime-a.
- [ ] **AI-03**: AI predlaga semantične block operacije (insert/update/move/remove), prikazane kot diff z možnostjo accept/reject.
- [ ] **AI-04**: Uporabnik lahko prekliče generiranje; pozni odgovor ne sme spremeniti zaprtega ali novega editor stanja.
- [ ] **AI-05**: Local in cloud AI klici imajo timeout, razumljive napake in capability-based UI brez izpostavljanja provider skrivnosti.
- [ ] **AI-06**: Uporabnik izbira namen (ustvari, popravi, razloži, optimiziraj), medtem ko provider/model ostane administratorska nastavitev.

### UX, dostopnost in navigacija

- [ ] **UX-01**: Kritični dialogi imajo dialog semantiko, fokusni trap, Escape zapiranje in vrnitev fokusa.
- [ ] **UX-02**: Block dejanja niso odvisna samo od hoverja in so dosegljiva s tipkovnico ter dotikom.
- [ ] **UX-03**: Drag-and-drop ima keyboard/touch alternativo in jasen fokus/selected state.
- [ ] **UX-04**: Navbar ne izpisuje vseh projektov kot primarne zavihke in se na ozkih zaslonih ne preliva.
- [ ] **UX-05**: Podvojena Programs/Automations navigacija je odpravljena in aktivno stanje je enoznačno.
- [ ] **UX-06**: Shranjevanje, AI izvajanje, napake in prazna stanja imajo jasen, neblokirajoč feedback.

## v2 Requirements

### Napredna kolaboracija

- **COLLAB-01**: Več uporabnikov vidi sočasne selections/cursors na istem canvasu.
- **COLLAB-02**: Uporabnik lahko pregleda in obnovi poljubno zgodovinsko verzijo dokumenta.

### Napredni AI

- **AI-07**: AI lahko evaluira kakovost ustvarjenega programa nad varnim fixture datasetom pred potrditvijo.
- **AI-08**: Organizacija lahko nastavi budgete in usage analitiko po timu/projektu.

## Out of Scope

| Feature | Reason |
|---------|--------|
| Nov ORM ali rewrite API-ja | Ne rešuje potrjenih UI/performance težav in krši projektne konvencije |
| Nov page schema | Obstoječi podatki morajo ostati združljivi |
| Trenutna večuporabniška CRDT kolaboracija | Velik ločen infrastrukturni projekt; v2 |
| Provider/model picker za vsakega uporabnika | Poveča kompleksnost in stroškovno tveganje; admin upravlja model |
| Frontend credit-risk enforcement | Backend 403 ostaja edini avtoritativni enforcement |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| STAB-01 | Phase 1 | Verified — 01-VERIFICATION + full baseline2026-10-08 |
| STAB-02 | Phase 1 | Verified — marker hook path + lint |
| STAB-03 | Phase 1 | Verified — role/allowlist/API/hook tests |
| STAB-04 | Phase 1 | Human UAT pending — 01-HUMAN-UAT |
| STAB-05 | Phase 1 | Verified — parent ownership/activity cache tests |
| PERF-01 | Phase 2 | Pending |
| PERF-02 | Phase 2 | Pending |
| PERF-03 | Phase 2 | Pending |
| PERF-04 | Phase 2 | Pending |
| PERF-05 | Phase 2 | Pending |
| CANVAS-01 | Phase 3 | Pending |
| CANVAS-02 | Phase 3 | Pending |
| CANVAS-03 | Phase 3 | Pending |
| CANVAS-04 | Phase 3 | Pending |
| CANVAS-05 | Phase 3 | Pending |
| CANVAS-06 | Phase 3 | Pending |
| AI-01 | Phase 4 | Pending |
| AI-02 | Phase 4 | Pending |
| AI-03 | Phase 4 | Pending |
| AI-04 | Phase 4 | Pending |
| AI-05 | Phase 4 | Pending |
| AI-06 | Phase 4 | Pending |
| UX-01 | Phase 5 | Pending |
| UX-02 | Phase 5 | Pending |
| UX-03 | Phase 5 | Pending |
| UX-04 | Phase 5 | Pending |
| UX-05 | Phase 5 | Pending |
| UX-06 | Phase 5 | Pending |

**Coverage:**
- v1 requirements: 28 total
- Mapped to phases: 28
- Unmapped: 0

---
*Requirements defined: 2026-10-04*
*Last updated: 2026-10-04 after initial definition*
