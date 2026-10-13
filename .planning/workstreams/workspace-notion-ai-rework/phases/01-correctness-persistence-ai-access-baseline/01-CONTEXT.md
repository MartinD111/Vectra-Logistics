# Phase 1: Correctness, Persistence & AI Access Baseline - Context

**Gathered:** 2026-10-04
**Status:** Ready for planning

<domain>
## Phase Boundary

Odpraviti že reproducirane compile, lint, runtime in persistence napake, ki bi destabilizirale kasnejšo UI prenovo. Faza ne spreminja glavne postavitve builderja; vzpostavi pravilen in testiran temelj.

</domain>

<decisions>
## Implementation Decisions

### React in TypeScript pravilnost
- Hooke v map markerjih premakniti pred vse pogojne return poti; ne utišati lint pravila.
- Tendering tipe ohraniti skladne z dejanskim `load_tenders` status enumom; spot-market stage ostane ločen funnel koncept.
- AI action-vocabulary test mora uporabljati avtoritativni manifest set in še vedno zaznati neznane `action.*` tokene.

### AI dostop
- Sanitiziran `GET /ai/config` je dostopen vsakemu avtenticiranemu uporabniku istega podjetja; `POST /ai/config` ostane admin-only.
- Public config lahko vsebuje provider/model/capability podatke, nikoli pa API ključa ali encrypted vrednosti.
- Obstoječi cloud completion ostane server-proxied; local provider ostane browser-direct v tej fazi.

### Autosave
- Page state se inicializira v effectu in se pravilno ponovno inicializira ob menjavi `pageId`.
- Vsaka sprememba dobi monotono revision številko; le odgovor za najnovejšo revision lahko pokaže Saved.
- Dirty state se počisti šele po uspehu; napaka ostane vidna in naslednja sprememba/retry jo lahko odpravi.
- Unmount flush je best-effort, vendar ne sme lažno prikazati uspeha ali prepisati novejšega page stanja.

### Tenant in cache varnost
- `parent_page_id` mora pripadati istemu company in istemu projektu; self-parent update je zavrnjen.
- Activity React Query key vključuje `limit`, da 20/100-row potrošniki ne delijo napačnega cache rezultata.

### Claude's Discretion
- Natančno besedilo neblokirajočega save error stanja in notranja oblika revision refov.
- Ali se parent-page preverjanje implementira z obstoječim scoped lookupom ali ozko repository metodo, dokler ostane tenant/project-safe.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `useUpdateProjectPage` že centralizira React Query cache posodobitve.
- `AiConfigPublic` je že sanitiziran in ne vsebuje ključa.
- `projectsRepository.findPageForCompany` omogoča tenant-scoped parent lookup.
- Node `test`/`mock` vzorec je že uporabljen v `projects.service.test.ts`.

### Established Patterns
- Backend uporablja `AppError`, Zod in service-level ownership preverjanje.
- Frontend uporablja React Query hooks in mutation callbacks.
- Web smoke testi so plain Node/tsx assert skripte.

### Integration Points
- `LoadMarker.tsx`, `TenderDetailDrawer.tsx`, `ControlTower.test.ts`.
- `ai.routes.ts`, `useAi.ts`, `ai.api.ts`.
- project-page route component, `projects.service.ts` in `useProjects.ts`.
- plugin AI generator test in manifest vocabulary.

</code_context>

<specifics>
## Specific Ideas

Ta faza neposredno implementira napake iz globokega audita. Ne širi scope-a v performance ali Notion canvas, razen če je majhen popravek potreben za pravilno testiranje.

</specifics>

<deferred>
## Deferred Ideas

- Local AI timeout/cancellation in globoka generated-config validacija sta del Phase 4.
- Payload/bundle optimizacija je Phase 2.
- Modal/a11y polish in nova postavitev sta Phase 3–5.

</deferred>
