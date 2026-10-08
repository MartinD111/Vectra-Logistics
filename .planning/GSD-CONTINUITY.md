# GSD kontinuiteta in pravila nadaljevanja

Usklajeno: 2026-10-08. Avtoritativna sta korenska `ROADMAP.md` in `STATE.md`; workstream ima svojo lokalno evidenco. Imena Gemini/Codex ne določajo številčenja ali dokončanosti faz.

## Zakaj sta obstajali fazi 94 in 1

| Obseg | Dokument | Številčenje | Dejanski status ob auditu |
|---|---|---|---|
| Platforma, v15.0 Automated Load Tendering Waterfall | `.planning/ROADMAP.md`, `.planning/phases/` | 93–97 | 93 ima verification; 94 ima tri summaryje, nima končnega verification, vseh šest UAT je pending |
| Workspace Notion & AI prenova, lokalni milestone v1.0 | `.planning/workstreams/workspace-notion-ai-rework/` | 1–5 | WS-01: štirje načrti izvedeni, verification `human_needed`; autosave HUMAN-UAT pending |
| Produkcijska priprava platforme, predlagani v16.0 | korenski roadmap in `PRODUCTION-REQUIREMENTS.md` | 98–111, pred tem varnostna vstavljena 94.1 | Načrtovano na podlagi audita; izvedba še ni začeta |

WS-01 ni globalna faza 1 in lokalni v1.0 ni ponovitev starega globalnega v1.0 CRM. Zgodovinskih imen datotek ne preštevilčujemo. V pogovoru vedno napiši `global 94` oziroma `workspace-notion-ai-rework / 01`.

## Ugotovljene neskladnosti

- Korenski STATE je pred auditom nosil `workstream: workspace-notion-ai-rework`, `Status: Not started`, `Current Phase: None`, čeprav je globalni roadmap v15 in je WS-01 že izveden. Posnetek je v `audits/2026-10-08-GSD-STATE-BEFORE.md`.
- `.planning/active-workstream` je vseboval `workspace-notion-ai-rework`; tudi init.plan-phase94.1 je zato ciljal lokalni roadmap in ni našel faze. Z uporabo skill-a `gsd-workstreams` in `gsd-sdk query workstream.set --clear` je privzeti cilj vrnjen na globalnega. Ponovni init.plan-phase94.1 najde root paths/context in init.milestone-op v15.0. Lokalni workstream ostaja nedotaknjen.
- Potrjen mehanizem v nameščenem SDK: `workstreamSet` ob izbiri imena kliče `syncRootStateMirror`, ki prepiše root STATE z lokalnim. To pojasni napačni root »Not started«; ni dokaz izgube source kode ali globalnega ponovnega začetka. Zato za lokalno delo uporabi izrecni `--ws`, ne named `workstream.set`, dokler SDK mirror vedenje ni posebej popravljeno/preverjeno.
- `PROJECT.md` je trdil, da je v14 arhiviran, vendar lokalni `milestones/` ne vsebuje v14 roadmapa/arhiva. Datoteke globalnih faz 87–92 so že pred auditom označene kot lokalno izbrisane. Ne obnovi, ne arhiviraj in ne potrdi izbrisov brez uskladitve obstoječega dela; Git še vsebuje zgodovino.
- Globalna faza 93 ima staro referenco na migracijo 021, v indexu pa je že pred auditom rename 021 → 087. Ledger uporablja filename; to je potrebno preveriti na nadgradnji stare baze.
- Globalni REQUIREMENTS je vse označeval `[ ]`, WS REQUIREMENTS tudi po verification. Audit ne enači summaryja z uspešnim sprejemnim testom.
- WS-02/03/04 imajo že kodo/teste oziroma implementation dokumente, vendar ne zaključene fazne evidence. Preveri obstoječe spremembe pred novim planiranjem; ne piši še enkrat istega canvasa/AI sistema.
- Quick task `261006-n0l` je imel plan za celotno verifikacijo, brez summaryja. Današnji rezultat je ločeno zabeležen pod `261008-bpf`.

## Protokol za vsako nadaljevanje

1. Preberi root `STATE.md`, root `ROADMAP.md`, morebitni `.planning/active-workstream`, ciljni workstream STATE in zadnji verification/UAT. Odsoten marker pomeni privzeti globalni kontekst.
2. Povej polni cilj: npr. `global 94.1 — varnostna osnova` ali `workspace-notion-ai-rework / 02 — performance`.
3. Preveri `git status --short`. Ohraniti je treba obstoječe staged/unstaged/untracked spremembe. Commita ne sestavi z `git add .`.
4. Globalni cilj: `gsd-sdk query workstream.set --clear`, nato preveri `gsd-sdk query init.plan-phase 94.1`. Lokalni cilj: npr. `gsd-sdk query init.plan-phase 2 --ws workspace-notion-ai-rework` in `/gsd-plan-phase 2 --ws workspace-notion-ai-rework`; preveri izhodne poti. Izrecni `--ws` ne zahteva root STATE mirror preklopa. Če runtime uporablja GSD_WORKSTREAM/session override, preveri tudi tega; marker clear sam ne zagotavlja konteksta brez init preverjanja.
5. Izvedba pomeni implementacijo in ciljne teste; verifikacija pomeni dokaz celotnega zahtevanega toka; UAT pomeni dokumentiran uporabniški sprejem. Statusi so ločeni.
6. Requirement zaključi samo s sledjo `requirement → source/plan → test evidence → verification/UAT`. Root STATE naj ostane agregat; workstream STATE ne kopiraj čez root.
7. Ob koncu navedi commit, spremembe, testne rezultate, preostale blokade in točen naslednji cilj. Časovne ocene popravi po dejanski izvedbi.

## Prvi naslednji korak

Globalna **94.1 — Production Safety Baseline**: zapri tenant/auth/webhook/assignment/kreditne blokade iz audita. Najprej ciljaj pogodbe in negativne/concurrency teste, nato implementacijo. Vzporedni produktni cilj je definicija persona tokov faze 98; avtomatskega tenderinga še ne razglasi za produkcijsko uporabnega.

WS-01 HUMAN-UAT ostane odprt. Izolirano preveri hitre zaporedne spremembe, navigacijo med shranjevanjem, neuspeh, retry in menjavo uporabnika. Današnji zeleni testi ne zapirajo tega browser UAT.
