---
phase: 01-correctness-persistence-ai-access-baseline
verified: 2026-10-07T21:48:22Z
status: human_needed
score: 12/12 must-haves verified
---

# Phase 1: Correctness, Persistence & AI Access Baseline Verification Report

**Phase Goal:** Resolve the confirmed compile/runtime regressions and ensure reliable page autosave and safe AI use for authorized users.
**Verified:** 2026-10-07T21:48:22Z
**Status:** human_needed

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|---|---|---|
| 1 | Workspace typecheck, critical lint, Control Tower smoke coverage, and AI generator vocabulary coverage expose no confirmed Phase 1 regression. | ✓ VERIFIED | `npm run typecheck:web` passed; Workspaces lint exited 0; focused Control Tower and AI generator tests passed. Lint warnings are in unrelated files. |
| 2 | Marker hooks run in stable order when coordinates are absent or invalid. | ✓ VERIFIED | Both marker components call `useMemo` before their finite-coordinate guards in `LoadMarker.tsx`; workspace lint passed. |
| 3 | AI prompt action vocabulary matches the manifest and rejects unknown tokens. | ✓ VERIFIED | Prompt derives from `IMPLEMENTED_DURABLE_ACTION_KINDS`; the test compares the complete token set to that manifest set and passed. |
| 4 | An authenticated same-company non-admin can read AI capability metadata, while config writes remain admin-only and secret-free. | ✓ VERIFIED | Route test passed; source confirms authenticated GET, company derived from `req.user`, admin-only POST, and `AiConfigPublic` allowlist mapping. |
| 5 | Cloud completions remain server-proxied and local completions remain browser-direct. | ✓ VERIFIED | `useAi` routes local provider requests through `completeLocal` and cloud requests through the API; focused source review and workspace typecheck passed. |
| 6 | Consecutive edits are serialized and only the latest acknowledged revision reports Saved. | ✓ VERIFIED | Four queue tests passed, including serialization and stale Saved suppression; page editor routes canvas and header patches through the queue. |
| 7 | Failed saves preserve draft fields and can be retried with the approved feedback. | ✓ VERIFIED | Queue retry/merge test passed; page renders the specified alert copy and a keyboard-operable Retry save button. Browser-level interaction remains in UAT below. |
| 8 | Page and session changes cannot seed or show stale editor state. | ✓ VERIFIED | Editor is keyed by project, page, and session identity; seeding waits for the page save-group drain and reads the identity-scoped query cache. Queue remount tests passed. |
| 9 | Save status and retry feedback follow the approved UI contract without disabling editing. | ✓ VERIFIED | Source contains Pending/Saving/Saved labels, polite `role="status"`, error `role="alert"`, required retry copy/button, and leaves the canvas rendered. |
| 10 | A page cannot use a parent outside the caller's company/project or itself. | ✓ VERIFIED | Service uses `findPageForCompany`, checks project and company before writes, rejects self-parent with 400, and tests rejection before writes. |
| 11 | Same-project parents remain valid and explicit null removes a parent. | ✓ VERIFIED | Parent service tests assert accepted create/update scope and explicit-null unparenting. |
| 12 | Activity queries with different row limits use distinct cache entries. | ✓ VERIFIED | `projectActivityQueryKey` includes `limit`; its focused test proves limits 20 and 100 differ; the hook forwards the same limit to the request. |

**Score:** 12/12 must-haves verified. The integrated browser lifecycle check is recorded as a remaining manual verification item, so the phase status is `human_needed`.

### Required Artifacts

| Artifact | Expected | Status | Details |
|---|---|---|---|
| `apps/workspaces/src/components/maps/LoadMarker.tsx` | Unconditional hooks and post-hook coordinate guards | ✓ EXISTS + SUBSTANTIVE | Both marker render paths call `useMemo` before invalid-coordinate returns. |
| `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` | Manifest-derived vocabulary check | ✓ EXISTS + SUBSTANTIVE | Exact set comparison detects unknown `action.*` prompt tokens. |
| `apps/api/src/domains/ai/ai.routes.test.ts` | AI config auth and redaction regression coverage | ✓ EXISTS + SUBSTANTIVE | HTTP checks cover authentication, company scope, response allowlist, and role-gated writes. |
| `apps/api/src/domains/ai/ai.service.ts` | Explicit public config mapping | ✓ EXISTS + SUBSTANTIVE | `toPublic` returns only provider/model/capability/local settings/timestamp. |
| `apps/workspaces/src/lib/projectPage/saveQueue.ts` | Serialized, revision-aware save queue | ✓ EXISTS + SUBSTANTIVE | Coalesces pending patches, retains failed fields, and advances saved revision only after successful acknowledgment. |
| `apps/workspaces/src/lib/projectPage/saveQueue.test.ts` | Queue race/retry/isolation tests | ✓ EXISTS + SUBSTANTIVE | Four active tests cover ordering, retry, page isolation, and same-page remount drain. |
| `apps/workspaces/src/app/projects/[id]/pages/[pageId]/page.tsx` | Page lifecycle and save feedback | ✓ EXISTS + SUBSTANTIVE | Effect-based post-drain seeding, session keying, queue wiring, unmount flush, exit warning, and accessible feedback are present. |
| `apps/api/src/domains/projects/projects.page-parent.test.ts` | Parent ownership regression tests | ✓ EXISTS + SUBSTANTIVE | Covers inaccessible/cross-project/self-parent rejection, valid parent, null unparenting, and rejection before writes. |
| `apps/api/src/domains/projects/projects.service.ts` | Fail-closed parent validation | ✓ EXISTS + SUBSTANTIVE | Company-scoped lookup and project check happen before repository writes. |
| `apps/workspaces/src/lib/hooks/projectActivityQueryKey.test.ts` | Distinct-limit query key test | ✓ EXISTS + SUBSTANTIVE | Pure key test asserts limits 20 and 100 do not alias. |

**Artifacts:** 10/10 pass the GSD artifact check.

### Key Link Verification

| From | To | Via | Status | Details |
|---|---|---|---|---|
| `aiGenerator.ts` | `manifest.ts` | Prompt serializes implemented action kinds | ✓ WIRED | Prompt imports and serializes `IMPLEMENTED_DURABLE_ACTION_KINDS`; focused test passed. |
| `ai.routes.ts` | `ai.service.ts` | Authenticated GET through controller | ✓ WIRED | Manually traced route → `getAiConfig` → `requireCompany` → `aiService.getConfig` → `toPublic`. GSD's pattern check had an invalid regex in the plan metadata; source wiring is present. |
| `useAi.ts` | `ai.api.ts` | Public config and cloud/local completion paths | ✓ WIRED | Hook consumes `AiConfigPublic`, calling browser-local completion for local and API completion for cloud. |
| Page editor | `saveQueue.ts` | Queued changes, retry, and flush | ✓ WIRED | Canvas and header changes enqueue; unmount and retry call `flush`. |
| `saveQueue.ts` | `useProjectPages.ts` | Queue mutation callback/cache path | ✓ WIRED | Page queue's save callback uses `update.mutateAsync`, which is the existing session-bound mutation path. |
| `projects.service.ts` | `projects.repository.ts` | Company-scoped parent lookup | ✓ WIRED | `assertPageParent` calls `findPageForCompany` and validates `project_id` before create/update. |
| `useProjects.ts` | `projects.api.ts` | Limit matches cache key and request | ✓ WIRED | The same `limit` is used in `projectActivityQueryKey(id, limit)` and `listActivity(id, { limit })`. |

**Wiring:** 7/7 manually verified. The automated key-link checker passed 6/7; its AI route pattern is malformed, which caused a checker error rather than a source-code gap.

## Requirements Coverage

| Requirement | Status | Blocking Issue |
|---|---|---|
| STAB-01 | ✓ SATISFIED | - |
| STAB-02 | ✓ SATISFIED | - |
| STAB-03 | ✓ SATISFIED | - |
| STAB-04 | ? NEEDS HUMAN | Queue and source-level checks pass; integrated rapid-edit/navigation and failed-save retry browser smoke remains pending. |
| STAB-05 | ✓ SATISFIED | - |

**Coverage:** 4/5 requirements fully signed off; STAB-04's interactive UAT remains.

## Behavioral Verification

| Check | Result | Detail |
|---|---|---|
| Focused web regression tests | ✓ PASS | 7 tests passed across Control Tower, AI generator, save queue, and activity query-key coverage. |
| Focused API regression tests | ✓ PASS | 18 tests passed across AI config routes and project parent/service behavior. The metrics test logged a caught local PostgreSQL `ECONNREFUSED`; it still passed and is unrelated to the changed behavior. |
| Workspace typecheck | ✓ PASS | `npm run typecheck:web` passed for Workspaces, Marketplace, and CMR. |
| Workspaces lint | ✓ PASS | `npm run lint --workspace @vectra/workspaces` exited 0. Existing warnings are in unrelated dispatch, profile, slash-trigger, EDI, mini-program, and image rendering files. |

Only focused phase tests were run, as specified by the plans; the full monorepo test suite was not run.

## Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
|---|---|---:|---:|---|---|---|
| `ControlTower.test.ts` | STAB-01 | Yes | 0 | No | Value/behavior | ✓ |
| `aiGenerator.test.ts` | STAB-01 | Yes | 0 | No | Value/behavior | ✓ |
| `ai.routes.test.ts` | STAB-03 | Yes | 0 | No | HTTP behavior and exact values | ✓ |
| `saveQueue.test.ts` | STAB-04 | 4 tests | 0 | No | Multi-step behavior | ✓ |
| `projects.page-parent.test.ts` | STAB-05 | 3 tests | 0 | No | Multi-step behavior and write assertions | ✓ |
| `projects.service.test.ts` | STAB-05 | Active focused cases | 0 | No | Value/behavior | ✓ |
| `projectActivityQueryKey.test.ts` | STAB-05 | Yes | 0 | No | Value | ✓ |

No disabled requirement tests or test fixture writes were found. No circular expected-value generation was found.

## Anti-Patterns Found

No TODO/FIXME/XXX, placeholder output, or log-only implementation blockers were found in the phase-modified files. `return null` in `LoadMarker.tsx` is the intended invalid-coordinate guard after hooks; empty callbacks in the save queue are optional notification defaults/test callbacks.

## Human Verification

### 1. Project page autosave lifecycle (pending)

**Test:** In an authenticated Workspaces session, open an existing project page, make two quick edits, navigate away while a save is pending, return, and confirm the newest content persisted and only then shows Saved. Then exercise a failed save and use Retry save.
**Expected:** The newest draft persists across navigation; stale acknowledgments do not show Saved; a failed save keeps the draft and dirty/error feedback visible, and retry succeeds.
**Why human:** The page-level browser smoke was not run because no authenticated app or browser tab was available. Queue ordering, retry behavior, component wiring, and rendered copy were checked programmatically and in source.

## Gaps Summary

No code gaps found. One interactive STAB-04 UAT item remains before treating the complete user-facing persistence flow as signed off.

## Decision Coverage

No trackable decisions in CONTEXT.md. (GSD decision-coverage checker result: `total: 0`, `honored: 0`, `not_honored: []`; non-blocking.)

## Verification Metadata

**Verification approach:** Goal-backward, using the four plan `must_haves` and focused plan verification evidence.
**Must-haves source:** `01-01-PLAN.md` through `01-04-PLAN.md` frontmatter.
**Automated checks:** 4 command groups passed; 0 failed. Artifact checks: 10/10. Key links: 7/7 after manual confirmation of the malformed AI-route pattern.
**Human checks required:** 1.
**Total verification time:** About 4 minutes, excluding the parallel focused checks.

---
*Verified: 2026-10-07T21:48:22Z*
*Verifier: GSD phase verifier*
