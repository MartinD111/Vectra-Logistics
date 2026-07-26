---
phase: 38-ai-authored-draft-plugins
fixed_at: 2026-07-26T18:20:00Z
review_path: .planning/phases/38-ai-authored-draft-plugins/38-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 38: Code Review Fix Report

**Fixed at:** 2026-07-26T18:20:00Z
**Source review:** .planning/phases/38-ai-authored-draft-plugins/38-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 6 (1 critical, 5 warning)
- Fixed: 6
- Skipped: 0

## Fixed Issues

### CR-01: `authorAndInstall()` can permanently shadow a builtin plugin for a not-yet-self-healed tenant

**Files modified:** `apps/api/src/domains/plugins/plugins.service.ts`, `apps/api/src/domains/plugins/plugins.service.test.ts`
**Commit:** 8fef6f3
**Applied fix:** `authorAndInstall()` now calls `pluginsRepository.ensureBuiltinInstalls(tenantId)` first (same self-heal-first ordering `listInstalls()` already uses), then explicitly checks `pluginsRepository.latestVersionFor(tenantId, parsed.data.pluginId)` and rejects with 409 if any visible plugin (builtin or the tenant's own) already resolves to that id, before ever calling `insertVersion`. Added 2 new tests (self-heal-first ordering, 409-and-no-insertVersion-on-collision) and updated the 8 existing `authorAndInstall` tests to mock the two new repository calls.

### WR-01: Id-collision retry loop's `triedIds` bookkeeping is broken by a stale closure

**Files modified:** `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx`
**Commit:** f978e8c
**Applied fix:** `attemptSave()` now threads the accumulated tried-ids list through the recursive collision-retry calls as a local `tried: string[]` parameter instead of reading the `triedIds` state closure (which is always stale mid-chain, since the recursive calls happen synchronously with no re-render in between). `setTriedIds` is still called each attempt to keep the displayed state in sync, but is never read back inside the recursion.

### WR-02: "Discard" does not cancel an in-flight Save/retry chain

**Files modified:** `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx`
**Commit:** f4ed321
**Applied fix:** Added a `saveGenerationRef` counter, bumped by `reset()` (invoked by Discard, the header X, and the backdrop click alike). The generation captured at the start of `onSave()` is threaded through `attemptSave()`'s recursion; any in-flight Save whose generation no longer matches the current one becomes a no-op (never hydrates the registry, closes the modal, or mutates `saveError`/`pluginId`/`triedIds`/`saving` for a session the user has already left).

### WR-03: `durableAction.kind` is not validated against the implemented vocabulary server-side

**Files modified:** `apps/api/src/domains/plugins/dto/plugins.dto.ts`, `apps/api/src/domains/plugins/plugins.service.test.ts`
**Commit:** 7b748aa
**Applied fix:** Added a `DurableActionSchema` to `AuthorPluginSchema` that validates `manifest.durableAction.kind` against `z.enum(ACTION_KINDS)` (imported from `actions.types.ts` — the same closed vocabulary `POST /actions/invoke` already enforces), rejecting with 400 on an unknown kind before any write. Added a test verifying the 400 and that no transaction opens.

### WR-04: Backend/frontend contract for "action set changed" relies on regex-matching a human-readable error string

**Files modified:** `apps/api/src/core/errors/AppError.ts`, `apps/api/src/core/errors/errorHandler.ts`, `packages/api-client/src/client.ts`, `apps/api/src/domains/plugins/plugins.service.ts`, `apps/api/src/domains/plugins/plugins.service.test.ts`, `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx`
**Commit:** c1ae5f8
**Applied fix:** `AppError`/`ApiError` gained optional `code`/`details` fields (backward-compatible — every other existing call site across the codebase is unaffected). `plugins.service.ts::upgrade()`'s "action set changed" 400 now sets `code: 'action_set_changed'` and `details: { declared: declaredNew }`. `InstalledPluginsCard.tsx` now branches on `e.code === 'action_set_changed'` (falling back to the install's own manifest data only if `e.details.declared` is ever absent) instead of regex-testing the message string. Added a backend test asserting the structured `code`/`details.declared` on the 400.

### WR-05: `AuthorPluginSchema.manifest` has no minimum structural shape check, only pinned identity fields

**Files modified:** `apps/api/src/domains/plugins/dto/plugins.dto.ts`, `apps/api/src/domains/plugins/plugins.service.test.ts`
**Commit:** 8cbafc8
**Applied fix:** `AuthorPluginSchema.manifest` now requires `settingsSchema` (array), a non-empty `uiSchema` array, and a well-formed `logic.kind` (`'transform' | 'action'`) / non-empty `logic.source`, mirroring the fields the workspaces app's own `validateManifest()` already treats as required. A caller that bypasses client-side validation entirely (any direct `POST /author` caller with `program.build`) is now rejected with 400 at author time instead of only failing later, for a different teammate, at render/transform time. Updated the shared `authorBody()`/added `authorManifest()` test helper and 2 new tests (missing/empty `uiSchema`, malformed `logic`).

## Verification

- `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` — 34/34 pass
- `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.repository.test.ts` — 16/16 pass (unmodified, sanity check)
- `npm --prefix apps/api run build` (tsc) — clean, no errors
- `npm --prefix apps/workspaces run build` — `✓ Compiled successfully`; the build's final `next export` step fails on `/management`, `/marketplace`, `/notifications` with a pre-existing `No QueryClient set` prerender error that was independently confirmed present on the unmodified pre-fix baseline (verified via `git stash`) — unrelated to any of this session's changes and not touching any file this session modified.

---

_Fixed: 2026-07-26T18:20:00Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
