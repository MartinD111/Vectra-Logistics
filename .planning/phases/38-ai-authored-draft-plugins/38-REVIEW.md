---
phase: 38-ai-authored-draft-plugins
reviewed: 2026-07-26T00:00:00Z
depth: standard
files_reviewed: 20
files_reviewed_list:
  - apps/api/src/domains/plugins/dto/plugins.dto.ts
  - apps/api/src/domains/plugins/plugins.controller.ts
  - apps/api/src/domains/plugins/plugins.repository.test.ts
  - apps/api/src/domains/plugins/plugins.repository.ts
  - apps/api/src/domains/plugins/plugins.routes.ts
  - apps/api/src/domains/plugins/plugins.service.test.ts
  - apps/api/src/domains/plugins/plugins.service.ts
  - apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx
  - apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx
  - apps/workspaces/src/components/settings/InstalledPluginsCard.tsx
  - apps/workspaces/src/lib/api/plugins.api.test.ts
  - apps/workspaces/src/lib/api/plugins.api.ts
  - apps/workspaces/src/lib/hooks/usePluginInstalls.ts
  - apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts
  - apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.ts
  - apps/workspaces/src/lib/miniProgram/plugins/authorSave.test.ts
  - apps/workspaces/src/lib/miniProgram/plugins/authorSave.ts
  - apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.test.ts
  - apps/workspaces/src/lib/miniProgram/plugins/grantEligibility.ts
  - apps/workspaces/src/lib/miniProgram/plugins/idSuffix.test.ts
  - apps/workspaces/src/lib/miniProgram/plugins/idSuffix.ts
findings:
  critical: 1
  warning: 5
  info: 3
  total: 9
status: issues_found
---

# Phase 38: Code Review Report

**Reviewed:** 2026-07-26T00:00:00Z
**Depth:** standard
**Files Reviewed:** 20
**Status:** issues_found

## Summary

Reviewed the AI-authored draft-plugins feature end to end: backend DTO/controller/service/repository for `/api/v1/plugins*`, and the frontend authoring UI, install-management card, hooks, and the small pure `plugins/*.ts` helper modules (+ their smoke tests). The transaction/rollback discipline, tenant-scoping, and the "confirmed set must equal declared set" grant-safety invariant (install/upgrade/grantCapabilities) are all implemented carefully and match their test coverage.

The most significant issue found is a reachable data-integrity bug: `authorAndInstall()` never checks whether a candidate `pluginId` already resolves to an existing (in particular, *builtin*) plugin before persisting a company-scoped version + install row. Because the self-heal (`ensureBuiltinInstalls`) that back-fills builtin installs for new tenants is lazy (only triggered from `listInstalls()`), a tenant that authors-and-saves an AI plugin with a manually-edited id exactly matching a builtin id (e.g. `vectra.dedupe`) *before* that self-heal has ever run for them permanently shadows the real builtin — `ensureBuiltinInstalls()`'s `ON CONFLICT (tenant_id, plugin_id) DO NOTHING` will silently skip installing the true builtin from then on, with no error surfaced anywhere. See CR-01.

The rest of the findings are quality/robustness issues in the frontend authoring flow (a stale-closure bug in the id-collision retry loop, an un-cancelled in-flight save on Discard, and a fragile string-matching control-flow dependency) plus a couple of backend defense-in-depth gaps that are not independently exploitable given the closed `action_kind` enum enforced at action-invocation time.

## Critical Issues

### CR-01: `authorAndInstall()` can permanently shadow a builtin plugin for a not-yet-self-healed tenant

**File:** `apps/api/src/domains/plugins/plugins.service.ts:136-192` (also `apps/api/src/domains/plugins/plugins.repository.ts:270-292`)
**Issue:**
`authorAndInstall()` inserts a new `plugin_versions` row (`publisherCompanyId: tenantId`) and then a `plugin_installs` row for `parsed.data.pluginId`, relying entirely on DB uniqueness (`plugin_installs_tenant_plugin_uniq` on `(tenant_id, plugin_id)`) to reject a collision. It never checks whether `pluginId` already resolves to a *visible* plugin (in particular a builtin, `publisher_company_id IS NULL`) before writing.

Builtin installs are only backfilled for a tenant lazily, via `ensureBuiltinInstalls(tenantId)`, and that function is only called from `pluginsService.listInstalls()` (i.e. `GET /installs`, driven by `useListInstalls()` in `InstalledPluginsCard.tsx`). `AiPluginAuthoring.tsx`'s own flow never calls `listInstalls`/`useListInstalls` — it only calls `pluginsApi.listAvailable()` (`GET /plugins`, which reads `plugin_versions` directly and is unaffected by whether `plugin_installs` rows exist yet).

Reproduction:
1. A brand-new company's first action in the product is opening the mini-program builder and using "Generate with AI" (i.e. `ensureBuiltinInstalls` has never run for this tenant — `RuntimeProvider`'s fire-and-forget `hydrateInstalledPlugins()` call races the same `listInstalls` self-heal but is not awaited before the user can act).
2. In the preview step, the user manually edits the (editable) "Plugin id" field to `vectra.dedupe` (a real builtin id) and clicks Save.
3. `insertVersion` succeeds (no conflict — the constraint is `(publisher_company_id, plugin_id, version)` and `publisher_company_id` differs from the builtin's `NULL`).
4. `insertInstall` also succeeds — the tenant has no existing `plugin_installs` row for `vectra.dedupe` yet — so the tenant's *only* install for `vectra.dedupe` now points at their own AI-authored version, not the builtin.
5. The next time `ensureBuiltinInstalls(tenantId)` runs (e.g. the first time the tenant opens Settings → Installed Plugins), its backfill `INSERT ... ON CONFLICT (tenant_id, plugin_id) DO NOTHING` silently no-ops, because a row for `(tenant_id, 'vectra.dedupe')` already exists.

The tenant can now never get the real "Deduplicate rows" builtin back through any UI path — there is no error, no warning, and no admin-facing remedy short of manual DB intervention.

**Fix:** Guard against this before writing, e.g. call `ensureBuiltinInstalls(tenantId)` at the top of `authorAndInstall()` (same self-heal-first ordering already used in `listInstalls()`), and/or explicitly check for an existing visible plugin with this id (via `getVersion`/`listVisiblePlugins`) and reject with 409 before ever calling `insertVersion`:
```ts
async authorAndInstall(ctx: RequestContext, body: unknown): Promise<PluginInstallDetail> {
  assertCapability(ctx, 'program.build');
  const tenantId = requireCompanyId(ctx);
  const userId = requireUserId(ctx);

  const parsed = AuthorPluginSchema.safeParse(body);
  if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

  // Self-heal FIRST so a not-yet-self-healed tenant can never claim a
  // builtin's plugin_id out from under its own future builtin install.
  await pluginsRepository.ensureBuiltinInstalls(tenantId);

  const existingVisible = await pluginsRepository.getVersion(tenantId, parsed.data.pluginId, '1.0.0')
    ?? await pluginsRepository.latestVersionFor(tenantId, parsed.data.pluginId);
  if (existingVisible) {
    throw new AppError(409, `Plugin id "${parsed.data.pluginId}" already exists — choose a different id`);
  }
  // ... existing insertVersion/insertInstall transaction unchanged
}
```

## Warnings

### WR-01: Id-collision retry loop's `triedIds` bookkeeping is broken by a stale closure

**File:** `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx:116-133`
**Issue:** `attemptSave()` recurses on collision:
```ts
async function attemptSave(id: string, attempt: number): Promise<void> {
  ...
  const next = nextIdAfterCollision(id, triedIds);
  setTriedIds((t) => [...t, id]);
  setPluginId(next);
  await attemptSave(next, attempt + 1);
```
`triedIds` is read from component state via closure. Because the recursive calls happen synchronously within the same event-handler invocation (no re-render occurs between them), every recursive call sees the *same, stale* `triedIds` value that was current when `onSave()` first fired (`setTriedIds` updates are batched/async and never observed mid-chain). `nextIdAfterCollision(id, triedIds)` therefore only ever sees `[]` (or whatever it was before the click), never the ids tried earlier in *this* chain. The retry sequence still terminates (each call always derives a new, distinct id relative to itself) but degrades into ugly nested suffixes (e.g. `foo-2`, `foo-2-2`, `foo-2-2-2`, ...) instead of a clean sequential `foo-2`, `foo-3`, `foo-4`. `authorSave.test.ts`'s Test 7 verifies the *pure* `nextIdAfterCollision` function accumulates correctly when the caller manually threads `triedIds` through a loop — it does not (and cannot) catch this component-level closure bug, since the component never actually does that threading correctly.
**Fix:** Thread the accumulated tried-ids list as a local variable through the recursive calls instead of relying on React state:
```ts
async function attemptSave(id: string, attempt: number, tried: string[]): Promise<void> {
  if (!manifest) return;
  try {
    const response = await authorPlugin.mutateAsync(buildAuthorPayload(id, manifest));
    pluginRegistry.hydrate([response.install.manifest]);
    close();
  } catch (e) {
    const classification = classifySaveError(e);
    if (classification.kind === 'collision' && attempt < MAX_COLLISION_RETRIES) {
      const nextTried = [...tried, id];
      const next = nextIdAfterCollision(id, nextTried);
      setTriedIds(nextTried);
      setPluginId(next);
      await attemptSave(next, attempt + 1, nextTried);
      return;
    }
    setSaveError(classification.message);
  }
}
// onSave(): await attemptSave(pluginId.trim(), 0, []);
```

### WR-02: "Discard" does not cancel an in-flight Save/retry chain

**File:** `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx:112-144`
**Issue:** `discard()` calls `close()` → `reset()` unconditionally, with no `disabled` guard and no cancellation of any in-flight `attemptSave()` recursion (unlike the "Regenerate"/"Save" buttons, which at least check `busy`/`saving`). If a user clicks "Discard" while a Save (possibly mid collision-retry) is still pending, the async chain keeps running against now-stale closures: it can still call `authorPlugin.mutateAsync`, `pluginRegistry.hydrate(...)`, and `close()` *after* the user believed they discarded the draft — silently installing the plugin anyway — or it can call `setSaveError`/`setPluginId`/`setTriedIds` after the user has already reopened the modal for an unrelated new draft, corrupting that fresh session's state.
**Fix:** Guard the Discard button with `disabled={saving}` (or track an `AbortController`/generation counter and have `attemptSave` bail out if the session was discarded/reset before acting on its result).

### WR-03: `durableAction.kind` is not validated against the implemented vocabulary server-side

**File:** `apps/api/src/domains/plugins/dto/plugins.dto.ts:35-50`, `apps/api/src/domains/plugins/plugins.service.ts:130-134`
**Issue:** `AuthorPluginSchema.manifest` is `.passthrough()`, and `authorAndInstall()` derives `declaredActionKinds` from `manifest.durableAction.kind` with only a `typeof kind === 'string'` check — no check against `IMPLEMENTED_DURABLE_ACTION_KINDS` (which the *client's* `validateManifest()` does enforce, but that check is bypassable by any direct API caller with `program.build`). An arbitrary string can therefore be written to `plugin_versions.declared_action_kinds`, and later `grantCapabilities()` will write that same arbitrary string into `installed_action_grants.action_kind`. This is not independently exploitable today because `POST /actions/invoke`'s `action_kind` is validated against the closed `z.enum(ACTION_KINDS)` in `actions.dto.ts`, so the bogus grant can never actually be used to invoke anything — but it is a real defense-in-depth gap and produces permanently-dead/garbage grant rows with no server-side rejection.
**Fix:** Re-validate `durableAction.kind` server-side against the same closed vocabulary before persisting (either reuse `IMPLEMENTED_DURABLE_ACTION_KINDS` from the workspaces app's manifest module logic, ported to the API, or intersect against `ACTION_KINDS` from `actions.types.ts`), rejecting with 400 on an unknown kind instead of silently persisting it.

### WR-04: Backend/frontend contract for "action set changed" relies on regex-matching a human-readable error string

**File:** `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx:92-104`
**Issue:**
```ts
onError: (e) => {
  const message = errMsg(e, 'Upgrade failed');
  if (/re-confirm/i.test(message)) {
    ...
  } else {
    setUpgradeError(message);
  }
},
```
The UI decides whether to open the re-confirmation panel by testing the backend's free-text 400 message for the substring "re-confirm". The backend's message text (`plugins.service.ts` upgrade(), around the D-04 branch: `` `This version's action set changed to [...] — re-confirm the exact new set before upgrading` ``) is not a stable, documented API contract — any future copy edit to that message silently breaks the confirm-upgrade flow (the user would just see a raw error with no path to actually complete the upgrade).
**Fix:** Have the backend return a structured signal (e.g. an `AppError` subtype/error code, or a JSON body field like `{ code: 'action_set_changed', declared: [...] }`) instead of relying on message-substring matching, and have the frontend branch on that field.

### WR-05: `AuthorPluginSchema.manifest` has no minimum structural shape check, only pinned identity fields

**File:** `apps/api/src/domains/plugins/dto/plugins.dto.ts:35-50`
**Issue:** The schema intentionally validates only `id`/`title`/`version`/`group` and passes everything else (`settingsSchema`, `uiSchema`, `logic`, `durableAction`, ...) through untyped/unchecked. This is a documented design choice (client's `validateManifest()` is the "real" check), but `authorPlugin` is gated only by `program.build` (any authenticated company member, not `workspace.admin`), and the persisted manifest is later rendered/executed by *other* users in the same company via `MiniProgramBuilder.tsx`/`PluginTransformRunner`. A caller that talks to `POST /author` directly (bypassing the workspaces app's `validateManifest()` entirely) can persist a manifest with a missing/malformed `logic`/`uiSchema`/`settingsSchema`, which will only fail (crash the builder, or throw at render/transform time) for whichever teammate later tries to add that block to a program — with no earlier, clearer error at authoring time.
**Fix:** At minimum, assert the passthrough fields the frontend's own `validateManifest()` treats as required (non-empty `uiSchema`/`settingsSchema` arrays, a well-formed `logic.kind`/`logic.source`) in `AuthorPluginSchema` itself, so structurally-broken manifests are rejected with a 400 at save time regardless of which client sent the request.

## Info

### IN-01: `.min(0)` on an array schema is a no-op

**File:** `apps/api/src/domains/plugins/dto/plugins.dto.ts:5`
**Issue:** `confirmed_action_kinds: z.array(z.string()).min(0)` — array length is always `>= 0`; `.min(0)` adds no constraint over the bare `z.array(z.string())`. Harmless but reads as if it were doing something.
**Fix:** Drop `.min(0)`, or replace the comment/intent with an explicit `.default([])` if the goal was to document "empty is fine."

### IN-02: Off-by-one against the documented `MAX_COLLISION_RETRIES` bound

**File:** `apps/workspaces/src/components/miniProgram/AiPluginAuthoring.tsx:116-133`, `apps/workspaces/src/lib/miniProgram/plugins/authorSave.ts:58-62`
**Issue:** `attemptSave` is first called with `attempt = 0`; the recursion guard is `attempt < MAX_COLLISION_RETRIES`. This allows attempts `0..20` inclusive to fire a network call (21 total), one more than `MAX_COLLISION_RETRIES = 20` suggests ("bounds a pathological/adversarial case" to 20).
**Fix:** Either start `attempt` at `1`, or change the guard to `attempt < MAX_COLLISION_RETRIES - 1`, so the total number of network attempts matches the documented bound.

### IN-03: `pluginsApi.listVersions` return type is `unknown[]`

**File:** `apps/workspaces/src/lib/api/plugins.api.ts:80`
**Issue:** `listVersions: (pluginId: string) => apiFetch<{ versions: unknown[] }>(...)` forces every future caller to cast. The comment marks this as "used by a future authoring UI," but weak typing here means the first real consumer inherits an `unknown[]` to narrow instead of a typed shape.
**Fix:** Type it against the same `PluginVersionRow`-shaped structure the backend actually returns (mirroring `AvailablePlugin`/`InstalledPlugin`'s existing typed shapes in this file).

---

_Reviewed: 2026-07-26T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
