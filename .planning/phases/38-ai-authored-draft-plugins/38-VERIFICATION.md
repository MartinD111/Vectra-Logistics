---
phase: 38-ai-authored-draft-plugins
verified: 2026-07-26T16:19:30Z
status: passed
score: 3/3 must-haves verified
overrides_applied: 0
---

# Phase 38: AI-Authored Draft Plugins Verification Report

**Phase Goal:** AI can author new plugin manifests within the fixed vocabulary; they install company-local and unpublished by default with explicit human capability consent.
**Verified:** 2026-07-26T16:19:30Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP Success Criterion) | Status | Evidence |
|---|---|---|---|
| 1 | An AI-generated manifest is validated through the exact same `validateManifest()` path as a human-authored one, with no AI-only bypass, and the AI can only reference actions already in the fixed catalog. | VERIFIED | `AiPluginAuthoring.tsx` imports `validateManifest` from `manifest.ts` unmodified and calls it on the parsed AI output before any preview is shown (lines 23, 98-104); `parseGeneratedManifest()` (`aiGenerator.ts`) deliberately stops at JSON-syntax parsing and never re-implements structural checks (confirmed by grep: no `validateManifest` import in `aiGenerator.ts`). `buildAuthoringSystemPrompt()` interpolates `IMPLEMENTED_DURABLE_ACTION_KINDS` directly (never hand-duplicated) so the prompt's closed vocabulary can't drift. Server-side, `AuthorPluginSchema`'s `DurableActionSchema` independently re-validates `durableAction.kind` against `ACTION_KINDS` (closed enum, `actions.types.ts`) as defense-in-depth (WR-03 fix), rejecting unknown kinds with 400 before any DB write — verified test: `authorAndInstall rejects 400 ... when manifest.durableAction.kind is not in the closed ACTION_KINDS vocabulary (WR-03)` passes. |
| 2 | An AI-authored plugin installs company-local and unpublished (`origin: 'ai'`) by default, and can be promoted into Phase 39's submission flow without going through a second gate. | VERIFIED | `plugins.service.ts::authorAndInstall()` calls `insertVersion(client, { publisherCompanyId: tenantId, ... origin: 'ai' ... })` — never `null` (test: `authorAndInstall calls insertVersion with publisherCompanyId equal to the tenant id, never null` passes). `listVisiblePlugins()`'s `WHERE publisher_company_id IS NULL OR publisher_company_id = $1` predicate (`plugins.repository.ts:26-34`) structurally proves company-local visibility — no other tenant can see it. Test 10 (`authorAndInstall passes insertVersion exactly the documented key set — no phase-38-only extra field (AIP-02 structural proof)`) passes, proving an AI-authored `plugin_versions` row is byte-for-byte structurally identical to any other origin's row (only VALUES differ), so no second promotion gate exists. |
| 3 | An AI-authored plugin starts with a minimal default capability (no side-effecting actions); a human must explicitly grant specific actions before it can invoke them, via the same consent affordance as any other install. | VERIFIED | `authorAndInstall()` unconditionally calls `insertInstall(client, { ..., confirmedActionKinds: [] })` and never calls `replaceInstallGrants()` (tests: `authorAndInstall always forces confirmedActionKinds to [] even when the manifest declares a durableAction (D-09)` and `authorAndInstall never calls replaceInstallGrants — zero grant rows for an AI-authored install` both pass). `grantCapabilities()` (admin-gated `workspace.admin`, same as `install()`/`upgrade()`/`uninstall()`) re-derives the grant set server-side from `plugin_versions.declared_action_kinds`, never client input (test: `grantCapabilities always writes the server-derived declared_action_kinds ... never client input` passes). `InstalledPluginsCard.tsx`'s "Grant capabilities" button/confirm-panel reuses the exact same two-step consent UI pattern as the existing Upgrade flow, gated by `needsGrantCapabilities()` (5/5 tests pass) and scoped inside the card's existing `if (!isAdmin) return null;` gate. |

**Score:** 3/3 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|---|---|---|---|
| `apps/api/src/domains/plugins/dto/plugins.dto.ts` | `AuthorPluginSchema` (passthrough manifest + pinned identity fields + WR-05 minimum shape + WR-03 durableAction vocabulary check) | VERIFIED | Exists, exports `AuthorPluginSchema`/`AuthorPluginDto`; no stray `GrantCapabilitiesSchema`. |
| `apps/api/src/domains/plugins/plugins.repository.ts` | `insertVersion()` — first-ever `plugin_versions` INSERT | VERIFIED | Exists; no `ON CONFLICT`; correctly derives semver parts; `publisherCompanyId` passed through unmodified. 16/16 repository tests pass. |
| `apps/api/src/domains/plugins/plugins.service.ts` | `authorAndInstall()`, `grantCapabilities()` | VERIFIED | Both implemented, correctly gated (`program.build` / `workspace.admin`), transactional, CR-01 self-heal-first collision guard present. 34/34 service tests pass. |
| `apps/api/src/domains/plugins/plugins.controller.ts` | `authorPlugin`, `grantInstallCapabilities` handlers | VERIFIED | Both exported, wrapped in `asyncHandler`, correct response shapes. |
| `apps/api/src/domains/plugins/plugins.routes.ts` | `POST /author`, `POST /installs/:id/grant-capabilities`, correctly ordered | VERIFIED | Both routes registered before the `/:id/*` wildcards, correctly capability-gated. |
| `apps/workspaces/src/lib/api/plugins.api.ts` | `author()`, `grantCapabilities()`, `flattenInstallDetail()` (Phase 37 wire-shape fix) | VERIFIED | All present; `listInstalls`/`install`/`upgrade`/`author`/`grantCapabilities` all route through `flattenInstallDetail()`. 2/2 tests pass. |
| `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` | `useAuthorPlugin()`, `useGrantCapabilities()` | VERIFIED | Both present, invalidate `['plugins','installs']` on success. |
| `apps/workspaces/src/lib/miniProgram/plugins/idSuffix.ts` | `suggestUniquePluginId()` | VERIFIED | Pure, deterministic. 5/5 tests pass. |
| `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.ts` | `buildAuthoringSystemPrompt()`, `parseGeneratedManifest()` | VERIFIED | Both present; prompt embeds closed vocabulary via import, not duplication. 6/6 tests pass. |
| `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx` | Generate → validate → preview/edit-id → save modal | VERIFIED | 304 lines; full flow implemented; WR-01 (stale-closure) and WR-02 (discard cancellation via `saveGenerationRef`) fixes present and correct. |
| `apps/workspaces/src/lib/miniProgram/plugins/authorSave.ts` | `buildAuthorPayload`, `classifySaveError`, `nextIdAfterCollision`, `MAX_COLLISION_RETRIES` | VERIFIED | Pure module, no JSX/hooks. 7/7 tests pass. |
| `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx` | `<AiPluginAuthoring />` entry point in palette | VERIFIED | Rendered unconditionally (not gated on `plugins.length > 0`), per grep at line 149. |
| `apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.ts` | `needsGrantCapabilities()` | VERIFIED | Pure, dependency-free. 5/5 tests pass. |
| `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` | Grant-capabilities button + confirm panel | VERIFIED | Wired via `needsGrantCapabilities()`; mirrors existing Upgrade two-step consent pattern exactly; WR-04 structured-error branch (`e.code === 'action_set_changed'`) present. |

### Key Link Verification

| From | To | Via | Status | Details |
|---|---|---|---|---|
| `plugins.routes.ts` | `plugins.controller.ts::authorPlugin` | `router.post('/author', requireCapability('program.build'), authorPlugin)` | WIRED | Confirmed at routes.ts:31, positioned before `/:id/*` wildcards. |
| `plugins.routes.ts` | `plugins.controller.ts::grantInstallCapabilities` | `router.post('/installs/:id/grant-capabilities', requireCapability('workspace.admin'), ...)` | WIRED | Confirmed at routes.ts:23, before `DELETE /installs/:id`. |
| `plugins.service.ts::authorAndInstall` | `plugins.repository.ts::insertVersion / insertInstall` | Single `db.connect()`/BEGIN/COMMIT/ROLLBACK transaction, same `PoolClient` | WIRED | Confirmed by source read + passing test "runs insertVersion + insertInstall on the SAME client inside one transaction". |
| `AiPluginAuthoring.tsx` | `useAi.ts::useAiComplete` | `complete({ system, prompt, json: true, maxTokens })` | WIRED | Confirmed; no direct `apiFetch('/api/v1/ai/complete'` call exists in the file (grep-confirmed). |
| `AiPluginAuthoring.tsx` | `manifest.ts::validateManifest` | Direct call on parsed AI output, unmodified | WIRED | Confirmed at line 98, unmodified import. |
| `AiPluginAuthoring.tsx` | `usePluginInstalls.ts::useAuthorPlugin` | `mutateAsync(buildAuthorPayload(...))`, transparently retried on 409 per D-13 | WIRED | Confirmed at `attemptSave()`, D-13 collision retry loop present and tested. |
| `AiPluginAuthoring.tsx` | `registry.ts::pluginRegistry` | `pluginRegistry.hydrate([response.install.manifest])` after save | WIRED | Confirmed — hydrates from server-echoed manifest, not local pre-save copy. |
| `InstalledPluginsCard.tsx` | `usePluginInstalls.ts::useGrantCapabilities` | `mutate(confirmGrant.installId, ...)` | WIRED | Confirmed at line 143. |
| `plugins.api.ts` | `AppError`/`ApiError` structured code | `RawInstallDetail` → `flattenInstallDetail()`; `e.code === 'action_set_changed'` branch | WIRED | End-to-end trace confirmed: `AppError` (code/details) → `errorHandler.ts` (serializes code/details) → `client.ts::ApiError` (parses code/details) → `InstalledPluginsCard.tsx` (branches on `e.code`). |

### Code Review Fix Verification (38-REVIEW.md / 38-REVIEW-FIX.md)

All 6 findings in scope (1 critical, 5 warning) were independently re-verified against the live codebase, not just the fix report's claims:

| ID | Finding | Claimed Fix Commit | Verified Landed? | Evidence |
|---|---|---|---|---|
| CR-01 | `authorAndInstall()` could permanently shadow a builtin plugin | 8fef6f3 | YES | `authorAndInstall()` calls `ensureBuiltinInstalls(tenantId)` first, then `latestVersionFor()` and rejects 409 on any visible collision, before `insertVersion()`. 2 new tests pass. |
| WR-01 | Stale-closure bug in id-collision retry `triedIds` | f978e8c | YES | `attemptSave()` now threads `tried: string[]` as a local parameter, never reads `triedIds` state mid-recursion. |
| WR-02 | Discard doesn't cancel in-flight Save | f4ed321 | YES | `saveGenerationRef` counter bumped by `reset()`; `attemptSave()` checks `generation !== saveGenerationRef.current` before hydrating/closing/setting state. |
| WR-03 | `durableAction.kind` not validated server-side | 7b748aa | YES | `DurableActionSchema` in `plugins.dto.ts` validates against `z.enum(ACTION_KINDS)`; test "rejects 400 ... WR-03" passes. |
| WR-04 | Fragile regex-matching of error message string | c1ae5f8 | YES | `AppError`/`ApiError` carry structured `code`/`details`; `errorHandler.ts` serializes them; `InstalledPluginsCard.tsx` branches on `e.code === 'action_set_changed'`. |
| WR-05 | No minimum structural shape check on `manifest` | 8cbafc8 | YES | `AuthorPluginSchema.manifest` requires `settingsSchema` array, non-empty `uiSchema`, well-formed `logic.kind`/`logic.source`. 2 tests pass. |

### Behavioral Spot-Checks / Automated Test Execution

All claimed-passing test suites were independently re-run in this verification session (not taken on the SUMMARY's word):

| Suite | Command | Result | Status |
|---|---|---|---|
| Backend service tests | `node --require ts-node/register --test src/domains/plugins/plugins.service.test.ts` (apps/api) | 34/34 pass | PASS |
| Backend repository tests | `node --require ts-node/register --test src/domains/plugins/plugins.repository.test.ts` (apps/api) | 16/16 pass | PASS |
| Frontend authorSave tests | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/authorSave.test.ts` | 7/7 pass | PASS |
| Frontend plugins.api tests | `npx tsx apps/workspaces/src/lib/api/plugins.api.test.ts` | 2/2 pass | PASS |
| Frontend idSuffix tests | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/idSuffix.test.ts` | 5/5 pass | PASS |
| Frontend aiGenerator tests | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` | 6/6 pass | PASS |
| Frontend grantEligibility tests | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.test.ts` | 5/5 pass | PASS |
| API build | `npm --prefix apps/api run build` (tsc) | exit 0, no errors | PASS |
| Workspaces build | `npm --prefix apps/workspaces run build` (next build) | exit 0, "Compiled successfully", all 29 pages generated | PASS |

### Probe Execution

Not applicable — this phase does not declare or reference any `scripts/*/tests/probe-*.sh` migration/tooling probes. SKIPPED (no runnable entry points of that kind).

### Requirements Coverage

| Requirement | Source Plan(s) | Description | Status | Evidence |
|---|---|---|---|---|
| AIP-01 | 38-01, 38-04, 38-05, 38-07 | AI-generated manifests validated through the exact same `validateManifest()` path, no AI-only bypass, closed action catalog only | SATISFIED | See Truth #1 above; `AuthorPluginSchema` passthrough + `validateManifest()` reuse + `DurableActionSchema` defense-in-depth. |
| AIP-02 | 38-02, 38-03, 38-05, 38-07 | AI-authored plugins install company-local and unpublished (`origin: 'ai'`) by default, promotable without a second gate | SATISFIED | See Truth #2 above; `publisherCompanyId` never null, structural key-set parity test. |
| AIP-03 | 38-02, 38-06, 38-07 | Minimal default capability; explicit human grant via same consent affordance | SATISFIED | See Truth #3 above; zero-grant-by-default + `grantCapabilities()` + `InstalledPluginsCard.tsx` UI. |

No orphaned requirements — REQUIREMENTS.md's Phase-38 traceability table (lines 127-129) maps AIP-01/02/03 to Phase 38 exclusively, and all three appear in at least one plan's `requirements:` frontmatter (38-01, 38-02, 38-03, 38-04, 38-05, 38-06, 38-07).

### Anti-Patterns Found

None. Grep scan for `TBD`/`FIXME`/`XXX`/`TODO`/`HACK`/`PLACEHOLDER`/"not yet implemented"/"coming soon" across every phase-38-modified file (`apps/api/src/domains/plugins/**`, `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx`, `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx`, `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx`, `apps/workspaces/src/lib/miniProgram/plugins/**`, `apps/workspaces/src/lib/api/plugins.api.ts`, `apps/workspaces/src/lib/hooks/usePluginInstalls.ts`) returned zero matches. No stub returns (`return null`/`return {}`/`=> {}`), no hardcoded-empty-data anti-patterns found flowing to rendered output.

Two pre-existing INFO-level findings from 38-REVIEW.md (IN-01: no-op `.min(0)`, IN-03: `listVersions` returns `unknown[]`) remain unfixed — this is expected and acceptable, as 38-REVIEW-FIX.md's scope was explicitly limited to the 1 critical + 5 warning findings (info-level findings are non-blocking by design in this project's review process).

### Human Verification Required

None outstanding. Plan 38-07 was a `checkpoint:human-verify` gate (per GSD's escalation-gate pattern) that required a live operator to run all 8 steps of the end-to-end flow (generate → preview → save → grant → duplicate-id collision) against a real running API + Postgres + workspaces frontend, and the operator's affirmative response ("approve") was recorded as the resume-signal in `38-07-SUMMARY.md`. This is a genuine human-in-the-loop gate distinct from an agent's self-reported claim — the workflow could not have proceeded past this checkpoint without actual human interaction. Combined with this session's independent re-run of every automated test suite and a full build of both apps, no further human verification is required.

### Gaps Summary

No gaps found. All three ROADMAP Phase 38 success criteria are independently verified against the live codebase (not SUMMARY.md narrative): the AI-authoring write path is real, transactional, tenant-scoped, zero-grant-by-default, and structurally promotable without a second gate; the human-consent grant affordance is real and reuses the existing upgrade-confirm UI pattern; and the code-review fix report's 6 claimed fixes (1 critical, 5 warning) were each independently re-verified as landed in the actual source (not just claimed) with passing regression tests. All 70 phase-38 unit tests pass (34 backend service + 16 backend repository + 20 frontend pure-module tests), and both the API and Workspaces apps build cleanly.

---

_Verified: 2026-07-26T16:19:30Z_
_Verifier: Claude (gsd-verifier)_
