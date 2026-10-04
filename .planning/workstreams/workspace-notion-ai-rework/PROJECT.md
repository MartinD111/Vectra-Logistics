# Vectra Workspace Notion & AI Rework

## What This Is

Prenova glavnega Vectra Workspaces uporabniškega toka za projektne strani in mini programe. Obstoječi dvodelni builder, modalni AI generator in podvojeni preview se zamenjajo z enim neprekinjenim, Notion-style platnom, kjer uporabnik vsebino gradi, poganja in izboljšuje na istem mestu.

## Core Value

Uporabnik mora iz ideje ali podatkov hitro sestaviti uporaben mini program brez občutka, da dela v več oknih, brez izgube sprememb in brez čakanja zaradi nepotrebnih podatkov ali težkih knjižnic.

## Current Milestone: v1.0 Notion-style Workspace & AI Mini Programs

**Goal:** Stabilizirati aplikacijo in prenoviti ustvarjanje strani ter mini programov v hiter, dostopen enotni canvas z vgrajenim AI copilotom.

**Target features:**
- Stabilen TypeScript/React temelj, zanesljiv autosave in pravilno dostopen AI za ne-admin uporabnike.
- Manj začetnih API podatkov in lazy-loaded težki rendererji/izvozi.
- Enoten Notion-style canvas z inline dodajanjem, urejanjem, izvajanjem, tipkovnico in undo/redo.
- Inline AI copilot, ki predlaga validirane spremembe kot pregledljiv diff namesto slepe zamenjave konfiguracije.
- Responsive, touch in accessibility polish ter poenostavljena navigacija.

## Requirements

### Validated

- Projektne strani že hranijo blokovni JSONB model in imajo register blokov.
- Mini Programs v2 že izvajajo konfiguracijsko pipeline verigo in podpirajo vtičnike.
- API že podpira AI konfiguracijo in completions ter ima ločene admin in uporabniške vloge.

### Active

- [ ] Odpraviti potrjene TypeScript, lint, hook-order in regresijske test napake.
- [ ] Zagotoviti zanesljiv autosave brez izgube ali napačnega označevanja shranjenega stanja.
- [ ] Zmanjšati začetne navigacijske payload-e in JavaScript bundle.
- [ ] Zamenjati dvodelni builder in ločen preview z enim Notion-style canvasom.
- [ ] AI spremembe prikazati kot validiran, preklicljiv diff s potrditvijo uporabnika.
- [ ] Zagotoviti responsive, keyboard, touch in screen-reader uporabo kritičnih tokov.

### Out of Scope

- Popolna zamenjava obstoječega page/mini-program JSON formata — migracija mora biti združljiva z obstoječimi podatki.
- Nova AI ponudniška infrastruktura ali treniranje modelov — uporabi se obstoječi OpenAI/Gemini/local seam.
- Podvajanje credit-risk poslovne logike v frontendu — obstoječi backend 403 ostane edini enforcement.
- Celovita prenova vseh Vectra modulov — milestone je omejen na shared shell, project pages in mini programs.

## Context

Audit je potrdil globalno preširoko nalaganje navigacijskih podatkov, statične importe vseh block rendererjev in težkih export knjižnic, ponovno izvajanje celotne pipeline ob vsaki spremembi, pogojne React hooke, neusklajene tipe/teste, admin-only AI config branje, rizičen autosave ter številne modalne/a11y/mobile pomanjkljivosti. Uporabnik je izrecno zavrnil trenutni »window in window« vzorec in zahteva Notion-style neposredno delo na istem platnu.

## Constraints

- **Compatibility:** Obstoječe strani in programi se morajo odpreti brez podatkovne migracije — zmanjšuje tveganje izgube uporabniškega dela.
- **AI security:** API ključi in admin nastavitve ne smejo biti razkriti; navadni uporabnik dobi le capability stanje.
- **Persistence:** Autosave nikoli ne sme označiti spremembe kot shranjene pred uspešnim odgovorom strežnika.
- **Performance:** Težke knjižnice (`xlsx`, `jszip`, `jspdf`, chart/widget rendererji) se naložijo šele ob uporabi.
- **Business logic:** Credit-risk semaphore je vizualizacija obstoječega backend enforcementa, ne druga pot odločanja.
- **Repository:** Ohrani obstoječe nepovezane lokalne spremembe in uporabljaj trenutne React Query, registry in API vzorce.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| En canvas je source of truth za edit in run | Odstrani podvojeni preview in mentalni preskok med okni | — Pending |
| AI vrača operacije nad bloki, ne cele konfiguracije | Omogoči pregled, delno potrditev, undo in varnejšo validacijo | — Pending |
| Inspector je kontekstualen in zaprt, dokler ni izbran blok | Ohraniti miren Notion-style fokus | — Pending |
| Model/provider izbira ostane admin nastavitev | Končni uporabnik izbira nalogo, ne infrastrukture | — Pending |
| Performance popravki pridejo pred večjo UI migracijo | Omogoči merljiv baseline in zmanjša regresije | — Pending |

## Evolution

Po vsaki fazi se zahteve, odločitve in traceability posodobijo glede na testirane rezultate. Po zaključku milestone-a se izvede regresijski in UI audit celotnega project-page/mini-program toka.

---
*Last updated: 2026-10-04 after milestone initialization*
