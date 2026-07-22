# Phase 37: Backend Plugin Registry & Install - Context

**Gathered:** 2026-07-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Replaces the in-memory frontend `pluginRegistry` (seeded from `EXAMPLE_PLUGINS`) with a backend-persisted, immutably-versioned, company-scoped plugin registry plus an install lifecycle. A new backend `plugins` domain persists manifests as immutable per-version rows; the frontend palette hydrates from it; a company installs a specific plugin version pinned explicitly (no silent auto-update) and can uninstall it; installing confirms the plugin's declared capability grant; every plugin surfaces a visible origin/trust label. Requirements: PLG-01, PLG-02, PLG-03, PLG-04, PLG-05.

Out of scope (build on top of this phase, not in it): AI-authored draft plugins (Phase 38), cross-company marketplace publish + review gate (Phase 39), connector lifecycle (Phase 40+). This phase does not add any new plugin *authoring* UI, any cross-company visibility, or any reviewer flow — it is registry + install lifecycle only.

</domain>

<decisions>
## Implementation Decisions

### Builtin Plugins: Storage & Source of Truth
- **D-01:** The current builtin `EXAMPLE_PLUGINS` become immutable **seeded DB rows** (via migration/bootstrap), same as any other plugin version — one uniform persisted model, and the origin label reads from a column rather than a code branch. This keeps PLG-02 immutability uniform across all origins.
- **D-02:** DB rows are the **canonical/authoritative** source for versioning and install-pinning. The frontend *also* ships a static builtin snapshot in code used **only** for instant/offline render (see D-08). To prevent the two copies drifting, a CI drift test — mirroring the existing `actionKindsDrift.test.ts` pattern — fails the build if the bundled code snapshot and the seeded builtin rows disagree. DB is truth; code snapshot is a resilience fallback that must match.

### Install & Capability Grant Model (PLG-04)
- **D-03:** Grants become **per-install scoped**, not company-wide. This is the model narrowing Phase 35 explicitly anticipated ("Phase 37 narrows the model by adding an install-scoping column" — 35-CONTEXT.md D-06). A plugin install has an identity `(company, plugin_id, pinned_version)`, and the grant is tied to that install → the set of `ActionKind`s the plugin's manifest declares. Action invocation checks the install's grant, not a bare company-wide `(tenant_id, action_kind)` grant.
- **D-04:** Installing a company/ai/marketplace plugin requires **explicitly confirming its declared capability grant**. Upgrading to a version whose declared action set **changed** re-triggers that confirmation, and the plugin's actions are **blocked until re-confirmed** (matches PLG-04 success criterion #4 literally — no silent grant carry-over across a changed action set).
- **D-05:** **Builtins auto-install + auto-grant** for every company. Builtins are first-party and already trusted, so they get an implicit install with their declared grants auto-confirmed — explicit install + capability consent applies only to `company` / `ai` / `marketplace` origins. This is what keeps Phase 36's builtin "Run Workflow" proof-of-concept (`action.workflow.run`, no user install step) working unchanged. Planning must verify the Phase 36 invocation path still resolves a valid grant under the new per-install check.

### Palette Hydration & Air-Gapped Resilience (PLG-01)
- **D-06:** The palette renders **builtins instantly from the bundled code snapshot** (D-02) at t=0; the backend fetch then **adds** installed non-builtin plugins (`company`/`ai`/`marketplace`). If the fetch fails (on-prem/air-gapped, backend unreachable), the palette **still shows builtins** with a subtle "couldn't load installed plugins" affordance — never a fully empty palette. Best-effort resilience for the on-prem constraint, without a separate stale-cache surface.

### Version Upgrade & Uninstall UX (PLG-02 / PLG-03)
- **D-07:** When a newer version of an installed plugin exists, show a **non-intrusive "update available" badge** on the installed plugin. Upgrading is always an **explicit user action** (never auto-applied — honors "no silent auto-update"); if the new version's declared action set changed, the D-04 re-confirmation gate fires on upgrade.
- **D-08:** **Uninstall is blocked (hard warn) when any mini-program still references the plugin** — "used in N programs," must remove usages first. This was chosen over leaving visible-broken placeholder blocks: it forces cleanup rather than shipping known-broken program state.

### Origin Label (PLG-05)
- **D-09:** The origin/trust label (`builtin` / `company` / `ai` / `marketplace`) is a first-class, always-visible label wherever a plugin appears (palette + install list). Since D-01 makes origin a persisted column on every plugin row, the label is a straight read. Exact visual treatment (badge tone/icon per origin) is Claude's discretion — reuse the existing badge/tone vocabulary already in the manifest UI primitives.

### Claude's Discretion
- Exact table/column names and the migration number (next is `031_*.sql` after `030_actions.sql`), the `plugin_installs` / `plugin_versions` schema shapes, and how the per-install grant relates to (extends vs. supersedes) the existing `installed_action_grants` table — research/planning decides, following Phase 35's "add an install-scoping column" hint unless it finds a reason not to.
- Origin badge visual treatment (D-09).
- Whether the "update available" check is computed at palette read or on an installs endpoint (D-07).
- Whether uninstall's "in use" check scans mini-program block references at request time or via a maintained reference count (D-08).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone & Requirements
- `.planning/PROJECT.md` — v7.0 milestone goal, "no parallel action systems" coordination rule, Platform Vision/Five Engines framing
- `.planning/REQUIREMENTS.md` — PLG-01 through PLG-05 full requirement text; also the "Anti-scope" table (~lines 100-104: mutable "latest" pointer, silent auto-update, no-human first cross-company publish are all disallowed)
- `.planning/ROADMAP.md` §"Phase 37: Backend Plugin Registry & Install" — goal, dependency on Phase 35, and the 5 success criteria this phase must satisfy
- `.planning/AGENT-WORKSTREAMS.md` — "no parallel action systems"; App Store/package work gated on the Phase 35 action/capability boundary (now shipped)

### Phase 35 (actions/grants foundation — the model this phase narrows)
- `.planning/phases/35-action-capability-foundation/35-CONTEXT.md` — **D-06 is the direct predecessor**: grants are currently `(company_id, action_kind)` company-wide, and Phase 35 explicitly says "Phase 37 narrows the model by adding an install-scoping column; this is forward-compatible, not a redesign." D-01/D-02 fix which `ActionKind`s have real handlers.
- `apps/api/src/domains/actions/actions.repository.ts` (~lines 144-167) — the shipped `installed_action_grants` table + `createGrant`/`listGrants` on `(tenant_id, action_kind)` with `ON CONFLICT (tenant_id, action_kind)`. This is the exact surface D-03's per-install scoping extends.
- `apps/api/src/domains/actions/actions.service.ts` / `actions.handlers.ts` — where the grant check happens on invoke; per-install grant enforcement (D-03) must hook here without breaking Phase 36's builtin caller (D-05).

### Phase 36 (mini-program durable-action wiring — the caller that must keep working)
- `.planning/phases/36-mini-program-to-durable-action-wiring/36-CONTEXT.md` — D-10/D-11 established the builtin "Run Workflow" proof plugin (`origin: 'builtin'`, seeded via `EXAMPLE_PLUGINS`). D-05 above must preserve this working under per-install grants.

### Existing frontend registry (the in-memory seam this phase replaces)
- `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` — the in-memory `PluginRegistry` + `pluginRegistry` singleton + `usePlugins()` `useSyncExternalStore` hook. The module comment already names this as "the single seam" backend persistence plugs into. Hydration (D-06) replaces the `EXAMPLE_PLUGINS` constructor seed.
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` — `PluginBlockManifest` (already carries `origin?` and `durableAction?`), `validateManifest()`, and the `IMPLEMENTED_DURABLE_ACTION_KINDS` + drift-test pattern (lines ~90-97) that D-02's builtin-snapshot drift test should mirror.
- `apps/workspaces/src/lib/miniProgram/plugins/examples.ts` + `examples.test.ts` — the current builtin seed that becomes both the seeded DB rows (D-01) and the bundled offline snapshot (D-02).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` — single frontend seam; `pluginRegistry` singleton already exposes `register`/`unregister`/`list`/`usePlugins` and external-store plumbing. Backend hydration + install/uninstall plug in here rather than a new store.
- `apps/api/src/domains/actions/` — closest backend domain analog (controller → service → repository → types → routes, DTOs in `dto/`, Zod schemas) and the concrete `installed_action_grants` implementation the new `plugin_installs`/grant scoping extends.
- `database/migrations/030_actions.sql` — latest migration; next is `031_*.sql`. `027_workflows.sql`'s immutable-run + status-enum + child-table shape and `030_actions.sql`'s grant table are the closest analogs for immutable `plugin_versions` keyed `(publisher_company_id, id, version)` + `plugin_installs`.
- `actionKindsDrift.test.ts` — the established two-list drift-guard test pattern to mirror for D-02's builtin code-snapshot ↔ seeded-rows drift check.

### Established Patterns
- Domain layering: `[domain].controller.ts` → `.service.ts` → `.repository.ts` → `.types.ts` → `.routes.ts`, DTOs in `dto/` with Zod — the new `plugins` domain (name locked by v7.0 decision, NOT `marketplace`) follows this exactly.
- Frontend API client: `apps/workspaces/src/lib/api/[domain].api.ts` (`const BASE`, thin `apiFetch<T>` wrappers, typed request/response mirroring backend DTOs) — a new `plugins.api.ts` mirrors this.
- Immutable per-version rows + read-time "latest" (never swapped in place) is a hard requirement (PLG-02) and an anti-scope item — no `UPDATE` of a published version row; "latest" is a computed read.

### Integration Points
- Backend: new `plugins` domain + `031_*.sql` migration (immutable `plugin_versions`, `plugin_installs`, per-install grant scoping); `actions.service` invoke-path grant check extended to per-install (D-03) without breaking the Phase 36 builtin caller (D-05).
- Frontend: `registry.ts` hydrates from a new `plugins.api.ts` (builtins from bundled snapshot instantly, installed non-builtins from fetch — D-06); palette/install-list gain origin labels (D-09), update badge (D-07), and install/uninstall + capability-consent affordances (D-04, D-08).

</code_context>

<specifics>
## Specific Ideas

No specific visual references. The user's shaping concerns were structural: (1) builtins persisted uniformly as immutable rows but still available offline via a code snapshot with a drift-guard test; (2) grants narrowed to per-install with a hard re-confirmation gate on changed action sets; (3) builtins auto-installed/auto-granted so Phase 36 keeps working; (4) resilient palette that never goes empty when the backend is unreachable; (5) uninstall blocked while a plugin is still in use rather than shipping broken program state.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope. The "leave visible-broken placeholder on uninstall" alternative was considered and explicitly declined in favor of blocking uninstall while in use (D-08); it is not deferred to a later phase, just not the chosen behavior.

</deferred>

---

*Phase: 37-Backend Plugin Registry & Install*
*Context gathered: 2026-07-22*
