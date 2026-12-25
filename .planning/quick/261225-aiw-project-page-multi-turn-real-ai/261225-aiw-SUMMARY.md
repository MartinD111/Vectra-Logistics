---
status: complete
completed: 2026-12-25
pilot_acceptance: human_needed
---

# Project page multi-turn Vectra AI and real Ollama verification

Upgraded project-page Vectra AI from single-shot proposals to a safe multi-turn workflow (`aiWorkflow.ts`), added `crm-clients` block support (`title` optional, extension fields redacted/preserved), added conversational UI + operation-type review badges, fixed React 18 save/stale-revision race conditions and Escape cancel focus loss, and verified with real unmocked local Ollama models (`qwen3:4b` and `gemma4:e2b`) plus isolated PostgreSQL `vectra_test` E2E browser testing.

## Real AI results (unmocked Ollama `http://127.0.0.1:11434`)

- **Total real Ollama HTTP calls executed:** 130 across Round 2 benchmark & probes (plus live E2E browser runs with `qwen3:4b` and `gemma4:e2b`) — 122 HTTP 200 valid JSON in Round 2, 7 intentional `S7` aborts, 1 un-schema'd `gemma4:e2b` baseline timeout.
- **`qwen3:4b` (14-case suite + targeted re-test):** **13 PASS, 0 FAIL, 1 SKIP** (S2-SL and S6-SL fixed after CRM/previousProposal prompt and repair-hint tightening).
- **`gemma4:e2b` (14-case suite + targeted re-test):** **12 PASS, 1 FAIL, 1 SKIP** (S2-SL, S4-SL, S5-SL fixed; only CLI S6-SL turn 2 failed, while browser E2E S6 passed).
- **Live real-AI browser E2E (`scripts/test-page-ai-real-browser.mjs`, Chromium + real API + `vectra_test` PostgreSQL):**
  - `gemma4:e2b`: **ALL PASS** (2 consecutive runs: S1/S5 3 proposed blocks, DB untouched → S6 multi-turn refinement → S7 in-flight cancel + recovery → S8 selective accept 2/3 → S9 Undo/Redo + save + reload + SQL check → 1280/390 light/dark).
  - `qwen3:4b`: **S1/S5 PASS** (3 blocks, DB untouched); **S6 turn 2 failed** (`Invalid destination or duplicate block ID.` after 1 retry), confirming our follow-up preservation guard keeps the prior 3-block proposal intact and restores the user message.
- **Full Workspace Pilot 110A (`scripts/test-workspace-pilot.mjs --restore --local-ai`):**
  - `gemma4:e2b` (`--restore --local-ai --local-model=gemma4:e2b`): **ALL 7/7 PASS** (page AI reject/follow-up/accept/Undo/Redo/save failure/reload recovery → Mini Program AI + 2 real XLSX imports/exports `2500 + 1200 = 3700 kg` → saved page & program link → lost completion recovery + pause/history → second-user & cross-tenant isolation + 390px mobile login → isolated PostgreSQL `pg_dump`/`pg_restore` → live Ollama `gemma4:e2b` page proposal, save & reopen).
  - `qwen3:4b` (`--local-ai --local-model=qwen3:4b`): **ALL 6/6 PASS** (same full workflow + live Ollama `qwen3:4b` page proposal, save & reopen).

## Automated & browser verification

- Full frontend suite (`node scripts/test-web.mjs`): **818/818 PASS** (805 Workspaces/shared UI, 2 Marketplace, 11 CMR).
- Focused AI/page suite: **134/134 PASS**.
- TypeScript (`apps/workspaces` `tsc --noEmit`): **0 errors**.
- Scoped ESLint: **0 errors, 0 warnings** in modified files (3 pre-existing `no-img-element` warnings in untouched files).
- Workspaces production build (`npm run build:workspaces`): **PASS**.
- Browser suites (360/390/768/1280/1440 × light/dark): `verify-page-ai-browser.mjs` **10/10 PASS**, `verify-navigation.mjs` **10/10 PASS**, `verify-save-browser.mjs` **10/10 PASS** (30/30 total).

- **Live Google Gemini (`gemini-3.8-flash`) authenticated browser run (`http://localhost:3001/w/vectra-hq/`):**
  - S1/S5 (`~4.0s`): generated 4 Slovenian blocks (`Heading 2`, `Callout`, `Table`, `To-do list`), `limitations: []`.
  - S6 (`8.8s`): multi-turn follow-up preserved conversation log and added `Voznik` table column + 4th checklist item (`Preveri CMR dokumente`).
  - S8/S9: selective apply (3 of 4), Undo/Redo, autosave, and full `page.reload()` preserved all 3 blocks (16 table cells).
  - S10 (`5.3s`): unsupported email + live GPS request returned 0 operations and 2 exact Slovenian limitations.
  - Disposable project `Gemini AI Test Temp` (`e2400fd2-b3f2-4507-8477-0f2d1f04def5`) deleted afterwards.

## Open items before production

- Improve turn-2 `previousProposal` block-ID/index reliability for smaller local models (`qwen3:4b` `S6-SL` and `gemma4:e2b` `S4/S5/S6`).
- UX polish: after partial apply of 3/4 changes, remaining unselected `insert` at index 3 stays visible as `Invalid destination` on stale `review.base` (safe/blocked, could auto-hide or rebase).
- Also in `AiProviderCard.tsx`, `Test connection` uses `maxTokens: 10` which returns `(empty response)` on thinking model `gemini-3.8-flash`.
- Existing global production blockers (auth/tenant/credit/deployment/UAT gates recorded in `STATE.md`) remain unchanged.
