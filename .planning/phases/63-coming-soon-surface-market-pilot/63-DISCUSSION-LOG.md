# Phase 63 Discussion Log

**Date:** 2026-09-03  
**Mode:** `--auto` (Recommended defaults applied automatically)

---

## 1. Coming Soon Surface & Visual Treatment (UX-01)

**1. Kje in kako naj bodo prikazani elementi "Coming Soon" v uporabniškem vmesniku?**  
- **Priporočena izbira (Izbrano):** V stranski navigaciji (`WorkspaceSidebar`) in katalogih predlog (`templates.ts` / mini program starters) z znižano prosojnostjo (`opacity-60`), onemogočenim klikom (`pointer-events-none` ali modal) in diskretno sivo značko `Coming Soon`.
- **Utemeljitev:** Uporabnik takoj vidi obseg platforme in prihodnjo vizijo, vendar brez zmede ali lažnih pričakovanj.

**2. Kako sistem ravna, če uporabnik ročno vnese URL do prihodnjih modulov (npr. `/dispatch`, `/routes`)?**  
- **Priporočena izbira (Izbrano):** Standardizirana enotna stran `ComingSoonView` / placeholder, ki pojasni načrtovano funkcijo in ponudi gumb za vrnitev na delovni prostor / dashboard, brez možnosti delnega ali zlomljenega izvajanja.
- **Utemeljitev:** Preprečuje 404 ali delno delujoče vmesnike z navideznimi gumbi (popolnoma zadosti zahtevi `UX-02`).

---

## 2. Onemogočanje navideznih execution tokov (UX-02)

**1. Kako strogo onemogočiti delno ali lažno izvajanje v odloženih modulih?**  
- **Priporočena izbira (Izbrano):** Popolna blokada: noben obrazec, gumb za pošiljanje ali API klic v odloženih modulih ne sme sprožiti navideznih akcij ali lažnih podatkov. Gumbi za oddajo so bodisi odstranjeni bodisi zamenjani z informativnim sporočilom o prihodnji razpoložljivosti.
- **Utemeljitev:** Preprečuje lažen vtis delovanja in zagotavlja integriteto podatkov.

---

## 3. Tržni pilot in celotni AI tok (PILOT-01)

**1. Kakšen je standardni testni/pilotni scenarij za potrditev celotnega toka?**  
- **Priporočena izbira (Izbrano):** Kanonični scenarij ekstrakcije in generiranja: `Vnos specifikacije stranke + Excel/PDF priponka → AI Discuss → AI Plan → Potrjen Mini Program (Data Extractor / Document Generator) → AI Run → Končni rezultat v tabeli/Recordsih + Posodobljene metrike na Dashboardu`.
- **Utemeljitev:** To neposredno dokazuje osnovno vrednost Milestone v9.0 brez odvisnosti od zunanjih logističnih naprav.

---

## 4. Onboarding, audit, recovery in feedback postopki (PILOT-02)

**1. Kateri operativni dokumenti in postopki so potrebni za zagon pilota?**  
- **Priporočena izbira (Izbrano):** Trije namenski operativni dokumenti v `.planning/pilot/` (ali `phases/63-...`):
  1. `PILOT-ONBOARDING.md` — Navodila za vpeljavo prvega pilotnega podjetja/uporabnika.
  2. `PILOT-AUDIT-RECOVERY.md` — Postopek revizije izvajanja, reševanja blokad, potrjevanja korakov in obnovitve po napaki.
  3. `PILOT-FEEDBACK.md` — Obrazec za beleženje povratnih informacij, failure modes in prioritet za v10.0.
- **Utemeljitev:** Zagotavlja popolno operativno pripravljenost ekipe in stranke pred lansiranjem.
