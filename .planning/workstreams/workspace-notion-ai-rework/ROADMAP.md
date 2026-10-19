# Milestone v1.0 Roadmap: Notion-style Workspace & AI Mini Programs

**Namespace:** `workspace-notion-ai-rework / 01–05`, separate from global platform93–97 and production98–111. Root coordination: `../../GSD-CONTINUITY.md`, `../../ROADMAP.md`.

**Audit2026-10-08:** Phase01 has4/4 plans executed, verification human_needed, pending autosave HUMAN-UAT. Phases02/03/04 have related code/tests/implementation documents; partially implemented, not independently verified complete. Reconcile actual source against requirements. Global94.1 safety takes precedence; global106 coordinates closure. Green build/tests alone do not close every phase.

## Overview

**Product priority override 2026-10-19:** Root [PRODUCT-PRIORITIES.md](../../PRODUCT-PRIORITIES.md) makes editable Vectra AI project pages the first deliverable (global 97.10, coordinated by 106). Extend the existing canvas and typed mini-program AI seams; project-page AI is a distinct missing slice, not already delivered by Phase 4. Reconcile implemented work before more generic polish. Relevant save/auth/tenant safety remains mandatory; deferred LTL/yard/Delivery/provider completion is not a predecessor for the limited workspace pilot. 97.8 mini programs and narrow 97.9 automations complete 110A.

Prenova se izvaja od najnižjega tveganja proti največji uporabniški spremembi: najprej pravilnost in obstojnost, nato podatkovna/bundle zmogljivost, nato enotni canvas, AI copilot in na koncu cross-device/a11y polish. Vsaka faza pusti aplikacijo v preverljivem, uporabnem stanju.

## Phase 1: Correctness, Persistence & AI Access Baseline

**Goal:** Odpraviti potrjene compile/runtime regresije ter zagotoviti zanesljiv autosave in varno AI uporabo za vse pooblaščene uporabnike.
**Requirements:** `STAB-01`, `STAB-02`, `STAB-03`, `STAB-04`, `STAB-05`
**Success Criteria:**
1. Workspace typecheck in ciljni web testi nimajo potrjenih Control Tower/AI generator napak; `LoadMarker` nima pogojnih hookov.
2. Navaden prijavljen uporabnik lahko izvede AI completion, vendar ne vidi ključa ali admin-only konfiguracijskih polj.
3. Zaporedne spremembe strani se shranijo po vrstnem redu; neuspeh ostane v dirty/error stanju in pozni response ne prepiše novejše vsebine.
4. Cross-project parent page se zavrne, activity cache pa pravilno loči različne limite.

**Plans:** 4 plans in 1 wave.

**Wave 1** *(independent; may run in parallel)*
- `01-01-PLAN.md` — Workspace correctness, marker hook order, tender type separation, and AI action vocabulary (STAB-01, STAB-02).
- `01-02-PLAN.md` — Sanitized AI config access and provider routing (STAB-03).
- `01-03-PLAN.md` — Serialized page autosave and save feedback (STAB-04).
- `01-04-PLAN.md` — Tenant-safe parent pages and activity cache limit isolation (STAB-05).

## Phase 2: Navigation Payload & Bundle Performance

**Goal:** Odstraniti globalno prekomerno nalaganje podatkov in težkega JavaScripta ter stabilizirati runtime preračunavanje.
**Requirements:** `PERF-01`, `PERF-02`, `PERF-03`, `PERF-04`, `PERF-05`
**Success Criteria:**
1. Shared shell prejme le navigacijske summary podatke; page/program `config` JSON se ne prenaša na vsaki poti.
2. Težki page/widget in mini-program rendererji nastanejo kot ločeni lazy chunks z razumljivim loading/error stanjem.
3. Export/parser knjižnice se naložijo šele ob import/export dejanju.
4. Runtime debounca edit spremembe, prekliče/ignorira zastarele rezultate in ne blokira tipkanja.

## Phase 3: Unified Notion-style Canvas

**Goal:** Zamenjati »window in window« builder z enim neposrednim, kompatibilnim in odzivnim canvasom.
**Requirements:** `CANVAS-01`, `CANVAS-02`, `CANVAS-03`, `CANVAS-04`, `CANVAS-05`, `CANVAS-06`
**Success Criteria:**
1. Mini program nima ločenega builder/preview okna; ista vrstica bloka kaže konfiguracijo in rezultat glede na stanje.
2. Bloki se dodajajo inline z `+` ali slash commandom in se urejajo brez odpiranja polnega modala.
3. Izbor odpre kontekstualni inspector, ki se na mobile prikaže kot dostopen sheet in ne zoži glavnega canvasa.
4. Keyboard navigacija, undo/redo in obstoječe konfiguracije delujejo brez spremembe persisted sheme.
5. Canvas se smiselno zloži na desktop, tablet in mobile brez fiksne šest-stolpčne omejitve.

## Phase 4: Inline AI Copilot & Safe Patch Workflow

**Goal:** AI prestaviti iz modalnega whole-config generatorja v kontekstualen, preklicljiv in validiran copilot tok.

**Added scope 2026-10-19:** `MVP-AI-01..03` from root production requirements: page-level prompt in the selected project, allowed current-page/project context, create/update proposal, manual editing, review/undo/save/reopen, lifecycle/tenant guards. Existing mini-program implementation is reused, not treated as page-AI completion. Coordinate delivery with global 97.10.
**Requirements:** `AI-01`, `AI-02`, `AI-03`, `AI-04`, `AI-05`, `AI-06`
**Success Criteria:**
1. Uporabnik sproži AI iz canvasa in izbira namen, ne providerja/modela.
2. AI odgovor se pretvori v tipizirane block operacije in globoko validira pred uporabo.
3. Canvas prikaže ghost/diff predloge s per-change ali accept-all/reject-all odločitvijo in undo podporo.
4. Cancel, timeout, modal/editor close in ponoven prompt ne dovolijo stale odgovoru spremeniti novega stanja.
5. Capability in napake so jasne tudi za local provider, brez razkritja skrivnosti.

## Phase 5: Responsive, Accessibility & Navigation Polish

**Goal:** Zaključiti prenovo z dostopnimi interakcijami, poenostavljeno navigacijo in preverjeno uporabnostjo na ključnih velikostih zaslona.
**Requirements:** `UX-01`, `UX-02`, `UX-03`, `UX-04`, `UX-05`, `UX-06`
**Success Criteria:**
1. Kritični dialogi/sheeti pravilno upravljajo fokus, Escape in dialog semantiko.
2. Vsa ključna block dejanja so dosegljiva s tipkovnico in dotikom; drag-and-drop ima alternativo.
3. Navbar ostane kompakten ne glede na število projektov, Programs/Automations pot ni podvojena in active state je jasen.
4. Loading, saving, AI, empty in error stanja imajo konsistenten feedback brez blokiranja celotnega canvasa.
5. Typecheck, ciljni testi in produkcijski build uspejo; UI audit nima kritičnih a11y/mobile regresij.

## Execution Order

`1 → 2 → 3 → 4 → 5`

Faze so namenoma sekvenčne: canvas migracija uporablja optimizirane rendererje iz faze 2, AI patch workflow uporablja command/undo temelj iz faze 3, zadnji polish pa preveri celoten integriran tok.
