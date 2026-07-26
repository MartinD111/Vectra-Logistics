---
phase: 38
slug: ai-authored-draft-plugins
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-07-26
approved: 2026-07-26
---

# Phase 38 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework (API)** | Node built-in `node:test` + `node:assert/strict`, run via `ts-node/register` |
| **Framework (workspaces frontend)** | Plain `node:assert` smoke scripts, no test-runner config, invoked individually via `npx tsx <file>.test.ts` (confirmed convention: `manifest.test.ts`, `actionKindsDrift.test.ts`, `durableAction.test.ts` all use this shape) |
| **Config file** | none for either app — API: `package.json` script `node --require ts-node/register --test src/**/*.test.ts`; frontend: no aggregate runner exists, each file is invoked individually |
| **Quick run command** | API (scoped): `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` (or `plugins.repository.test.ts`) · Frontend (scoped): `npx tsx <touched-file>.test.ts` |
| **Full suite command** | API: `npm test --workspace @vectra/api` · Frontend: no aggregate command — run every touched `apps/workspaces` `*.test.ts` file individually, plus `npm --prefix apps/workspaces run build` |
| **Estimated runtime** | ~60-120 seconds (API full suite) + a few seconds per individual frontend `npx tsx` script |

---

## Sampling Rate

- **After every task commit:** Run the task's own `<verify><automated>` command (scoped to the file(s) it touches).
- **After every plan wave:** Run `npm test --workspace @vectra/api` (full API suite) + manually run every touched `apps/workspaces` `*.test.ts` file individually + `npm --prefix apps/workspaces run build`.
- **Before `/gsd:verify-work`:** Full suite (API + all touched frontend `*.test.ts` files + both `npm run build` commands) must be green.
- **Max feedback latency:** 120 seconds.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 38-01-01 | 01 | 1 | AIP-01 | T-38-01a | `AuthorPluginSchema` keeps `manifest` opaque/passthrough; no second server-side structural validator is introduced; `pluginId` is regex-bounded | type-check (build-level; behavior asserted via acceptance criteria, no dedicated runtime test file for this task) | `npm --prefix apps/api run build` | ✅ (existing dto file, extended) | ⬜ pending |
| 38-01-02 | 01 | 1 | AIP-01 | T-38-01b / T-38-01c | `insertVersion()`'s `publisherCompanyId` param is faithfully passed through, never coerced to `null`; no `ON CONFLICT` so a genuine collision surfaces as a real constraint error | unit (API), tdd | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.repository.test.ts` | ❌ W0 (new cases added to existing file) | ⬜ pending |
| 38-02-01 | 02 | 2 | AIP-02, AIP-03 | T-38-02a / T-38-02b / T-38-02c / T-38-02e / T-38-02h | `confirmed_action_kinds` forced to `[]` unconditionally (D-09); `publisher_company_id` = tenant id, never null; `manifest.id`/`version` overwritten server-side; `insertVersion()`'s call shape structurally identical across origins (Test 10, Warning 4); 23505→409 is a race-safety net only, never a normal-path block (D-13) | unit (API), tdd | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` | ❌ W0 (new cases added to existing file) | ⬜ pending |
| 38-02-02 | 02 | 2 | AIP-03 | T-38-02d | Declared action set for `grantCapabilities()` always re-derived server-side from `plugin_versions.declared_action_kinds`, never from a client body; `pinned_version`/`pinned_version_id` left unchanged (no silent version bump) | unit (API), tdd | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` | ❌ W0 (new cases added to existing file) | ⬜ pending |
| 38-02-03 | 02 | 2 | AIP-02, AIP-03 | T-38-02f / T-38-02g | `POST /author` and `POST /installs/:id/grant-capabilities` registered before `/:id/*` wildcards (T-37-14 convention); `POST /author` gated `program.build`, grant-capabilities gated `workspace.admin` | build + manual source-order trace | `npm --prefix apps/api run build` | ✅ (existing controller/routes files, extended) | ⬜ pending |
| 38-03-01 | 03 | 1 | AIP-02, AIP-03 | T-38-03a | `flattenInstallDetail()` correctly unwraps the true `PluginInstallDetail` wire shape so `install_id`/`origin`/`pinned_version` are never `undefined` when passed to state-changing mutations (uninstall/upgrade/grant-capabilities) | unit (frontend), tdd | `npx tsx apps/workspaces/src/lib/api/plugins.api.test.ts` | ❌ W0 (new file) | ⬜ pending |
| 38-03-02 | 03 | 1 | AIP-02, AIP-03 (D-13) | T-38-03b | `suggestUniquePluginId()` is deterministic, monotonic, and terminates; documented as a client-side UX courtesy, not the authoritative uniqueness boundary | unit (frontend), tdd | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/idSuffix.test.ts` | ❌ W0 (new file) | ⬜ pending |
| 38-04-01 | 04 | 1 | AIP-01 | T-38-04a / T-38-04b | Closed durable-action vocabulary is interpolated from `IMPLEMENTED_DURABLE_ACTION_KINDS` (imported, never hand-duplicated); `parseGeneratedManifest()` never calls `validateManifest()` — structural validation stays the caller's job | unit (frontend), tdd | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` | ❌ W0 (new file) | ⬜ pending |
| 38-05-01 | 05 | 3 | AIP-01, AIP-02 | T-38-05a / T-38-05b / T-38-05c / T-38-05e | `validateManifest()` called unmodified before any preview; JSON-parse and validation failures render through one unified error branch (D-05/D-07); Save never surfaces an id-collision as a user-facing error — `authorSave.ts`'s pure functions (`buildAuthorPayload`, `classifySaveError`, `nextIdAfterCollision`, `MAX_COLLISION_RETRIES`) drive a bounded, transparent retry loop (D-13, unconditional incl. user-edited ids) | unit (frontend, pure functions), tdd + build (component DOM/JSX wiring itself is build-checked only; live interaction coverage is the 38-07 checkpoint) | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/authorSave.test.ts && npm --prefix apps/workspaces run build` | ❌ W0 (authorSave.test.ts is new; AiPluginAuthoring.tsx has no dedicated component test) | ⬜ pending |
| 38-05-02 | 05 | 3 | AIP-01 | — | Entry point visible in the palette regardless of installed-plugin count; no other builder behavior modified | build | `npm --prefix apps/workspaces run build` | ✅ (existing file, extended) | ⬜ pending |
| 38-06-01 | 06 | 3 | AIP-03 | T-38-06a | `needsGrantCapabilities()` strictly scopes the Grant-capabilities affordance to `origin === 'ai'` installs with a declared-but-not-fully-granted durable action | unit (frontend), tdd | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.test.ts` | ❌ W0 (new file) | ⬜ pending |
| 38-06-02 | 06 | 3 | AIP-03 | T-38-06b / T-38-06c | Grant mutation sends only `installId`; the actual grant set is entirely server-derived; the whole affordance inherits the card's existing `isAdmin` gate (no separate/weaker gate introduced) | build | `npm --prefix apps/workspaces run build` | ✅ (existing file, extended) | ⬜ pending |
| 38-07-01 | 07 | 4 | AIP-01, AIP-02, AIP-03 | T-38-07 | Full flow composes live end-to-end: AI output validated with no bypass → zero-grant company-local install → explicit human grant; id-collision on a user-edited id (step 8) is retried transparently, never surfaced as an error | manual (human-verify checkpoint) | N/A — manual checkpoint, 8 numbered steps in `<how-to-verify>` | N/A | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements. Every `❌ W0` row above is created INLINE by its own owning task — every `tdd="true"` task in this phase writes its RED test(s) as part of the task itself (per that task's own `<behavior>` block), not as a separate pre-implementation Wave-0 scaffolding step. No new test framework or config install is needed: `node:test` (API, via `ts-node/register`) and `npx tsx` + plain `node:assert` (frontend) are both already fully wired and used by this phase's immediate predecessor (Phase 37).

- [x] No dedicated Wave 0 pre-step required — confirmed against RESEARCH.md's own "Wave 0 Gaps" list: every gap it names (new `authorAndInstall()`/`grantCapabilities()` cases in `plugins.service.test.ts`; new `insertVersion()` cases in `plugins.repository.test.ts`; new frontend smoke tests for the id-suffix and unified-failure-branch pure functions) is satisfied by a task's own inline TDD behavior list in Plans 38-01, 38-02, 38-03, 38-04, and 38-05 (the last of these covers the id-collision-retry pure functions added during this revision, `authorSave.ts`).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Live end-to-end generate → preview → save → grant flow against a real AI provider, real Postgres, and a real browser session | AIP-01, AIP-02, AIP-03 | No plan in this phase exercises a real LLM call or a real database write — every automated test in Plans 38-01 through 38-06 runs against mocked repository/query layers or pure functions; only a live run proves the pieces actually compose | Plan 38-07 Task 1, `<how-to-verify>` steps 1-7 |
| Id-collision on a user-edited id is retried transparently with zero visible error (D-13 live proof) | AIP-02 (D-13) | `authorSave.test.ts` (Plan 38-05) proves the retry loop's pure logic (classification, next-id computation, termination) in isolation, but only a live Save click against the real `POST /author` 409 path proves the component's retry wiring actually fires and the user never sees an error | Plan 38-07 Task 1, `<how-to-verify>` step 8 |
| Durable-action button reaching the backend only after an explicit grant | AIP-03 | Requires a live, running mini-program with an actual durable-action-wired button and a real click | Plan 38-07 Task 1, `<how-to-verify>` step 7 (marked optional if no suitable active workflow is readily available — the grant panel closing without error is the minimum bar) |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies (13 of 13 tasks across all 7 plans; Task 38-07-01 is the phase's designated manual-only checkpoint, consistent with this repo's established per-phase live-verification pattern — Phase 36's 36-03, Phase 37's 37-05)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify (only one manual task exists in the entire phase, and it is the final task)
- [x] Wave 0 covers all MISSING references (see "Wave 0 Requirements" above — every RESEARCH.md-identified gap is satisfied inline by its owning task's TDD behavior list)
- [x] No watch-mode flags (every command above is a single-run `node --test` or `npx tsx` invocation)
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-07-26
