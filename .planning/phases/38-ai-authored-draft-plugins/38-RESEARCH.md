# Phase 38: AI-Authored Draft Plugins - Research

**Researched:** 2026-07-26
**Domain:** Extending an existing DDD `plugins` domain (Express/Zod/pg) with an AI-authoring transaction, plus a frontend generate/preview/save UI built on an existing manifest-validation + registry-hydration seam. No new external packages.
**Confidence:** HIGH — every claim below is grounded in a direct read of the live, shipped Phase 37 code (not training-data recall of a generic plugin system).

## Summary

Phase 37 shipped a complete, working `plugins` domain: immutable `plugin_versions` rows, per-tenant `plugin_installs` (one row per plugin per tenant, pinned version), and `installed_action_grants` (now install-scoped via `plugin_install_id`). `plugins.service.ts::install()` already enforces "confirmed action kinds must exactly equal declared action kinds" via `actionSetsEqual()`, and there is currently **no** method anywhere that creates a new `plugin_versions` row — Phase 37 only ever *reads* pre-seeded versions (4 builtins seeded by migration `031_plugins.sql`). Phase 38 adds the first "author a new version" write path, and it must special-case exactly one thing: when `origin === 'ai'`, force `confirmed_action_kinds = []` at write time regardless of what the manifest declares, bypassing `actionSetsEqual()` for that one origin only.

The manifest vocabulary and its validator (`apps/workspaces/src/lib/miniProgram/plugins/manifest.ts::validateManifest()`) already exist, are pure/synchronous, take `unknown` and return `{ ok, errors }`, and are usable unchanged by an AI-generated object exactly as they are by a human-authored one — no server-side duplicate validator is needed or should be built. The AI completion proxy (`apps/api/src/domains/ai/ai.service.ts::complete()`, exposed at `POST /api/v1/ai/complete`) is already available to any authenticated company user (not admin-gated) and its `json: true` mode asks the underlying provider to emit syntactically-valid JSON (OpenAI `response_format: json_object`, Gemini `responseMimeType: application/json`) — but this is a **syntax** guarantee only, not a schema guarantee against `PluginBlockManifest`. The caller must still `JSON.parse()` (which can still throw, e.g. if the configured provider is a `local` model whose OpenAI-compatible server ignores `json_object`) and always run `validateManifest()` afterward.

**Primary recommendation:** Add one new transactional service method, `pluginsService.authorAndInstall()`, that creates the `plugin_versions` row (`origin: 'ai'`, `1.0.0`) and the ungranted `plugin_installs` row (`confirmed_action_kinds: []`) inside the same single-connection `BEGIN`/`COMMIT`/`ROLLBACK` pattern `install()`/`upgrade()`/`uninstall()` already use — not a "create-version-then-call-install()" two-step, and not a change to `install()`'s existing equality check (which must stay untouched for `company`/`marketplace`/`builtin` origins).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| AI manifest generation (prompt build + LLM call) | API / Backend | — | Reuses `aiService.complete()` server-side so the provider API key never reaches the browser (existing pattern for every other AI feature in this codebase) |
| Manifest structural validation | Browser / Client | — | `validateManifest()` is a pure frontend function (`apps/workspaces`); CONTEXT.md D-05/AIP-01 explicitly requires the *exact same* client-side path a human author uses — no server-side duplicate validator |
| Plugin version + install persistence | API / Backend | Database / Storage | New `authorAndInstall()` transaction in `plugins.service.ts`/`plugins.repository.ts`, writing to Postgres via the existing single-connection `BEGIN`/COMMIT pattern |
| Capability grant consent ("grant capabilities") | API / Backend | Browser / Client (consent UI) | Grant-writing SQL lives server-side (`replaceInstallGrants()`); the human-consent affordance is a settings-UI button, mirroring `InstalledPluginsCard.tsx`'s existing upgrade-confirm pattern |
| Frontend plugin palette hydration | Browser / Client | — | `registry.ts`'s `hydrate()`/`hydrateInstalledPlugins()` already re-fetches `listInstalls()`; a newly-saved AI plugin needs zero new hydration code, only a query invalidation after save |
| Dataset column context for the prompt | Browser / Client | — | `useRuntime()` + `columnsOf(rows)` already compute the current dataset's column names client-side; sent as part of the `prompt`/`system` text in the `POST /complete` call body, not looked up server-side |

## Standard Stack

No new external packages. Every library needed already ships in the monorepo:

| Library | Version (installed) | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `zod` | 4.3.6 | New `AuthorPluginSchema`/`GrantCapabilitiesSchema` DTOs | Matches every other domain's `dto/*.dto.ts` Zod convention |
| `pg` (via `db.connect()`) | 8.11.3 | Single-connection transaction for `authorAndInstall()` | Exact pattern `install()`/`upgrade()`/`uninstall()` already use |
| `@google/generative-ai` / `axios` (already inside `ai.service.ts`) | 0.24.1 / 1.6.2 | LLM completion — reused, not called directly by this phase's new code | `ai.service.ts::complete()` already wraps both providers; Phase 38 never touches provider SDKs directly |

**Version verification:** All of the above are already `npm view`-resolvable in the existing root `package-lock.json` (they are currently-installed, currently-used dependencies, not new additions) — re-verification against the registry is unnecessary because this phase installs nothing new.

## Package Legitimacy Audit

**Not applicable.** This phase adds zero new npm packages — it exclusively reuses `plugins`, `ai`, and `actions` domain code and dependencies already present in `package-lock.json`. No `slopcheck`/registry verification step is required.

## Architecture Patterns

### System Architecture Diagram

```
User types free-text description in the authoring UI (palette-adjacent modal)
        │
        ▼
Frontend builds prompt = system(manifest schema + instructions)
                        + user text
                        + current dataset column names (useRuntime + columnsOf)
        │
        ▼
POST /api/v1/ai/complete  { system, prompt, json: true }   [existing route, no change]
        │  (server-side: ai.service.ts::complete() picks configured provider,
        │   decrypts stored API key, calls OpenAI/Gemini/local)
        ▼
Raw completion text returned to browser
        │
        ▼
try JSON.parse(text)  ── fails ──► unified failure path (D-07)
        │ succeeds
        ▼
validateManifest(parsed)  ── errors ──► unified failure path (D-05): show validator error list
        │ ok
        ▼
Preview panel (manifest rendered read-only; user can edit suggested `id`)
        │  user clicks "Regenerate" ─── loop back to prompt step, no persistence (D-11)
        │  user clicks "Discard" ───── abandon, zero persisted state (D-11)
        ▼  user clicks "Save"
Frontend checks id collision client-side against pluginsApi.listAvailable()
(same publisher_company_id IS NULL OR = tenant visibility rule) → auto-suffix if colliding (D-13)
        │
        ▼
POST /api/v1/plugins/author   { manifest, confirmedId }    [NEW endpoint, this phase]
        │  (server-side: pluginsService.authorAndInstall())
        │   BEGIN
        │     INSERT plugin_versions   (origin='ai', version='1.0.0', declared_action_kinds
        │                               = manifest.durableAction present ? [kind] : [])
        │     INSERT plugin_installs   (origin_at_install='ai', confirmed_action_kinds=[])
        │     -- replaceInstallGrants() NOT called, or called with an empty array —
        │        zero grant rows either way (D-09)
        │   COMMIT
        ▼
201 { install, manifest }  ──►  React Query cache invalidated (qk = ['plugins','installs'])
        │
        ▼
registry.ts's existing hydrateInstalledPlugins()/hydrate() picks up the new
install the same way any other install does (no new hydration code needed)
        │
        ▼
(separately, human-initiated, any time later)
InstalledPluginsCard.tsx: "Grant capabilities" button appears for origin='ai'
installs whose manifest declares a durableAction but granted_action_kinds is empty
        │
        ▼
POST /api/v1/plugins/installs/:id/grant-capabilities   [NEW endpoint, this phase]
        │  (server-side: replaceInstallGrants() reused as-is, D-10)
        ▼
installed_action_grants rows written; pinned_version/plugin_installs untouched
```

### Recommended Project Structure

No new files/folders beyond additions inside the existing `plugins` domain and a new component/hook pair in `apps/workspaces`:

```
apps/api/src/domains/plugins/
├── plugins.service.ts       # + authorAndInstall(), + grantCapabilities()
├── plugins.repository.ts    # + insertVersion(client, ...)  [new — first ever]
│                             #   (insertInstall/replaceInstallGrants reused unchanged)
├── plugins.controller.ts    # + authorPlugin, + grantInstallCapabilities
├── plugins.routes.ts        # + POST /author, + POST /installs/:id/grant-capabilities
├── plugins.types.ts         # unchanged (PluginOrigin already includes 'ai')
└── dto/
    └── plugins.dto.ts       # + AuthorPluginSchema, + GrantCapabilitiesSchema

apps/workspaces/src/
├── lib/api/plugins.api.ts          # + author(), + grantCapabilities()
├── lib/hooks/usePluginInstalls.ts  # + useAuthorPlugin(), + useGrantCapabilities()
├── components/miniProgram/
│   └── AiPluginAuthoring.tsx        # NEW — generate/preview/edit-id/save modal (D-01 entry point)
└── components/settings/
    └── InstalledPluginsCard.tsx     # + "Grant capabilities" affordance per ungranted AI install
```

### Pattern 1: Single-connection authoring transaction (mirrors `install()`)

**What:** One new `PluginsRepository.insertVersion(client, ...)` method (first `plugin_versions` INSERT in the codebase) called from a new `PluginsService.authorAndInstall()` that opens exactly one `db.connect()` / `BEGIN` / `COMMIT`/`ROLLBACK` and runs `insertVersion` then `insertInstall` on the same `PoolClient` — no second connection, no two-phase "create version, then separately call `install()`".

**When to use:** Every write in this phase that touches both `plugin_versions` and `plugin_installs` atomically.

**Why not the "create-version-then-call-install()" alternative (Claude's Discretion decision):** `install()` requires a request body validated by `InstallPluginSchema` (`version`, `confirmed_action_kinds`) and independently *re-derives* the declared set from a row that must already exist in the DB (`getVersion()` runs before any transaction opens). Routing the authoring flow through `install()` would mean either (a) inserting the version row in one transaction, closing it, then opening a second transaction via `install()` — reintroducing exactly the check-then-act TOCTOU gap `install()`'s own inline comments call out for `insertInstall`+`replaceInstallGrants` today, or (b) threading a `PoolClient` into `install()` from the outside, which changes its signature for every other caller. A dedicated `authorAndInstall()` keeps the transaction boundary as tight as `install()`'s already is, and confines the D-09 AI-origin exception to a single new method — `install()`'s `actionSetsEqual()` check is never touched, so the human-install path for `company`/`marketplace`/`builtin` origins provably cannot regress.

```typescript
// Source: modeled directly on apps/api/src/domains/plugins/plugins.service.ts::install()
// (existing method, lines 34-101) — same db.connect()/BEGIN/COMMIT/ROLLBACK/finally shape.
async authorAndInstall(ctx: RequestContext, body: unknown): Promise<PluginInstallDetail> {
  // Any authenticated company user may author a draft — NOT workspace.admin-gated,
  // matching ai.routes.ts's POST /complete gate (D-04) and AIP-02's "no second
  // gate" success criterion. (Confirm capability choice during planning against
  // the exact wording of AIP-03's "same consent affordance as any other install" —
  // grantCapabilities() below IS workspace.admin-gated, matching install()/upgrade().)
  const tenantId = requireCompanyId(ctx);
  const userId = requireUserId(ctx);

  const parsed = AuthorPluginSchema.safeParse(body);
  if (!parsed.success) throw new AppError(400, validationMessage(parsed.error));

  // Client-side validateManifest() already ran before Save was even clickable —
  // this is defense-in-depth, not the primary validation gate (AIP-01: SAME
  // path, not a looser server-side re-check).
  // NOTE: validateManifest() lives in apps/workspaces (frontend app) and is NOT
  // importable here (apps/api is a separate TypeScript project/tsconfig with no
  // cross-app path alias) — see Landmine 1 below for the structural implication.

  const declaredActionKinds = parsed.data.manifest.durableAction
    ? [parsed.data.manifest.durableAction.kind]
    : [];

  const client = await db.connect();
  let install;
  let version;
  try {
    await client.query('BEGIN');

    version = await pluginsRepository.insertVersion(client, {
      publisherCompanyId: null, // company-local (AIP-02): NOT published cross-tenant
      pluginId: parsed.data.pluginId, // pre-collision-checked client-side (D-13)
      version: '1.0.0',
      origin: 'ai',
      title: parsed.data.manifest.title,
      manifest: parsed.data.manifest,
      declaredActionKinds,
      createdBy: userId,
    });

    // D-09: AI-origin exception — force confirmed_action_kinds = [] unconditionally,
    // regardless of declaredActionKinds. This is the ONLY origin where
    // actionSetsEqual() is bypassed; install()'s check is untouched for all others.
    install = await pluginsRepository.insertInstall(client, {
      tenantId,
      pluginId: version.plugin_id,
      pinnedVersion: version.version,
      pinnedVersionId: version.id,
      originAtInstall: 'ai',
      confirmedActionKinds: [],
      installedBy: userId,
    });

    // replaceInstallGrants() deliberately NOT called here (or called with []) —
    // zero grant rows persist until a human uses grantCapabilities() later.

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return {
    install: install!,
    manifest: version!.manifest,
    granted_action_kinds: [],
    update_available_version: null,
  };
}
```

### Pattern 2: "Grant capabilities" — reuse `replaceInstallGrants()` unchanged

**What:** A new `PluginsService.grantCapabilities(ctx, installId, body)` that loads the install, re-derives its **declared** kinds from the pinned `plugin_versions.declared_action_kinds` row (never trusts a client-supplied declared set — mirrors `install()`'s existing "true declared set is independently re-derived server-side" comment), and calls the existing `replaceInstallGrants()` with that server-derived set inside one transaction.

**When to use:** The new `POST /installs/:id/grant-capabilities` endpoint only (D-10). Does not touch `pinned_version`/`pinned_version_id` — this is not a version bump.

```typescript
// Source: modeled on the same repository method already used by install()/upgrade()
// (apps/api/src/domains/plugins/plugins.repository.ts::replaceInstallGrants, lines 191-206)
async grantCapabilities(ctx: RequestContext, installId: string): Promise<PluginInstallDetail> {
  assertCapability(ctx, 'workspace.admin'); // same gate as install()/upgrade()/uninstall()
  const tenantId = requireCompanyId(ctx);
  const userId = requireUserId(ctx);

  const existing = await pluginsRepository.findInstallById(tenantId, installId);
  if (!existing) throw new AppError(404, 'Plugin install not found');

  const version = await pluginsRepository.getVersion(tenantId, existing.plugin_id, existing.pinned_version);
  if (!version) throw new AppError(404, 'Plugin version not found');
  const declared = this.normalizeActionSet(version.declared_action_kinds);

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await pluginsRepository.replaceInstallGrants(client, {
      tenantId, installId, actionKinds: declared, grantedBy: userId,
    });
    const updated = await pluginsRepository.updateInstallVersion(client, {
      tenantId, installId,
      pinnedVersion: existing.pinned_version,        // unchanged — no version bump
      pinnedVersionId: existing.pinned_version_id,    // unchanged
      confirmedActionKinds: declared,                 // now matches declared
    });
    await client.query('COMMIT');
    return { install: updated, manifest: version.manifest, granted_action_kinds: declared, update_available_version: null };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
```

Note: `updateInstallVersion()` is reused only to persist `confirmed_action_kinds` — it happens to also accept `pinnedVersion`/`pinnedVersionId`, which are passed through unchanged (not a real version bump, satisfying D-10's "without bumping `pinned_version`").

### Anti-Patterns to Avoid
- **A server-side reimplementation of `validateManifest()`:** would create two independently-maintained vocabularies (exactly the drift class `actionKindsDrift.test.ts` already exists to catch for `IMPLEMENTED_DURABLE_ACTION_KINDS`). AIP-01 requires the *same* function, not an equivalent one.
- **Loosening `install()`'s `actionSetsEqual()` check to accommodate AI plugins:** would silently weaken the confirmation guarantee for every `company`/`marketplace`/`builtin` install too. The exception must live in the new `authorAndInstall()` method only, never inside `install()` itself.
- **Trusting a client-supplied `declared_action_kinds` in `grantCapabilities()`:** must always re-derive from the stored `plugin_versions` row server-side, exactly like `install()` already does — a client could otherwise request grants for actions the manifest never declared.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Manifest structural validation | A new server-side or duplicate frontend validator | `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts::validateManifest()`, called unchanged, client-side | AIP-01 requires the exact same path; a second implementation is a drift risk and a literal spec violation |
| Grant-writing SQL | A new INSERT/UPSERT for `installed_action_grants` | `plugins.repository.ts::replaceInstallGrants()` (DELETE + re-INSERT) | Explicitly called out in CONTEXT.md Claude's Discretion; already transactional-safe and install-scoped |
| LLM provider calls (OpenAI/Gemini/local dispatch, key decryption) | A new fetch/axios call from a plugins-domain service | `aiService.complete()` via the existing `POST /api/v1/ai/complete` route | D-04; avoids a second place that decrypts API keys or duplicates provider error normalization |
| Cross-tenant plugin-id visibility/collision logic | A bare `SELECT plugin_id FROM plugin_versions WHERE plugin_id = $1` uniqueness check | `listVisiblePlugins()`'s `(publisher_company_id IS NULL OR = tenant)` rule (already shipped) | A bare uniqueness check would incorrectly block a company-local AI plugin id that only collides with another company's *unpublished* plugin — visibility must match what a human install path already treats as "in scope" |
| Version-immutability enforcement | Application-level "never call PATCH on plugin_versions" convention only | The already-existing UNIQUE `NULLS NOT DISTINCT (publisher_company_id, plugin_id, version)` constraint + `ON CONFLICT DO NOTHING`-only insert pattern from `031_plugins.sql` | PLG-02's immutability is enforced at the schema layer for every other origin; `insertVersion()` must follow the identical insert-only shape, not add an UPDATE path |

**Key insight:** Every piece of infrastructure this phase needs — validator, grant-writer, AI proxy, visibility query, immutability constraint — already exists and was purpose-built by Phase 35-37 specifically so this phase would only need to *compose* them, not build new ones. The only genuinely new code is: one repository INSERT method (`insertVersion`), two service methods, two controller actions, two routes, two DTOs, and one frontend authoring component.

## Common Pitfalls

### Pitfall 1: Cross-app type import boundary (workspaces manifest types vs api)
**What goes wrong:** A developer imports `PluginBlockManifest` or `validateManifest` from `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` directly into `apps/api/src/domains/plugins/*.ts`.
**Why it happens:** It looks like the "obviously correct" shared type — CLAUDE.md's own type-reuse instinct pulls toward it.
**How to avoid:** `apps/api` and `apps/workspaces` are separate TypeScript projects (`apps/api/tsconfig.json`) with no path alias or `@vectra/*` package exporting these plugin manifest types — this file has never been imported cross-app (confirmed: `actionKindsDrift.test.ts` explicitly reads the backend file via `fs.readFileSync` + regex specifically *because* a real TypeScript import is impossible). The backend treats `manifest: Record<string, unknown>` as opaque JSONB (see the comment at the bottom of `plugins.types.ts`) and must keep doing so — `AuthorPluginSchema`'s Zod shape for `manifest` should be a loose `z.record(z.string(), z.unknown())` (or a minimal structural check of `id`/`title`/`version`/`group` only), not a full re-implementation of `PluginBlockManifest`'s type.
**Warning signs:** A `tsc` error about a missing module, or (worse) a build-time hack that adds a new cross-app path alias just for this one type.

### Pitfall 2: `json: true` is a syntax guarantee, not a schema guarantee
**What goes wrong:** Code assumes `JSON.parse()` after a `json: true` completion can never throw, and skips a try/catch.
**Why it happens:** `response_format: { type: 'json_object' }` (OpenAI) and `responseMimeType: 'application/json'` (Gemini) sound like hard guarantees.
**How to avoid:** They only apply to the OpenAI and Gemini code paths inside `ai.service.ts::complete()`. The `local` provider path (`completeLocal()`) forwards the same `json` flag to an arbitrary OpenAI-compatible endpoint (e.g. Ollama/LM Studio) that may not support or honor `response_format` at all — its raw text response is not guaranteed valid JSON. D-07 exists precisely because of this: fold `JSON.parse()` failures into the exact same failure-display path as `validateManifest()` errors.
**Warning signs:** An unhandled promise rejection surfacing as a generic error boundary crash instead of the D-05/D-07 unified error UI.

### Pitfall 3: Route-ordering — new routes must precede `/:id/...` wildcards
**What goes wrong:** Registering `POST /installs/:id/grant-capabilities` (or any `/author` route) after `router.post('/:id/install', ...)` causes Express to greedily match `installs`/`author` as the `:id` param.
**Why it happens:** `plugins.routes.ts` already has exactly this documented gotcha (T-37-14) — `/installs`-prefixed literal routes are registered before the generic `/:id/...` wildcards.
**How to avoid:** Add `POST /author` and `POST /installs/:id/grant-capabilities` in the SAME literal-routes-first block as the existing `/installs` GET/POST/DELETE routes, before the `router.get('/:id/versions')` / `router.post('/:id/install')` lines.
**Warning signs:** `POST /api/v1/plugins/author` returning a 404 "Plugin version not found" (because it silently got routed into `installPlugin` with `req.params.id === 'author'`).

### Pitfall 4: Leaking the AI-origin grant exception into the human install path
**What goes wrong:** A shared helper is refactored so `install()` and `authorAndInstall()` call the same "insert install + grants" function, and the AI-origin `confirmed_action_kinds = []` override accidentally becomes reachable when a human installs a `company`/`marketplace` plugin whose origin happens to be misread.
**Why it happens:** DRY instinct — both methods insert a `plugin_installs` row and (conditionally) call `replaceInstallGrants()`.
**How to avoid:** Keep the origin check as an explicit, narrow `if (origin === 'ai')` branch physically inside `authorAndInstall()` only (never inside a shared helper that `install()` also calls) — `install()`'s existing `actionSetsEqual()` check must remain the ONLY grant-authorization logic reachable from the human install path, full stop. This is D-09's exact "scoped narrowly to `origin: 'ai'`" requirement, and it's easiest to preserve by NOT sharing code between the two methods beyond `insertInstall()`/`replaceInstallGrants()` themselves (which are origin-agnostic, dumb data writers — the origin-gating logic must live one level up, in each service method separately).
**Warning signs:** A test that installs a `company`-origin plugin with a non-matching `confirmed_action_kinds` unexpectedly succeeds.

### Pitfall 5: `actionSetsEqual`'s array-equality footgun resurfacing in new code
**What goes wrong:** New code compares `declared_action_kinds` arrays with `JSON.stringify(a) === JSON.stringify(b)` or `a === b` instead of going through `normalizeActionSet()` + `actionSetsEqual()`.
**Why it happens:** It's a natural-looking one-liner, and this phase's new code (`grantCapabilities()`) touches the exact same array shape.
**How to avoid:** This is already a documented pitfall in `plugins.service.ts`'s own inline comment (RESEARCH.md Pitfall 4 from Phase 37's research) — reuse the two private helpers `normalizeActionSet()`/`actionSetsEqual()` verbatim rather than re-deriving comparison logic. `authorAndInstall()` and `grantCapabilities()` don't strictly need `actionSetsEqual()` (they don't compare two sets — they only derive one), but any future diffing logic must route through it.
**Warning signs:** Grants silently not matching declared kinds due to duplicate or out-of-order array entries.

### Pitfall 6: Id-collision check must use the SAME visibility rule as installs, not a bare uniqueness check
**What goes wrong:** A naive `SELECT 1 FROM plugin_versions WHERE plugin_id = $1` (ignoring `publisher_company_id`) either over-blocks (colliding with an unrelated company's private plugin id, which the current tenant can't even see) or under-blocks (a client-only check that never hits the DB at all, letting two saves of the same id race).
**How to avoid:** Reuse `listVisiblePlugins(tenantId)`'s exact `(publisher_company_id IS NULL OR = tenant)` predicate for the collision check (D-13 explicitly calls this out), and re-check server-side inside `authorAndInstall()`'s transaction (not just client-side before Save) — the `plugin_versions_publisher_id_version_uniq` UNIQUE constraint with `version='1.0.0'` fixed will reject a true race at the DB layer regardless, but a friendly auto-suffix retry loop needs the visibility-scoped read to pick the next available suffix correctly.
**Warning signs:** Two browser tabs saving the same AI-suggested id concurrently either both silently succeed with the same id (bad — violates PLG-02) or one gets an opaque 500 instead of a graceful auto-suffix.

## Code Examples

### `insertVersion()` — the first-ever `plugin_versions` INSERT (new repository method)
```typescript
// Source: modeled on plugins.repository.ts::insertInstall (lines 136-162) — same
// "take PoolClient first, run inside caller's transaction" shape. This is a NEW
// method; no prior insertVersion/createVersion exists anywhere in the codebase
// (confirmed by reading the full plugins.repository.ts file).
async insertVersion(client: PoolClient, input: {
  publisherCompanyId: string | null;
  pluginId: string;
  version: string; // always '1.0.0' for this phase's callers (D-13)
  origin: PluginOrigin;
  title: string;
  manifest: Record<string, unknown>;
  declaredActionKinds: string[];
  createdBy: string | null;
}): Promise<PluginVersionRow> {
  const [major, minor, patch] = input.version.split('.').map(Number);
  const { rows } = await client.query<PluginVersionRow>(
    `INSERT INTO plugin_versions
       (publisher_company_id, plugin_id, version, version_major, version_minor, version_patch,
        origin, title, manifest, declared_action_kinds, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      input.publisherCompanyId, input.pluginId, input.version, major, minor, patch,
      input.origin, input.title, JSON.stringify(input.manifest), input.declaredActionKinds, input.createdBy,
    ],
  );
  return rows[0];
}
```
Note: deliberately NOT `ON CONFLICT DO NOTHING` here (unlike the migration seed) — a real collision at `INSERT` time inside `authorAndInstall()`'s transaction should surface as a genuine 409/constraint error the service layer can translate into a "someone else just took this id, retry" message, not silently return `undefined`.

### New DTOs (mirroring `InstallPluginSchema`/`UpgradePluginInstallSchema`)
```typescript
// Source: modeled on apps/api/src/domains/plugins/dto/plugins.dto.ts's existing shape
export const AuthorPluginSchema = z.object({
  pluginId: z.string().trim().min(1),
  // Loose on purpose (Pitfall 1) — the backend never re-validates manifest
  // internals; validateManifest() already ran client-side before Save was
  // clickable (AIP-01). This DTO only bounds size/shape enough to prevent
  // abuse, not to re-implement PluginBlockManifest's structural rules.
  manifest: z.object({
    id: z.string().trim().min(1),
    title: z.string().trim().min(1),
    version: z.literal('1.0.0'),
    group: z.enum(['input', 'process', 'output', 'layout']),
  }).passthrough(),
});

// No body needed beyond the URL param (:id) — grantCapabilities() always
// grants the FULL currently-declared set, server-derived, never a
// client-supplied partial list (Pitfall re: install()'s own comment on
// never trusting client-supplied declared sets).
export type AuthorPluginDto = z.infer<typeof AuthorPluginSchema>;
```

### Route registration (respecting T-37-14 ordering)
```typescript
// Source: modeled on apps/api/src/domains/plugins/plugins.routes.ts (existing file)
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
router.post('/installs/:id/grant-capabilities', requireCapability('workspace.admin'), grantInstallCapabilities); // NEW
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

router.post('/author', requireCapability('program.build'), authorPlugin); // NEW — literal route, before /:id/*

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);
```

### Frontend: `pluginsApi.author()`/`grantCapabilities()` additions
```typescript
// Source: modeled on apps/workspaces/src/lib/api/plugins.api.ts's existing shape
export const pluginsApi = {
  // ...existing methods unchanged...
  author: (data: { pluginId: string; manifest: PluginBlockManifest }) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/author`, 'POST', data),
  grantCapabilities: (installId: string) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/installs/${installId}/grant-capabilities`, 'POST'),
};
```

### Dataset column context for the prompt (D-03)
```typescript
// Source: apps/workspaces/src/lib/miniProgram/runtime.tsx's existing exports
// (columnsOf, useRuntime) — called from inside the new AiPluginAuthoring.tsx,
// which mounts inside MiniProgramBuilder's existing RuntimeProvider tree.
import { useRuntime, columnsOf } from '@/lib/miniProgram/runtime';

function useDatasetColumnContext(): string[] {
  const { result } = useRuntime();
  return columnsOf(result.rows ?? []); // exact shape depends on RuntimeApi's `result` field
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|---------------|--------|
| Frontend-only in-memory `EXAMPLE_PLUGINS` registry (pre-Phase 37) | Backend-persisted `plugin_versions`/`plugin_installs`, hydrated into the same `registry.ts` seam | Phase 37 (this milestone, shipped 2026-07-24 onward) | Phase 38 builds entirely on the shipped backend — no legacy in-memory-only path remains reachable for non-builtin plugins |
| No AI-authoring path at all | This phase adds the first "author a new `plugin_versions` row" write path, scoped to `origin: 'ai'` | Phase 38 (in progress) | First time `plugin_versions` gets a row from any source other than the seed migration |

**Deprecated/outdated:** None — this is new-territory code, not a migration off something old.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `RuntimeApi.result` exposes a `.rows` field consumable by `columnsOf()` for D-03's dataset-column context | Code Examples | Low — `runtime.tsx`'s `evaluate()` return type (`EvalResult`) was not fully read line-by-line; if the field is named differently, the planner should grep `EvalResult` before writing the task, but the pattern (call `columnsOf()` on whatever the runtime's current rows are) is verified correct in principle from `columnsOf`'s existing signature `(rows: Row[]) => string[]` |
| A2 | `POST /author` should be gated by `program.build` (not `workspace.admin`) | Pattern 1 code example | Medium — CONTEXT.md doesn't explicitly state the capability gate for the *authoring* action itself (only that `grantCapabilities` mirrors `install()`'s `workspace.admin` gate per D-10's "same consent affordance"). `program.build` is inferred from `ai.routes.ts`'s `POST /complete` being available to "any authenticated user" (D-04) and AIP-02's framing of AI-authoring as a builder-time action, not an admin action — but this should be confirmed as a locked decision during planning, not silently assumed |
| A3 | The AI-suggested id auto-suffix scheme should be a simple numeric increment (e.g. `com.acme.foo`, `com.acme.foo-2`, `com.acme.foo-3`) checked against `listVisiblePlugins()`'s scope | Don't Hand-Roll / Pitfall 6 | Low — D-12/D-13 explicitly leave the exact scheme to Claude's discretion; any monotonic, deterministic suffix scheme satisfies the requirement, this is a reasonable default but not verified against any prior art in the codebase (no existing auto-suffix precedent was found elsewhere in the repo) |

## Open Questions (RESOLVED)

1. **What capability gates `POST /author`?** (RESOLVED — `program.build`, locked in Plan 38-02)
   - What we know: `grantCapabilities()` should mirror `install()`'s `workspace.admin` gate (explicit in CONTEXT.md D-10). `POST /complete` (the AI proxy this phase reuses) is available to any authenticated user, not admin-gated.
   - What's unclear: Whether authoring itself (which results in an install, just an ungranted one) should require `workspace.admin` like every other install-producing action in this domain, or `program.build` like `listAvailable`/`listVersions`/`listInstalls` (read actions) — CONTEXT.md's decisions don't pin this down explicitly.
   - Recommendation: Planner should treat this as a locked-decision gap to resolve explicitly (likely via a quick discuss-phase follow-up or a documented planning assumption) rather than silently picking one. Leaning `program.build`: authoring produces zero live capability (D-08/D-09 guarantee no grants), so the blast radius of a non-admin author action is bounded to "an extra row in `plugin_installs` with no power" — closer to a builder action than an admin action.
   - **Final answer:** Plan 38-02 locks `authorAndInstall()` to `assertCapability(ctx, 'program.build')`, documented as a deliberate trade-off directly in Task 1's action text and recorded as an `accept`ed threat-model disposition (T-38-02g) — the resulting install always has zero grants (T-38-02a), so the blast radius of a non-admin caller is bounded to a powerless extra row.

2. **Exact UI placement (D-01, Claude's discretion)** (RESOLVED — palette entry point, per Plan 38-05)
   - What we know: `MiniProgramBuilder.tsx`'s existing "Add block" palette `<details>` section is the only existing plugin-facing UI surface inside the builder; `InstalledPluginsCard.tsx` in Settings is the only existing plugin-management UI surface at all.
   - What's unclear: Whether the authoring entry point should live inside the palette (closer to where a plugin block gets used) or as a new top-level "AI Plugin Builder" affordance reachable from Settings (closer to where `InstalledPluginsCard.tsx` already surfaces origin/grants).
   - Recommendation: A new small button/section inside the existing "Add block" `<details>` palette (next to "Plugins" listing), opening a modal — least new surface area, keeps the whole generate→preview→save loop co-located with where the resulting block will actually be used, and the modal can live in its own component file (`AiPluginAuthoring.tsx`) without restructuring `MiniProgramBuilder.tsx`.
   - **Final answer:** Plan 38-05 Task 2 places `<AiPluginAuthoring />` inside `MiniProgramBuilder.tsx`'s existing "Add block" palette `<details>` section, as a sibling to (not nested inside) the `{plugins.length > 0 && (...)}` block, always visible regardless of installed-plugin count — matching the recommendation above exactly.
## Environment Availability

Skipped — this phase has no new external dependencies (reuses `pg`, `zod`, `axios`/`@google/generative-ai` already wired into a running service; no new CLI tools, runtimes, or services).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework (API) | Node built-in `node:test` + `node:assert/strict`, run via `ts-node/register` |
| Config file (API) | none — `package.json` script: `node --require ts-node/register --test src/**/*.test.ts` |
| Quick run command (API) | `npm test --workspace @vectra/api -- --test-name-pattern="plugins"` (or run a single file directly: `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts`) |
| Full suite command (API) | `npm test --workspace @vectra/api` |
| Framework (workspaces frontend) | Plain `node:assert` smoke scripts, no test runner config, invoked individually via `npx tsx <file>.test.ts` (confirmed convention: `manifest.test.ts`, `actionKindsDrift.test.ts`, `durableAction.test.ts` all use this shape) |
| Quick run command (frontend) | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` (existing) — new frontend logic in this phase (id-suffix scheme, prompt-building) should get its own `*.test.ts` file in the same style |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AIP-01 | An AI-generated manifest is rejected/accepted through the exact same `validateManifest()` as a human manifest; AI can only reference `IMPLEMENTED_DURABLE_ACTION_KINDS` | unit (frontend) | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` | ✅ (existing coverage of `validateManifest()` itself; no NEW test needed for the validator, but the authoring UI's call-site should have its own smoke test asserting it calls the unmodified `validateManifest` import) |
| AIP-01 | `authorAndInstall()` persists exactly what was validated, with no server-side bypass of the declared action-kind vocabulary | unit (API) | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` | ❌ Wave 0 — new test cases needed in the existing file |
| AIP-02 | AI-authored install is `origin: 'ai'`, `publisher_company_id: null` (company-local), unpublished by default | unit (API) | same file as above | ❌ Wave 0 |
| AIP-02 | AI-authored plugin_versions row is structurally identical in shape to a marketplace-promotable row (no phase-38-only extra gate field) — proves "promotable without a second gate" | unit (API) — schema/shape assertion | same file | ❌ Wave 0 |
| AIP-03 | `authorAndInstall()` always writes `confirmed_action_kinds = []` regardless of `manifest.durableAction` presence | unit (API) — the core D-09 regression test | same file | ❌ Wave 0 |
| AIP-03 | `install()`'s `actionSetsEqual()` check is unchanged/unaffected by the new `authorAndInstall()` code path (no shared-helper leak, Pitfall 4) | unit (API) — existing `install()` tests must still pass unmodified | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` | ✅ (regression — existing suite; no new file, just "still green") |
| AIP-03 | `grantCapabilities()` writes the full server-derived declared set via `replaceInstallGrants()`, never a client-supplied partial set | unit (API) | same file | ❌ Wave 0 |
| D-05/D-07 | JSON-parse failure and `validateManifest()` failure both route to the same UI failure branch | unit (frontend) — new `AiPluginAuthoring.test.ts` or inline in the component's own smoke test | `npx tsx apps/workspaces/src/components/miniProgram/AiPluginAuthoring.test.ts` (if extracted as pure functions per this codebase's "extract pure functions ahead of component wiring" convention, per STATE.md Phase 36 note) | ❌ Wave 0 |
| D-13 | Id-collision auto-suffix scheme is deterministic and terminates | unit (frontend or API, wherever the suffix logic lives) | new test file alongside the suffix function | ❌ Wave 0 |
| Route ordering (Pitfall 3) | `POST /author` and `POST /installs/:id/grant-capabilities` are NOT swallowed by `/:id/...` wildcards | integration/smoke — could be a supertest-style route-ordering assertion, or simply an explicit ordering comment + code review checklist item (matches how T-37-14 itself was handled — a comment, not a dedicated test) | manual/code-review, OR add to `plugins.routes.ts` if a route test file is introduced | N/A — Phase 37 handled this via a code comment, not a dedicated automated test; planner should decide whether Phase 38 raises the bar |

### Sampling Rate
- **Per task commit:** `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` (fast, scoped) + relevant `npx tsx <file>.test.ts` for any touched frontend pure-function file
- **Per wave merge:** `npm test --workspace @vectra/api` (full API suite) + manually run every touched `apps/workspaces` `*.test.ts` file individually (no aggregate frontend test command exists in this repo)
- **Phase gate:** All of the above green, plus a manual/human-UAT pass of the generate→preview→save→grant flow end-to-end (this repo's established pattern per STATE.md's recurring `human_needed` UAT items for live-browser flows)

### Wave 0 Gaps
- [ ] New test cases inside `apps/api/src/domains/plugins/plugins.service.test.ts` for `authorAndInstall()` (D-09 grant-suppression is the highest-value single test) and `grantCapabilities()`
- [ ] New test cases inside `apps/api/src/domains/plugins/plugins.repository.test.ts` for `insertVersion()` (mirrors the existing `insertInstall`/`replaceInstallGrants` mock-query-capture test style already in that file)
- [ ] New frontend smoke test file (style: plain `node:assert`, run via `npx tsx`) for the id auto-suffix function and the unified JSON-parse/validate-failure branch, once those are extracted as pure functions (per this codebase's established "extract pure functions ahead of component wiring" convention — see STATE.md's Phase 36 note: `durableAction.ts` pure functions extracted ahead of component wiring for exactly this reason)
- [ ] No new test framework/config install needed — both `node:test` (API) and `npx tsx` (frontend) are already fully wired

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (inherited, unchanged) | `authenticateToken` middleware already applied to all `/api/v1/plugins*` routes — no phase-38 change needed |
| V3 Session Management | no (unchanged) | — |
| V4 Access Control | yes | `assertCapability`/`requireCapability` (`program.build` for authoring/reads, `workspace.admin` for grant-capabilities — see Open Question 1 for the one unresolved gate) |
| V5 Input Validation | yes | New Zod DTOs (`AuthorPluginSchema`) — loose on `manifest` internals by design (Pitfall 1), strict on `pluginId`/`version` |
| V6 Cryptography | no new surface — the AI proxy's existing `secretBox`-encrypted API key handling is untouched by this phase | — |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| A malicious/compromised AI provider response smuggling a `durableAction.kind` outside the fixed vocabulary | Elevation of Privilege | `validateManifest()`'s `IMPLEMENTED_DURABLE_ACTION_KINDS.has()` check — already enforced, unchanged by this phase; AND `authorAndInstall()` forcing `confirmed_action_kinds=[]` means even a validated-but-malicious declared kind is never grantable without a separate, later, explicit human action (D-09/D-10 double-layer defense) |
| A crafted `manifest.id` string used for SQL injection or path traversal | Tampering | All queries are parameterized (`$1`/`$2`/... placeholders) — confirmed in every read `plugins.repository.ts` method; no string interpolation into SQL anywhere in the existing or planned code |
| Client-supplied `confirmed_action_kinds` in a hypothetical future "author with grants in one step" shortcut | Elevation of Privilege | Explicitly rejected by this research's Pattern 1 — the AI-origin path must NEVER accept a client-supplied confirmed set; D-09 requires it hardcoded to `[]` server-side, not merely defaulted |
| Id-collision race between two concurrent authoring saves | Tampering / minor DoS (one save fails) | DB-level UNIQUE `NULLS NOT DISTINCT (publisher_company_id, plugin_id, version)` constraint is the actual enforcement backstop (already exists); the auto-suffix UX is a courtesy, not the security boundary |

## Sources

### Primary (HIGH confidence — direct codebase reads, this session)
- `apps/api/src/domains/plugins/plugins.service.ts` — full file read; `install()`/`upgrade()`/`uninstall()`/`listInstalls()`/`listAvailable()`/`listVersions()`, `actionSetsEqual()`/`normalizeActionSet()` (lines 22-32)
- `apps/api/src/domains/plugins/plugins.repository.ts` — full file read; `listVisiblePlugins()`, `insertInstall()`, `replaceInstallGrants()`, `updateInstallVersion()`, `ensureBuiltinInstalls()`; confirmed no `insertVersion`/`createVersion` exists
- `apps/api/src/domains/plugins/plugins.types.ts`, `plugins.controller.ts`, `plugins.routes.ts`, `dto/plugins.dto.ts` — full files read
- `database/migrations/031_plugins.sql` — full file read; exact column list for `plugin_versions`/`plugin_installs`, the `UNIQUE NULLS NOT DISTINCT` constraint, `installed_action_grants.plugin_install_id` extension
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` — full file read; `PluginBlockManifest`, `FieldSpec`/`UiNode`/`PluginLogic`, `validateManifest()`, `IMPLEMENTED_DURABLE_ACTION_KINDS`
- `apps/api/src/domains/ai/ai.service.ts`, `ai.routes.ts`, `dto/ai-complete.dto.ts`, `ai.controller.ts` — full files read; `complete()`, `AiCompleteSchema`, provider dispatch, `POST /complete` gate
- `apps/api/src/domains/actions/actions.handlers.ts` — full file read; confirmed `IMPLEMENTED_DURABLE_ACTION_KINDS` ⇔ `ACTION_HANDLERS` non-501 entries match
- `apps/api/src/domains/actions/actions.repository.ts`/`actions.service.ts` (grep + partial read) — confirmed alternate `createGrant()` exists in the `actions` domain but is NOT the one this phase should reuse (CONTEXT.md explicitly directs `replaceInstallGrants()`)
- `apps/workspaces/src/lib/api/plugins.api.ts`, `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` — full files read; `InstalledPlugin`/`AvailablePlugin` shapes, `hydrate()`/`hydrateInstalledPlugins()`
- `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` — full file read; React Query hook conventions
- `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` — full file read; the existing upgrade-confirm consent-UI pattern this phase's grant-capabilities affordance should mirror
- `apps/workspaces/src/components/miniProgram/MiniProgramBuilder.tsx` — read (lines 1-170); confirmed the "Add block" palette `<details>` section as the D-01 entry-point candidate, and that no existing "browse/install available plugins" UI exists yet
- `apps/workspaces/src/lib/miniProgram/runtime.tsx` — grep + partial read; `columnsOf()`, `useRuntime()`, `RuntimeProvider` confirmed for D-03's dataset-column context
- `apps/api/src/core/capabilities/index.ts` — grep confirming `assertCapability`/`requireCapability` signatures
- `apps/api/src/core/auth/request-context.ts` — partial read; `RequestContext`/`requireCompanyId`/`requireUserId` shape
- `apps/api/src/domains/plugins/plugins.service.test.ts`, `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts`, `manifest.test.ts` — read for test-framework/convention confirmation
- `apps/api/package.json`, `apps/workspaces/package.json`, root `package.json` — read for exact test-run commands
- `.planning/phases/38-ai-authored-draft-plugins/38-CONTEXT.md`, `.planning/REQUIREMENTS.md`, `.planning/STATE.md` — full reads (upstream inputs)

### Secondary (MEDIUM confidence)
- None — this research required no external web sources; every claim traces to a codebase read.

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — zero new packages, all reused code read directly
- Architecture: HIGH — every pattern is modeled on an already-shipped, already-tested sibling method in the same file
- Pitfalls: HIGH — 4 of 6 pitfalls are lifted from existing inline code comments/test names in the shipped Phase 37 code (T-37-10, T-37-11, T-37-13, T-37-14) that generalize directly to this phase's new code; the remaining 2 (cross-app import boundary, json:true syntax-vs-schema) are directly verified against the actual file/tsconfig structure and `ai.service.ts` provider dispatch code

**Research date:** 2026-07-26
**Valid until:** 30 days (stable internal codebase; no fast-moving external dependency in this phase's critical path)
