# Phase 63: Coming Soon Surface & Market Pilot - Context

**Gathered:** 2026-09-03  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Jasen produktni boundary za prvo tržno različico platforme Vectra. 
Vse načrtovane, a še neizvedene logistične module (dispatching, routes, live GPS, tachograph, external carriers, EDI/SFTP) vizualno označiti kot `Coming Soon` v sivem stanju ter popolnoma onemogočiti njihovo lažno ali delno izvajanje.
Hkrati pripraviti in verificirati prvi tržni pilot za celotni end-to-end tok (`customer input + attachments → AI discuss → AI plan → approved mini program → runtime execute → result + metrics → dashboard`) z vso pripadajočo operativno dokumentacijo (onboarding, audit, recovery, feedback).
</domain>

<decisions>
## Implementation Decisions

### Coming Soon UI Treatment & Badging (UX-01)
- **D-01: Standardized Badge Component:** Izdelati ali uporabiti diskretno značko `Coming Soon` (`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-slate-700`).
- **D-02: Sidebar Visual Differentiation:** V navigaciji `WorkspaceSidebar.tsx` bodo odloženi moduli označeni s `comingSoon: true`, prikazani v sivi barvi z znižano prosojnostjo (`opacity-60`) in značko `Coming Soon`.
- **D-03: Template Catalog Badging:** V katalogih programov in starter predlogah (`STARTERS`, program builder) bodo napredni logistični template-i (npr. LTL broker dispatch, telematics tracker, carrier EDI exchange) vizualno označeni kot `Coming Soon` in onemogočeni za izbiro.

### Execution Boundary & Zero-Mock Enforcement (UX-02)
- **D-04: No Pseudo-Execution Routes:** Strani za odložene module (npr. `/dispatch`, `/routes`) ne smejo ponujati lažnih ali delno delujočih obrazcev/gumbov. Namesto tega prikažejo enotno `ComingSoonPlaceholder` komponento z opisom funkcionalnosti in povezavo nazaj na dashboard/projekte.
- **D-05: API Safety Guard:** Morebitni klici ali poskusi izvajanja nedokončanih modulov morajo na backendu vrniti ustrezen informativen odziv (npr. 501 Not Implemented ali jasno sporočilo), brez ustvarjanja delnih orodnih zapisov.

### Market Pilot Verification & Seed Setup (PILOT-01)
- **D-06: Canonical End-to-End Pilot Flow:** Pilotni tenant mora izvesti preizkus celotnega toka:
  1. Vnos projektnega povzetka s priponkami (dokumentacija / specifikacija).
  2. GSD AI intake & discovery (`discuss` faza).
  3. Izdelava načrta programa (`plan` faza & blueprint).
  4. Pregled in potrditev s strani človeka (Human-in-the-loop gate).
  5. Izvedba programa (`execute` faza s sledljivostjo napak in audit logi).
  6. Prikaz rezultatov in avtomatski izračun/posodobitev kakovostnih metrik na `Dashboardu`.
- **D-07: Reproducible Pilot Tenant Fixture/Script:** Pripraviti preverljiv fixture oziroma zagonski postopek, ki inicializira demonstracijsko okolje za pilotnega naročnika z realnimi testnimi podatki.

### Operational Documentation Suite (PILOT-02)
- **D-08: Pilot Onboarding Guide (`PILOT-ONBOARDING.md`):** Jasna navodila za administratorje in prve uporabnike (nastavitev delovnega prostora, uvoz podatkov, zagon prvega AI toka).
- **D-09: Audit & Recovery Runbook (`PILOT-AUDIT-RECOVERY.md`):** Operativna navodila za preverjanje revizijske sledi (`program_runs`, `activity_events`), obvladovanje napak, ponovni zagon (`retry`) in reševanje manjkajočih metrik.
- **D-10: Pilot Feedback & Milestone Prioritization Template (`PILOT-FEEDBACK.md`):** Strukturiran obrazec za zbiranje izkušenj pilotnih strank, identificiranje ozkih grl in določitev prioritet za Milestone v10.0.

### Planner & Developer Discretion
- Točne barvne nianse Tailwind razredov za `ComingSoonBadge`, postavitev placeholder kartic na specifičnih straneh ter podrobna vsebina vzorčnih podatkov za pilot so prepuščeni presoji načrtovalca.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing:**
- `.planning/PROJECT.md` — Product vision and operating model core definitions.
- `.planning/REQUIREMENTS.md` — Requirements UX-01, UX-02, PILOT-01, PILOT-02.
- `.planning/ROADMAP.md` — Phase 63 description and delayed product surface specification.
- `.planning/phases/55-product-direction-project-operating-model/55-CONTEXT.md` — Operating model foundations.
- `.planning/phases/60-gsd-execute-skill-program-runtime/60-CONTEXT.md` — Program runtime, runner, and approval gates.
- `.planning/phases/61-statistics-metrics-data-plane/61-CONTEXT.md` — Statistics & metrics data plane.
- `.planning/phases/62-project-dashboard-customer-view/62-CONTEXT.md` — Project command center & customer view.
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx`: Glavna stranska navigacija, kjer se dodajo `comingSoon` oznake in vedenje.
- `apps/workspaces/src/lib/miniProgram/templates.ts`: Starter template definicije za programe.
- `apps/workspaces/src/app/(workspace)/dispatch/page.tsx` & `apps/workspaces/src/app/(routes)/routes/page.tsx`: Strani prihodnjih modulov, ki potrebujejo `ComingSoonPlaceholder`.
- `apps/workspaces/src/components/dashboard/CustomerViewToggle.tsx`: Enoten slog za preklop pogledov in oznake.
- `apps/workspaces/src/lib/api/projects.api.ts` & `dashboard.api.ts`: API klici za preverjanje pilotnega toka.
</code_context>
