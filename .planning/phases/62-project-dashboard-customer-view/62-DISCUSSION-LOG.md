# Phase 62 Discussion Log

**Date:** 2026-08-30

## Prikaz blokad (Roadblocks)

**1. Kako naj bodo prikazane blokade (napake, čakajoče odobritve), če jih je naenkrat več?**
**User's choice:** Združene v enoten opozorilni seznam / banner na vrhu (najbolj opazno)

**2. Kaj se zgodi, ko operater klikne na specifično blokado (npr. čakajočo odobritev)?**
**User's choice:** Odpre se 'Slide-over Inspector' (ohranimo kontekst dashboarda)

## Struktura nadzorne plošče (Dashboard Layout)

**1. Odločili smo se za "Dual-Surface" (dashboard na nivoju celotnega delovnega prostora in znotraj posameznega projekta). Ali naj bosta ta dva pogleda v osnovi identična komponenta (le z različnimi filtri)?**
**User's choice:** Globalni dashboard prikazuje le agregat, projektni pa več podrobnosti (več dela za implementacijo)

**2. Kakšna naj bo primarna vizualna hierarhija informacij na samem projektu?**
**User's choice:** Najprej glavne metrike (Metric Cards), nato status programov in na koncu nedavna dokazila

## Preklop na Customer View

**1. Kakšen je nivo interakcije v "Customer View" za zunanjega uporabnika?**
**User's choice:** Strogo "read-only" pogled (samo pregled metrik in končnih rezultatov)

**2. Kako ravnamo z napakami pri izvajanju programov v Customer View pogledu?**
**User's choice:** Prikažemo vse transparentno, le brez stack traceov

## Filter vrstica in prednastavitve (Filter Bar)

**1. Katere filtre primarno izpostavimo na globalnem dashboardu?**
**User's choice:** Potrebujemo vse (Project, Owner, Status, Metric Quality, Time Period)

**2. Obnašanje URL filtrov ob ponovnem prihodu na stran:**
**User's choice:** Obdržijo se ob ponovnem obisku (Persistent)
