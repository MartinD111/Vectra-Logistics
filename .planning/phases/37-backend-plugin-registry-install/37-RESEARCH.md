# Phase 37: Backend Plugin Registry & Install - Research

**Researched:** 2026-07-22
**Domain:** Backend persistence (immutable versioned rows), capability-grant model extension, Express/Zod DDD domain, frontend registry hydration
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Builtin Plugins: Storage & Source of Truth**
- D-01: The current builtin `EXAMPLE_PLUGINS` become immutable **seeded DB rows** (via migration/bootstrap), same as any other plugin version — one uniform persisted model, and the origin label reads from a column rather than a code branch. This keeps PLG-02 immutability uniform across all origins.
- D-02: DB rows are the **canonical/authoritative** source for versioning and install-pinning. The frontend *also* ships a static builtin snapshot in code used **only** for instant/offline render (see D-08 below, "D-06" in this doc's numbering). To prevent the two copies drifting, a CI drift test — mirroring the existing `actionKindsDrift.test.ts` pattern — fails the build if the bundled code snapshot and the seeded builtin rows disagree. DB is truth; code snapshot is a resilience fallback that must match.

**Install & Capability Grant Model (PLG-04)**
- D-03: Grants become **per-install scoped**, not company-wide. This is the model narrowing Phase 35 explicitly anticipated ("Phase 37 narrows the model by adding an install-scoping column" — 35-CONTEXT.md D-06). A plugin install has an identity `(company, plugin_id, pinned_version)`, and the grant is tied to that install → the set of `ActionKind`s the plugin's manifest declares. Action invocation checks the install's grant, not a bare company-wide `(tenant_id, action_kind)` grant.
- D-04: Installing a company/ai/marketplace plugin requires **explicitly confirming its declared capability grant**. Upgrading to a version whose declared action set **changed** re-triggers that confirmation, and the plugin's actions are **blocked until re-confirmed** (matches PLG-04 success criterion #4 literally — no silent grant carry-over across a changed action set).
- D-05: **Builtins auto-install + auto-grant** for every company. Builtins are first-party and already trusted, so they get an implicit install with their declared grants auto-confirmed — explicit install + capability consent applies only to `company` / `ai` / `marketplace` origins. This is what keeps Phase 36's builtin "Run Workflow" proof-of-concept (`action.workflow.run`, no user install step) working unchanged. Planning must verify the Phase 36 invocation path still resolves a valid grant under the new per-install check.

**Palette Hydration & Air-Gapped Resilience (PLG-01)**
- D-06: The palette renders **builtins instantly from the bundled code snapshot** at t=0; the backend fetch then **adds** installed non-builtin plugins (`company`/`ai`/`marketplace`). If the fetch fails (on-prem/air-gapped, backend unreachable), the palette **still shows builtins** with a subtle "couldn't load installed plugins" affordance — never a fully empty palette.

**Version Upgrade & Uninstall UX (PLG-02 / PLG-03)**
- D-07: When a newer version of an installed plugin exists, show a **non-intrusive "update available" badge** on the installed plugin. Upgrading is always an **explicit user action** (never auto-applied); if the new version's declared action set changed, the D-04 re-confirmation gate fires on upgrade.
- D-08: **Uninstall is blocked (hard warn) when any mini-program still references the plugin** — "used in N programs," must remove usages first.

**Origin Label (PLG-05)**
- D-09: The origin/trust label (`builtin` / `company` / `ai` / `marketplace`) is a first-class, always-visible label wherever a plugin appears (palette + install list). Since D-01 makes origin a persisted column on every plugin row, the label is a straight read. Exact visual treatment (badge tone/icon per origin) is Claude's discretion.

### Claude's Discretion
- Exact table/column names and the migration number (next is `031_*.sql` after `030_actions.sql`), the `plugin_installs` / `plugin_versions` schema shapes, and how the per-install grant relates to (extends vs. supersedes) the existing `installed_action_grants` table — research/planning decides, following Phase 35's "add an install-scoping column" hint unless it finds a reason not to.
- Origin badge visual treatment (D-09).
- Whether the "update available" check is computed at palette read or on an installs endpoint (D-07).
- Whether uninstall's "in use" check scans mini-program block references at request time or via a maintained reference count (D-08).

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope. The "leave visible-broken placeholder on uninstall" alternative was considered and explicitly declined in favor of blocking uninstall while in use (D-08); it is not deferred to a later phase, just not the chosen behavior.

Also out of scope per the phase boundary: AI-authored draft plugins (Phase 38), cross-company marketplace publish + review gate (Phase 39), connector lifecycle (Phase 40+). No new plugin *authoring* UI, no cross-company visibility, no reviewer flow.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| PLG-01 | Backend persists the plugin registry (manifests + versions); frontend `pluginRegistry` hydrates from it instead of `EXAMPLE_PLUGINS` | See "Architecture Patterns" (hydration flow), "Code Examples" (`plugins.api.ts`, `registry.ts` extension) |
| PLG-02 | Every published plugin version is an immutable row keyed by `(publisher_company_id, id, version)`; "latest" is read-time computed, never swapped in place | See "Standard Stack" schema, "Common Pitfalls" (mutable-latest anti-pattern), `plugin_versions` DDL |
| PLG-03 | A company can install/uninstall a plugin scoped to that tenant, pinned to an explicit version — no silent auto-update | See `plugin_installs` DDL, endpoint set, D-08 in-use check research |
| PLG-04 | Capability grant shown/confirmed at install time; re-confirmed on version update if declared action set changed | See "Grant Model" section — the install→grant relationship, action-set-diff logic |
| PLG-05 | Plugin origin/trust surfaced as first-class always-visible label wherever a plugin appears | See `origin` column (already partially modeled in `manifest.ts`), D-09 |
</phase_requirements>

## Summary

This phase adds a new `plugins` backend domain that persists plugin manifests as **immutable per-version rows** (`plugin_versions`) and a **per-company install lifecycle** (`plugin_installs`), then rewires the existing frontend `pluginRegistry` singleton to hydrate from it. The domain follows the exact controller→service→repository→routes+DTO layering already established by `apps/api/src/domains/actions/` (the newest, cleanest analog — built one phase ago, in this same milestone). The single hardest technical problem in this phase is **not** the CRUD (that's boilerplate matching existing patterns) — it's that Phase 35/36's action-invoke path (`actions.service.ts::invoke()` + `actions.dto.ts::ActionInvokeEnvelopeSchema`) currently has **no notion of "which install is calling"**: it only carries `action_kind`, and grants are checked as a bare `(tenant_id, action_kind)` lookup. Making grants genuinely per-install (D-03) requires threading a plugin identity through the invoke envelope end-to-end: `DynamicBlockView.tsx::runAction()` → `actionsApi.invoke()` → `ActionInvokeEnvelopeSchema` → `actions.service.ts::invoke()` → a new install-scoped grant lookup. This is a real, non-trivial cross-cutting change to an already-shipped Phase 36 caller, not just new-domain plumbing — planning must budget a task for it explicitly.

The second load-bearing finding is a genuine schema gap: PLG-02's `(publisher_company_id, id, version)` key requires `publisher_company_id` to be part of a uniqueness constraint, but **builtin plugins have no owning company** — there is no existing "system/reserved company" sentinel pattern anywhere in this codebase to reuse. PostgreSQL 15 (confirmed the project's exact deployed version) supports `UNIQUE NULLS NOT DISTINCT`, which cleanly solves this: `publisher_company_id` stays nullable (NULL = builtin/platform-owned), and the constraint still enforces true global uniqueness across all-NULL builtin rows without needing a fake sentinel company row.

**Primary recommendation:** Build `plugin_versions` (immutable, `NULLS NOT DISTINCT` unique key) + `plugin_installs` (per-tenant, per-version pin) + extend `installed_action_grants` with a nullable `plugin_install_id` column (per Phase 35's own forward-compatibility note) rather than a parallel grant table; extend the actions-invoke envelope with an optional `plugin_id`/`plugin_install_id` field so the grant check can resolve install-scoped grants while remaining backward-compatible with any non-plugin caller.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Plugin manifest/version persistence | API / Backend | Database | New `plugins` domain owns reads/writes; Postgres is system of record (D-02) |
| Plugin install/uninstall/upgrade lifecycle | API / Backend | Database | Tenant-scoped mutation, must be transactional (grant + install row together) |
| Capability grant confirmation | API / Backend | — | Extends existing `installed_action_grants` (Phase 35), enforced server-side only |
| Action invoke grant check | API / Backend | — | `actions.service.ts::invoke()` — must never trust a client-declared grant |
| Palette instant-render (builtins) | Browser / Client | — | Static bundled snapshot import, zero network round-trip (D-06) |
| Palette hydration (installed non-builtins) | Browser / Client | API / Backend | `usePlugins()`/`registry.ts` fetch-on-mount, additive to builtin snapshot |
| Origin/trust label rendering | Browser / Client | — | Pure read of a persisted column, no client-side logic (D-09) |
| Uninstall "in use" check | API / Backend | Database | Requires a company-wide scan of `programs.config` JSONB or a maintained counter — must not be client-side (integrity) |
| Drift test (builtin snapshot vs. seeded rows) | Build / CI | — | Static analysis / test script, runs pre-merge, not runtime |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `pg` | 8.11.3 [VERIFIED: package.json] | PostgreSQL client, raw SQL, no ORM | Already the exclusive DB access layer project-wide; CLAUDE.md "No ORM" constraint |
| `zod` | 4.3.6 [VERIFIED: package.json] | Request/DTO validation | Existing convention (`dto/*.dto.ts` in every domain) |
| `express` | 4.18.2 [VERIFIED: package.json] | Router/controller layer | Existing convention |
| PostgreSQL | 15 (postgres:15-alpine) [VERIFIED: docker-compose.yml] | Storage, `NULLS NOT DISTINCT` unique constraints | Confirmed deployed version; feature used in schema design below |

### Supporting
No new runtime dependencies are required. This phase is pure extension of already-installed packages (`pg`, `zod`, `express`) plus existing frontend infra (`react`, `useSyncExternalStore` already used by `registry.ts`).

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `NULLS NOT DISTINCT` unique constraint for builtin (NULL-owner) rows | A reserved sentinel `companies` row (fixed UUID) as the "system publisher" | Sentinel row works on any Postgres version but is an invented convention with no precedent in this codebase (grepped — none found); `NULLS NOT DISTINCT` is a native PG15 feature, zero new invented state, and the project already runs PG15. Recommended: use `NULLS NOT DISTINCT`. |
| Extending `installed_action_grants` with a nullable `plugin_install_id` column | A new parallel `plugin_install_grants` table | Phase 35's own CONTEXT.md explicitly pre-announced the install-scoping-column approach ("forward-compatible, not a redesign"); a parallel table would fork the grant-check code path `actions.service.ts::invoke()` already has and violate the "no parallel action systems" project rule. Recommended: extend, don't fork. |
| Request-time JSONB scan of `programs.config` for uninstall "in use" check | A maintained `plugin_install_usage_count` counter updated on every program save | A live scan is simpler (no new write-path to keep in sync, no risk of counter drift) and this is a low-frequency, admin-facing action (uninstall), not a hot path — acceptable to pay the scan cost. Recommended: scan at request time; counter is discretionary if performance becomes an issue post-launch. |

**Installation:** None — no new packages.

**Version verification:** `pg`, `zod`, `express` versions confirmed directly from `package.json` (root/apps/api) already checked into the repo — no registry lookup needed, these are already running in production. PostgreSQL 15 confirmed from `docker-compose.yml` `image: postgres:15-alpine`.

## Package Legitimacy Audit

No external packages are installed by this phase. All work uses already-installed, already-running dependencies (`pg`, `zod`, `express`, `react`). Package Legitimacy Gate protocol is not applicable — nothing to run `slopcheck`/registry checks against.

**Packages removed due to slopcheck [SLOP] verdict:** none (N/A — no packages evaluated)
**Packages flagged as suspicious [SUS]:** none (N/A)

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────── BROWSER (apps/workspaces) ───────────────────────────┐
│                                                                                   │
│  Palette mount                                                                   │
│    │                                                                             │
│    ├─► (t=0, sync) EXAMPLE_PLUGINS-style bundled builtin snapshot ──► registry   │
│    │                                                                             │
│    └─► (async) plugins.api.ts: GET /plugins/installs ──────┐                    │
│                    │ success: merge installed non-builtins  │                    │
│                    │ failure: keep builtins-only + "couldn't│                    │
│                    │          load installed plugins" note  │                    │
│                    ▼                                        │                    │
│              pluginRegistry (registry.ts, useSyncExternalStore)                  │
│                    │                                                             │
│                    ▼                                                             │
│              Palette UI ── origin badge (D-09) + update-available badge (D-07)   │
│                                                                                   │
│  Install/Uninstall/Upgrade UI actions ──► plugins.api.ts ────────────────────┐   │
│                                                                               │   │
│  DynamicBlockView.tsx::runAction() ──► actionsApi.invoke({..., plugin_id}) ──┤   │
└───────────────────────────────────────────────────────────────────────────┼─┼───┘
                                                                              │ │
┌──────────────────────────────── API (apps/api) ─────────────────────────┼─┼───┐
│                                                                          ▼ ▼   │
│  plugins.routes.ts (authenticateToken + requireCapability)                     │
│    ├─ GET  /plugins                → list visible plugin defs (builtin+own)    │
│    ├─ GET  /plugins/:id/versions   → immutable version rows                    │
│    ├─ GET  /plugins/installs       → company's installs + grant + update flag  │
│    ├─ POST /plugins/:id/install    → pin version + confirm grant (D-04)        │
│    ├─ POST /plugins/installs/:id/upgrade → re-pin, re-confirm if action set Δ  │
│    └─ DELETE /plugins/installs/:id → uninstall, blocked if in-use (D-08)       │
│         │                                                                       │
│         ▼                                                                       │
│  plugins.controller.ts → plugins.service.ts → plugins.repository.ts            │
│         │                        │                                             │
│         │                        ├─► plugin_versions (immutable, read: latest) │
│         │                        ├─► plugin_installs (tenant-pinned version)   │
│         │                        └─► installed_action_grants                   │
│         │                            (extended: + plugin_install_id column)    │
│         │                                                                       │
│  actions.routes.ts: POST /actions/invoke                                       │
│    └─► actions.service.ts::invoke()                                            │
│           ├─ existing: assertCapability('action.invoke'), Zod envelope parse   │
│           ├─ NEW: if plugin_id present → resolve plugin_installs row →         │
│           │       look up installed_action_grants WHERE plugin_install_id=…    │
│           ├─ else (no plugin_id, legacy/system caller) → fall back to          │
│           │       WHERE plugin_install_id IS NULL AND tenant_id=… (old shape)  │
│           └─ existing: idempotent invoke, ACTION_HANDLERS dispatch, audit      │
└─────────────────────────────────────────────────────────────────────────────────┘
                                          │
                                          ▼
                              PostgreSQL 15 (plugin_versions, plugin_installs,
                              installed_action_grants, programs [JSONB scan for
                              uninstall in-use check])
```

### Recommended Project Structure
```
apps/api/src/domains/plugins/
├── plugins.controller.ts     # HTTP handlers, thin delegation
├── plugins.service.ts        # install/uninstall/upgrade orchestration, grant-confirm gate
├── plugins.repository.ts     # plugin_versions/plugin_installs CRUD, ON CONFLICT idempotency
├── plugins.types.ts          # PluginOrigin, PluginVersionRow, PluginInstallRow, etc.
├── plugins.routes.ts         # Router, requireCapability wiring
└── dto/
    └── plugins.dto.ts        # Zod: InstallPluginSchema, UpgradePluginSchema, etc.

database/migrations/
└── 031_plugins.sql           # plugin_versions, plugin_installs, ALTER installed_action_grants

apps/workspaces/src/lib/
├── api/plugins.api.ts                       # thin apiFetch<T> wrappers mirroring actions.api.ts
└── miniProgram/plugins/
    ├── registry.ts                          # MODIFIED: hydrate() method added, seed stays builtin-only
    ├── builtinSnapshot.ts                   # RENAMED/kept from examples.ts — the D-02 offline fallback
    ├── builtinSnapshot.drift.test.ts        # NEW: mirrors actionKindsDrift.test.ts, compares snapshot vs seeded DB rows
    └── manifest.ts                          # unchanged (origin?, durableAction? already present)
```

### Pattern 1: Immutable per-version row with read-time "latest"
**What:** Every publish creates a brand-new row; nothing is ever `UPDATE`d after insert (except non-identity metadata that doesn't affect PLG-02's immutability guarantee, if any). "Latest" is computed via `ORDER BY ... DESC LIMIT 1` or a `MAX()`-keyed window function at read time — never a `current_version` pointer column mutated in place.
**When to use:** Every `plugin_versions` read that needs "the latest version of plugin X."
**Example:**
```sql
-- Source: pattern mirrors immutable-row precedent in 027_workflows.sql (workflow_runs
-- has its own row per run, never mutated after insert except status/timestamps —
-- plugin_versions goes further: NO column is ever updated after insert, full stop).
SELECT DISTINCT ON (id) *
FROM plugin_versions
WHERE (publisher_company_id = $1 OR publisher_company_id IS NULL)
ORDER BY id, version DESC  -- requires semver-aware ordering; see Pitfall 2 below
```

### Pattern 2: Install-scoped grant lookup extending an existing table
**What:** `installed_action_grants` gains a nullable `plugin_install_id UUID REFERENCES plugin_installs(id) ON DELETE CASCADE`. A grant row with `plugin_install_id IS NULL` means "legacy company-wide grant" (Phase 35 shape, e.g. from the internal `workspace.admin`-gated grant endpoint that still exists); a grant row with `plugin_install_id` set means "this specific plugin install may invoke this action_kind."
**When to use:** `plugins.service.ts::install()`/`upgrade()` write these rows; `actions.service.ts::invoke()` reads them.
**Example:**
```sql
-- Source: extends database/migrations/030_actions.sql's installed_action_grants
ALTER TABLE installed_action_grants
  ADD COLUMN IF NOT EXISTS plugin_install_id UUID REFERENCES plugin_installs(id) ON DELETE CASCADE;

-- Old UNIQUE (tenant_id, action_kind) would collide once two installs both
-- declare the same action_kind for the same tenant — must be replaced.
ALTER TABLE installed_action_grants
  DROP CONSTRAINT IF EXISTS installed_action_grants_tenant_kind_uniq;
ALTER TABLE installed_action_grants
  ADD CONSTRAINT installed_action_grants_tenant_install_kind_uniq
  UNIQUE NULLS NOT DISTINCT (tenant_id, plugin_install_id, action_kind);
```
```typescript
// Source: extends apps/api/src/domains/actions/actions.repository.ts::findGrant
async findGrantForInvocation(tenantId: string, actionKind: ActionKind, pluginInstallId: string | null) {
  const { rows } = await db.query(
    `SELECT * FROM installed_action_grants
     WHERE tenant_id = $1 AND action_kind = $2
       AND plugin_install_id IS NOT DISTINCT FROM $3`,
    [tenantId, actionKind, pluginInstallId],
  );
  return rows[0] ?? null;
}
```

### Pattern 3: Builtin auto-install bootstrap (D-05)
**What:** A migration or idempotent bootstrap routine ensures every company has a `plugin_installs` row (pinned to the seeded builtin's version) plus an auto-confirmed grant for each builtin's declared `durableAction.kind`, without requiring a UI install step.
**When to use:** On company creation (hook into existing company-creation path) AND as a one-time backfill migration for existing companies (this milestone already has companies from prior phases).
**Example (conceptual — exact hook point is planner's task):**
```sql
-- Backfill for existing companies (idempotent; run once per company that
-- doesn't already have this install).
INSERT INTO plugin_installs (tenant_id, plugin_id, pinned_version, origin_at_install)
SELECT c.id, 'vectra.runworkflow', '1.0.0', 'builtin'
FROM companies c
WHERE NOT EXISTS (
  SELECT 1 FROM plugin_installs pi
  WHERE pi.tenant_id = c.id AND pi.plugin_id = 'vectra.runworkflow'
)
ON CONFLICT DO NOTHING;
```

### Anti-Patterns to Avoid
- **Mutating a published `plugin_versions` row in place:** Explicitly disallowed by PLG-02 and the Anti-scope table in REQUIREMENTS.md ("Mutable 'latest' version pointer swapped in place... GitHub-Actions tag-mutation supply-chain risk class"). Every publish = new row, always.
- **Trusting a client-supplied grant/confirmation flag on invoke:** The grant check must always re-query `installed_action_grants` server-side inside `actions.service.ts::invoke()`; never accept a `confirmed: true` boolean from the request body as proof of a real grant.
- **Forking a second grant table instead of extending `installed_action_grants`:** Violates the project's explicit "no parallel action systems" rule and Phase 35's forward-compatibility note.
- **Silent auto-upgrade:** Never automatically re-pin `plugin_installs.pinned_version` to a newer version without an explicit user action — Anti-scope table calls this out directly (PLG-03).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Semver comparison for "latest version" / "update available" | A custom string-comparison version sorter | PostgreSQL's own numeric-aware `ORDER BY` on a normalized `(major, minor, patch)` tuple stored as generated columns, OR a small vetted comparator if versions are guaranteed strict semver | String `ORDER BY version DESC` breaks on `'1.10.0' < '1.9.0'` lexicographically — a documented pitfall below |
| Cross-tenant plugin visibility filtering | Ad-hoc `WHERE` clauses scattered across multiple queries | One centralized repository method (`listVisiblePlugins(tenantId)`) that every list/get path calls | Matches the project's MKT-03 pattern already planned for Phase 39 ("one centralized ... query") — establish the habit now |
| JSONB scan for "plugin in use" | A full application-level fetch-all-programs-then-filter-in-JS loop | A single SQL query using `jsonb_path_exists`/`@>` containment against `programs.config` | Postgres JSONB operators push the filter to the database; scanning all programs into Node for every uninstall click is needlessly slow and memory-heavy as program count grows |

**Key insight:** Everything genuinely novel in this phase (immutable versioned rows, install-scoped grants) has a close-but-not-identical existing analog in this same codebase (`workflow_runs`, `installed_action_grants`). The temptation is to copy those patterns exactly; the discipline is copying the *shape* (idempotent SQL, tenant scoping, ON CONFLICT semantics) while correctly diverging where the underlying requirement differs (true immutability vs. workflow_runs' status-field-only mutation).

## Common Pitfalls

### Pitfall 1: Lexicographic version-string ordering silently mis-selects "latest"
**What goes wrong:** `ORDER BY version DESC` on a plain `TEXT` column ranks `'1.9.0'` above `'1.10.0'` because string comparison, not semver comparison, is used.
**Why it happens:** Postgres has no native semver type; naive `TEXT` sort is the easy-but-wrong default.
**How to avoid:** Store version as `TEXT` for display but add generated integer columns (`major INT, minor INT, patch INT` populated from parsing at insert time, or a computed `version_sort` composite) and `ORDER BY major DESC, minor DESC, patch DESC`. Enforce the semver shape via a `CHECK` constraint or Zod validation before insert.
**Warning signs:** A "10.0.0" release appears below "9.0.0" in the update-available check; an upgrade offers a numerically older version as "latest."

### Pitfall 2: Per-install grant check breaks Phase 36's already-shipped caller silently
**What goes wrong:** If the invoke envelope gains a `plugin_id` field and the grant lookup switches to `plugin_install_id`-scoped only, any caller that doesn't send `plugin_id` (including Phase 36's shipped `DynamicBlockView.tsx::runAction()` until it's updated) will find no grant and get a 403 — appearing to "regress" a shipped feature.
**Why it happens:** The invoke path and grant model are both being changed in the same phase; the frontend caller must be updated in lockstep or the D-05 "keep Phase 36 working" success criterion silently fails.
**How to avoid:** Treat "update `DynamicBlockView.tsx`/`durableAction.ts`/`actionsApi.invoke()` to pass the plugin id" as an explicit, tested task in this phase's plan — not an incidental side-effect. Add a fallback lookup path (`plugin_install_id IS NULL`) only as a transitional safety net, not a permanent design.
**Warning signs:** Manual/automated re-test of Phase 36's "Run Workflow" builtin returns 403 after this phase ships.

### Pitfall 3: `publisher_company_id` NULL handling breaks the immutability unique constraint
**What goes wrong:** Using a plain `UNIQUE (publisher_company_id, id, version)` constraint (default PG behavior) allows unlimited duplicate builtin rows because every NULL is "distinct from every other NULL" — silently defeating PLG-02's immutability/uniqueness guarantee for exactly the builtin rows the drift test (D-02) depends on being singular.
**Why it happens:** Standard SQL NULL semantics, not a Postgres bug — easy to overlook when copy-pasting a `UNIQUE(...)` clause from another table in this codebase (none of which use nullable key columns today).
**How to avoid:** Use `UNIQUE NULLS NOT DISTINCT (publisher_company_id, id, version)` (PostgreSQL 15+, confirmed available) so NULL-owner (builtin) rows are still deduplicated correctly.
**Warning signs:** Re-running the builtin-seed migration/bootstrap twice creates duplicate `plugin_versions` rows for `vectra.runworkflow` instead of being a no-op.

### Pitfall 4: Action-set-diff logic false-negatives on key ordering / representation
**What goes wrong:** Comparing "declared action set changed" between two versions by comparing serialized JSON strings (e.g., `JSON.stringify(actionKinds) !== JSON.stringify(prevActionKinds)`) can flag a no-op reorder as a change, or worse, miss a real change if arrays happen to serialize identically after some transformation.
**Why it happens:** Order-sensitive string comparison instead of set comparison.
**How to avoid:** Normalize both sides to a sorted, deduplicated array (or `Set`) before comparing; compare structurally, not as opaque strings.
**Warning signs:** A version bump that only reorders an unchanged action list re-triggers the D-04 consent gate unnecessarily (annoying but not unsafe), or — the dangerous direction — a genuinely changed action set fails to re-trigger consent because of a comparison bug (unsafe; violates PLG-04's literal requirement).

### Pitfall 5: `programs.config` JSONB scan for "in use" must be tenant-scoped
**What goes wrong:** A query that scans `programs.config` for plugin references without also filtering `WHERE company_id = $tenantId` would (at best) waste work scanning other tenants' programs, and (at worst, if the count/list is ever surfaced to the user) leak cross-tenant information about which other companies use a given plugin.
**Why it happens:** Copy-pasting a JSONB containment query without carrying over the tenant filter every other query in this domain (correctly) has.
**How to avoid:** Always scope: `WHERE company_id = $1 AND config @> '{"blocks":[{"pluginId": "..."}]}'` (adjust operator/path to actual JSONB shape) or `jsonb_path_exists(config, '$.blocks[*] ? (@.pluginId == "...")')`.
**Warning signs:** In-use count for a plugin looks implausibly high relative to the installing company's own program count.

## Code Examples

### `plugins.dto.ts` — install/upgrade Zod schemas (mirrors `actions.dto.ts` conventions)
```typescript
// Source: pattern from apps/api/src/domains/actions/dto/actions.dto.ts
import { z } from 'zod';

export const InstallPluginSchema = z.object({
  version: z.string().trim().min(1),
  // Explicit, non-optional confirmation of the exact action kinds the user
  // reviewed — never inferred server-side from the manifest alone, so the
  // audit trail proves what was actually shown/confirmed (D-04).
  confirmed_action_kinds: z.array(z.string()).min(0),
});

export const UpgradePluginInstallSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).optional(), // required only if action set changed — service layer enforces
});

// Deliberately does NOT include tenant_id/company_id — always derived from
// RequestContext server-side (same rule as CreateGrantSchema in actions.dto.ts).
```

### `plugins.api.ts` — frontend client (mirrors `actions.api.ts`)
```typescript
// Source: pattern from apps/workspaces/src/lib/api/actions.api.ts
import { apiFetch } from './client';

export interface InstalledPlugin {
  install_id: string;
  plugin_id: string;
  pinned_version: string;
  origin: 'builtin' | 'company' | 'ai' | 'marketplace';
  granted_action_kinds: string[];
  update_available_version: string | null;
}

const BASE = '/api/v1/plugins';

export const pluginsApi = {
  listInstalls: () => apiFetch<{ installs: InstalledPlugin[] }>(`${BASE}/installs`, 'GET'),
  install: (pluginId: string, data: { version: string; confirmed_action_kinds: string[] }) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/${pluginId}/install`, 'POST', data),
  uninstall: (installId: string) =>
    apiFetch<{ ok: true }>(`${BASE}/installs/${installId}`, 'DELETE'),
  upgrade: (installId: string, data: { version: string; confirmed_action_kinds?: string[] }) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/installs/${installId}/upgrade`, 'POST', data),
};
```

### Extending the invoke envelope (backend) — the load-bearing cross-cutting change
```typescript
// Source: extends apps/api/src/domains/actions/dto/actions.dto.ts
export const ActionInvokeEnvelopeSchema = z.object({
  action_kind: z.enum(ACTION_KINDS),
  input: z.record(z.string(), z.unknown()).default({}),
  idempotency_key: z.string().trim().min(1).max(200).optional(),
  // NEW: identifies which plugin install is invoking, so actions.service.ts
  // can resolve an install-scoped grant instead of a bare tenant-wide one.
  // Optional for backward compatibility with any non-plugin/system caller.
  plugin_id: z.string().trim().min(1).max(200).optional(),
});
```

### Extending the frontend invoke call site
```typescript
// Source: extends apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx::runAction
const detail = await actionsApi.invoke({
  action_kind: manifest.durableAction.kind,
  input,
  idempotency_key: clickKey,
  plugin_id: manifest.id, // NEW — required for D-03 per-install grant resolution
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|---------------|--------|
| In-memory `pluginRegistry` seeded once from `EXAMPLE_PLUGINS`, process-lifetime only | Backend-persisted registry, hydrated per-session over HTTP | This phase (37) | Plugins survive server restarts, are company-scoped, and are installable/uninstallable — the actual point of the phase |
| Company-wide `(tenant_id, action_kind)` grant (Phase 35) | Install-scoped `(tenant_id, plugin_install_id, action_kind)` grant | This phase (37) | Two different plugins declaring the same `action_kind` no longer implicitly share a grant; revoking one install's grant doesn't need to (and can't) affect another install's grant |

**Deprecated/outdated:**
- `EXAMPLE_PLUGINS` as the sole seed source is retired as the *runtime* source of truth (D-01/D-02) but its content survives as the bundled offline-fallback snapshot — not deleted, repurposed.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `plugin_installs`/`plugin_versions` exact column names and the `publisher_company_id` nullable + `NULLS NOT DISTINCT` design are a recommendation, not verified against an existing identical pattern in this codebase (no prior nullable-key-column table exists here) | Standard Stack, Architecture Patterns | Low-medium — the SQL feature itself is verified/correct (PG15 docs cross-checked), but the specific column layout is this research's own design, not lifted from an existing file. Planner should treat schema as a strong starting point, open to refinement. |
| A2 | The invoke envelope needs a new `plugin_id` (or `plugin_install_id`) field threaded through `DynamicBlockView.tsx` → `actionsApi.invoke()` → `ActionInvokeEnvelopeSchema` → `actions.service.ts` to make per-install grants enforceable | Summary, Pitfall 2, Code Examples | High if wrong — if the planner instead assumes the existing company-wide grant shape can stay untouched, D-03 (per-install scoping) will not actually be enforced, silently failing PLG-04's intent even though tables named "plugin_installs" exist |
| A3 | Origin values `company`/`ai`/`marketplace` will have no real seeded rows in Phase 37 (only `builtin` is populated end-to-end, since AI-authoring is Phase 38 and marketplace publish is Phase 39) — this phase builds the generic mechanism but can only be exercised live for builtins | Architecture Patterns, Don't Hand-Roll | Medium — affects test/verification scope: planner should not expect a real `company`/`marketplace` install to be demonstrable end-to-end in this phase's verification without a manually-inserted test row |
| A4 | Uninstall "in use" check is recommended as a request-time JSONB scan over `programs.config`, not a maintained counter | Standard Stack (Alternatives), Pitfall 5 | Low — explicitly left as Claude's discretion in CONTEXT.md; if scan performance proves inadequate at higher program counts, a counter can be added later without breaking the API contract |

**If this table is empty:** N/A — assumptions listed above need planner awareness before locking task-level design, particularly A2.

## Open Questions (RESOLVED)

> All three carried a recommendation that the plans concretely adopted: OQ1 → 37-03, OQ2 → 37-01/37-02/37-04, OQ3 → 37-02 Task 2.

1. **Does `plugin_id` in the invoke envelope resolve to a specific `plugin_installs.id`, or to the manifest's stable string id (`plugin_versions.id`) requiring a secondary lookup?**
   - What we know: `PluginBlockManifest.id` (e.g., `"vectra.runworkflow"`) is already available at the `DynamicBlockView.tsx` call site with no extra plumbing.
   - What's unclear: Whether `actions.service.ts::invoke()` should resolve `(tenant_id, plugin_id)` → the tenant's `plugin_installs` row (one extra query) or whether the frontend should instead send the install row's own UUID (requires the frontend to know its own install id, which it currently doesn't track per-block).
   - Recommendation: Send the stable string `plugin_id` (simpler frontend, no new state to track) and resolve server-side — mirrors how `action.workflow.run`'s `workflow_id` is already resolved server-side today.

2. **Where exactly does the builtin auto-install bootstrap run — a one-time data migration, a lazy check-and-insert in the palette-hydration read path, or a hook on company creation?**
   - What we know: D-05 requires every company (existing and future) to have the builtin install+grant with no user action.
   - What's unclear: The codebase's company-creation flow location wasn't traced in this research pass (out of the explicitly-listed canonical files); planner should locate it before committing to a hook-based approach.
   - Recommendation: A migration-time backfill (idempotent, `INSERT ... WHERE NOT EXISTS`) for existing companies, PLUS a lazy idempotent check inside the plugin-list/installs read path (so a company created after this migration runs — via any path — still self-heals on first read) is the safest combination; avoids depending on finding/modifying every company-creation code path.

3. **Exact JSONB shape of `programs.config.blocks[].pluginId` for the D-08 "in use" query — is `blocks` always a top-level array, or can it be nested (e.g., inside a canvas/grid structure)?**
   - What we know: `apps/workspaces/src/lib/miniProgram/blocks.ts` confirms `kind: 'plugin'` blocks carry a `pluginId` field; `registry.tsx` confirms `PluginBlockInstance` is keyed by `pluginId`.
   - What's unclear: The exact persisted JSON structure of `programs.config` (top-level `blocks` array vs. some other nesting) was not directly inspected in this research pass.
   - Recommendation: Planner/implementer should read one real `programs.config` row (or the builder's save serialization code) before writing the JSONB containment query, to get the path exactly right rather than guessing.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| PostgreSQL | `UNIQUE NULLS NOT DISTINCT` constraint (schema design) | ✓ | 15-alpine [VERIFIED: docker-compose.yml] | If ever downgraded below PG15, fall back to a reserved sentinel `companies` row for builtin `publisher_company_id` instead of NULL |

**Missing dependencies with no fallback:** none
**Missing dependencies with fallback:** none — PostgreSQL 15 is already the running version; no action needed

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework (backend, `apps/api`) | Node built-in `node:test` via `ts-node/register` [VERIFIED: apps/api/package.json script] |
| Framework (frontend, `apps/workspaces`) | No test framework configured in `package.json` scripts — existing plugin tests (`examples.test.ts`, `actionKindsDrift.test.ts`) are plain `node:assert` scripts run ad hoc via `npx tsx` [VERIFIED: file inspection] |
| Config file | `apps/api`: none beyond the `package.json` `test` script glob (`src/**/*.test.ts`) |
| Quick run command (backend) | `npm --prefix apps/api test -- --test-name-pattern="plugins"` (or run the single new test file directly with `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.repository.test.ts`) |
| Quick run command (frontend) | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.drift.test.ts` |
| Full suite command (backend) | `npm --prefix apps/api test` |
| Full suite command (frontend) | No aggregate runner exists — each `*.test.ts` under `plugins/` must be run individually via `npx tsx <file>`, matching the existing precedent (`examples.test.ts`, `actionKindsDrift.test.ts` are run this way, not via a suite command) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PLG-01 | Backend list/install endpoints return persisted rows, not in-memory seed | unit (repository, mocked `db.query`) | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.repository.test.ts` | ❌ Wave 0 |
| PLG-02 | Two installs of the same `(publisher_company_id NULL, id, version)` triple never produce duplicate rows; no `UPDATE` path exists on `plugin_versions` | unit (repository — assert `ON CONFLICT`/constraint behavior against a fake client) + SQL-level constraint test | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.repository.test.ts` | ❌ Wave 0 |
| PLG-03 | Install pins an explicit version; uninstall is blocked when in-use; no auto-update occurs on a later `GET` | unit (service) | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` | ❌ Wave 0 |
| PLG-04 | Install requires `confirmed_action_kinds`; upgrade with a changed action set blocks until re-confirmed | unit (service, mirrors `actions.service.test.ts`'s grant-check assertions) | `node --require ts-node/register --test apps/api/src/domains/plugins/plugins.service.test.ts` | ❌ Wave 0 |
| PLG-04 (cross-cutting) | `actions.service.ts::invoke()` still resolves a valid grant for Phase 36's builtin `action.workflow.run` caller under the new per-install check | unit (extend existing `actions.service.test.ts`) + manual re-verification of Phase 36's 36-03 checkpoint | `node --require ts-node/register --test apps/api/src/domains/actions/actions.service.test.ts` | ✅ existing file, needs new cases |
| PLG-05 | Origin label present and correct on every plugin the palette/install-list renders | unit (frontend, `builtinSnapshot.drift.test.ts`-style plain assert) + manual visual check | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/originLabel.test.ts` (new) | ❌ Wave 0 |
| PLG-01/PLG-02 (drift guard) | Bundled builtin snapshot and seeded DB rows never diverge | build/CI drift test, mirrors `actionKindsDrift.test.ts` | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.drift.test.ts` (new) | ❌ Wave 0 — but has a direct existing pattern to copy |

### Sampling Rate
- **Per task commit:** Run the single new/modified test file directly (backend: `node --require ts-node/register --test <file>`; frontend: `npx tsx <file>`)
- **Per wave merge:** `npm --prefix apps/api test` (full backend suite) + manually run every frontend plugin test file under `apps/workspaces/src/lib/miniProgram/plugins/*.test.ts`
- **Phase gate:** Full backend suite green + all frontend plugin test files pass + Phase 36's 36-03 manual checkpoint re-verified (not just assumed) before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `apps/api/src/domains/plugins/plugins.repository.test.ts` — covers PLG-01, PLG-02
- [ ] `apps/api/src/domains/plugins/plugins.service.test.ts` — covers PLG-03, PLG-04
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/builtinSnapshot.drift.test.ts` — covers PLG-01/PLG-02 drift guard, direct copy of `actionKindsDrift.test.ts`'s pattern
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/originLabel.test.ts` (or fold into an existing manifest test) — covers PLG-05
- [ ] New test cases added to existing `apps/api/src/domains/actions/actions.service.test.ts` — covers the per-install grant check hook and the Phase 36 backward-compat path
- [ ] No framework install needed — both `node:test` (backend) and plain `node:assert`+`tsx` (frontend) are already the established, zero-new-dependency pattern

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-------------------|
| V2 Authentication | no (unchanged) | Existing `authenticateToken` middleware, reused as-is on the new `plugins.routes.ts` |
| V3 Session Management | no (unchanged) | N/A — no new session handling |
| V4 Access Control | yes | New `CapabilityName` entries recommended: reuse `workspace.admin`-gated for install/uninstall/upgrade (mutating, grant-creating actions — matches Phase 35's precedent of gating `createGrant`/`listGrants` behind `workspace.admin`), and a lighter authenticated-company check (e.g. existing `program.build`/`module.access` shape) for read-only list/palette-hydration endpoints |
| V5 Input Validation | yes | Zod schemas (`InstallPluginSchema`, `UpgradePluginInstallSchema`) — version strings, action-kind arrays validated server-side before any DB write |
| V6 Cryptography | no | Not applicable — no new secrets/credentials in this phase |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|----------------------|
| Cross-tenant plugin/install visibility leak (company A sees company B's private plugin versions or install list) | Information Disclosure | Every repository query filters `WHERE tenant_id = $1` or `WHERE (publisher_company_id = $1 OR publisher_company_id IS NULL)` — never a bare cross-tenant `SELECT *`. Mirrors the pattern already tested in `actions.repository.test.ts`'s "repository tenant scoping is present" test — a Phase 37 equivalent test is recommended. |
| Client-supplied grant/confirmation spoofing (a crafted request body claims `confirmed_action_kinds` without the server verifying the manifest's actual declared kinds match) | Tampering / Elevation of Privilege | `plugins.service.ts::install()` must independently read the target version's manifest, compute its own declared action-kind set, and reject if the client's `confirmed_action_kinds` doesn't structurally match (a set-equality check per Pitfall 4) — never trust the client's list as the source of truth for what gets granted. |
| Grant confusion across plugin installs (Plugin A's install accidentally resolves/uses Plugin B's grant because the lookup key is too loose) | Elevation of Privilege | The `plugin_install_id` foreign key ties a grant row to exactly one install row; the lookup in `actions.service.ts::invoke()` must use `plugin_install_id = $X`, never a bare `action_kind` match that could silently satisfy from an unrelated install's grant. |
| Uninstall bypassing the in-use check via a race (program saved with the plugin block between the check and the delete) | Tampering (data integrity, not security-critical but correctness-critical) | Wrap the in-use check + delete in a single transaction (`BEGIN` ... re-check inside the same transaction ... `DELETE` ... `COMMIT`), matching the transactional pattern already used in `actions.service.ts::invoke()`. |

## Sources

### Primary (HIGH confidence)
- `apps/api/src/domains/actions/actions.repository.ts`, `actions.service.ts`, `actions.controller.ts`, `actions.routes.ts`, `actions.types.ts`, `dto/actions.dto.ts`, `actions.handlers.ts` — read in full, this session
- `apps/api/src/domains/actions/actions.repository.test.ts` — read in full, this session (test pattern precedent)
- `database/migrations/030_actions.sql`, `027_workflows.sql`, `004_projects_and_programs.sql` — read in full, this session
- `apps/workspaces/src/lib/miniProgram/plugins/registry.ts`, `manifest.ts`, `examples.ts`, `examples.test.ts`, `actionKindsDrift.test.ts`, `durableAction.ts` — read in full, this session
- `apps/workspaces/src/lib/miniProgram/blocks.ts`, `registry.tsx` (mini-program engine, plugin block keying) — read in full, this session
- `apps/workspaces/src/lib/api/actions.api.ts` — read in full, this session (frontend API-client precedent)
- `apps/api/src/core/capabilities/index.ts`, `apps/api/src/core/auth/request-context.ts`, `apps/api/src/domains/index.ts` — read in full, this session
- `.planning/phases/37-backend-plugin-registry-install/37-CONTEXT.md`, `.planning/phases/35-action-capability-foundation/35-CONTEXT.md`, `.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md`, `.planning/STATE.md`, `docker-compose.yml`, `apps/api/package.json` — read in full, this session
- PostgreSQL `UNIQUE NULLS NOT DISTINCT` (PG15+ feature) — cross-verified via web search against PostgreSQL 15 release documentation

### Secondary (MEDIUM confidence)
None — all findings in this research trace directly to files read in this session or a cross-verified official PostgreSQL feature.

### Tertiary (LOW confidence)
None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — zero new dependencies, all versions confirmed directly from checked-in `package.json`/`docker-compose.yml`
- Architecture: HIGH for domain layering (direct copy of a one-phase-old, in-repo analog); MEDIUM for the exact `plugin_versions`/`plugin_installs` column layout (this research's own design, not lifted verbatim from an existing table — flagged as A1 in Assumptions Log)
- Pitfalls: HIGH — each pitfall traces to a specific, verifiable mechanism (SQL NULL semantics, string vs. numeric version ordering, a concretely-identified missing field in an already-read file)

**Research date:** 2026-07-22
**Valid until:** 30 days (stable internal codebase patterns; not dependent on fast-moving external ecosystem)
