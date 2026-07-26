# Phase 39: Marketplace Publish & Review Gate - Research

**Researched:** 2026-07-26
**Domain:** Cross-tenant review-gated publish flow + on-prem catalog sync, extending the existing `plugins` domain (Express/Postgres, no new dependencies)
**Confidence:** HIGH (codebase-grounded; no external library research required — this phase is pure extension of Phase 37's shipped schema/domain)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Reviewer Workflow**
- **D-01:** The env-configured reviewer allow-list matches by **email**, not user id (e.g. `MARKETPLACE_REVIEWERS=alice@co.com,bob@co.com`) — human-readable/maintainable in deploy config, consistent with how other optional env vars (`MS_CLIENT_ID`, etc.) are documented in `.env.example`. Requires a lookup from the authenticated user's email to check allow-list membership at request time.
- **D-02:** Reviewers get a **dedicated review queue page** (new small UI surface, not API-only) listing submitted versions cross-company with approve/reject actions — there is no admin/reviewer surface anywhere in the codebase to extend, so this is new but scoped to a single list+action view.
- **D-03:** The review queue shows the **full manifest JSON + declared_action_kinds + publishing company** per submission — enough to judge both UI behavior and capability blast-radius in one view, no drill-in required.
- **D-04:** Reject/revoke actions **require a short text reason**, stored on the version/review row. The publisher finds out passively — next time they view their plugin's submission/install status — no new notification channel or background polling.

**Submission & Catalog Browsing**
- **D-05:** "Submit for marketplace" is a **new action on the existing Installed Plugins management surface** (`InstalledPluginsCard.tsx`), available on a company-owned (non-builtin) install — reuses the existing management UI rather than adding a standalone publishing page.
- **D-06:** Other companies discover approved+published plugins **inline in the existing palette** — `listVisiblePlugins()` (or its replacement centralized query per MKT-03) is extended to also return other companies' approved+published rows alongside builtin/own-company plugins, tagged with the existing `origin: 'marketplace'` label (PLG-05 already requires this badge). No new dedicated "browse marketplace" page.
- **D-07:** A company **can submit an AI-authored plugin (`origin: 'ai'`) directly** for marketplace review — no forced re-authoring/promotion to `company` origin first. This matches AIP-02's "can be promoted into Phase 39's submission flow without going through a second gate." The version's `origin` column flips to `'marketplace'` only once actually approved and published.
- **D-08:** Installing a marketplace-origin plugin still goes through the **exact same capability-grant confirmation screen** as any `company`/`ai` install (PLG-04) — no exception. Review approval is a curation/UI-safety signal for the catalog, not a substitute for the installing company's own action-grant consent.

**Revocation UX**
- **D-09:** A revoked version shows as a **warning badge on that specific install row** in `InstalledPluginsCard.tsx` (reusing the same visual slot as the existing "update available" badge), carrying the reviewer's reason from D-04 — no new banner/forced-acknowledgment system.
- **D-10:** Revocation is a **visual flag only** — it does NOT touch `installed_action_grants` or otherwise block the install's durable actions from executing. This matches MKT-04's literal wording ("visible flag rather than a silent uninstall") and avoids creating a second enforcement path alongside Phase 35's existing grant checks (mirrors the platform's general "don't duplicate enforcement" principle already applied to the credit-risk semaphore).
- **D-11:** A revoked version is a **permanent dead-end row** — the publisher cannot edit/resubmit the same version. Any fix ships as a new version number through the normal submit flow (existing MKT-02 patch/minor/major re-review rules apply as usual). This follows directly from PLG-02's immutable-per-version-row rule already locked in Phase 37 — no reopening an immutable row.

**On-Prem Catalog Sync**
- **D-12:** On-prem/air-gapped participation is a **manual export/import bundle** (JSON), not any form of live/optional network pull — the only shape consistent with "never assumed to have live cloud reach" for genuinely air-gapped installs.
- **D-13:** The **export endpoint is reviewer-only** (`GET /api/v1/plugins/marketplace/export` or similar, gated by the same D-01 allow-list check as approve/reject) — the export is a curated cross-tenant catalog dump and sits behind the same trust boundary as approving a submission, not open to any authenticated company user.
- **D-14:** The **import endpoint is admin-only and gated by `deploymentCapabilities.mode === 'on-prem'`**, upserting `plugin_versions` by `(publisher_company_id, id, version)` identity and **skipping rows that already exist on conflict** — immutable versions mean "skip on conflict" is always correct; there is never a legitimate "overwrite an existing version" case.
- **D-15:** On-prem **tracks and surfaces a last-synced timestamp** (a small sync-metadata row/column, `imported_at`) shown wherever marketplace-origin plugins appear — cheap to add, and directly avoids the "looks broken, files a support ticket" on-prem UX pitfall this milestone's research explicitly flagged for marketplace features.

### Claude's Discretion
- Exact review-state storage shape: a `status` column (+`reviewed_by`/`reviewed_at`/`review_reason`) directly on `plugin_versions` vs. a separate `plugin_reviews`/`plugin_publish_requests` table joined 1:1 — research/planning decides based on which keeps the MKT-03 "one centralized query" cleanest, following the existing single-connection-transaction and per-table-ownership patterns already used in `plugins.repository.ts`.
- Exact migration number (next after `031_plugins.sql`) and column/table names for the review-state and sync-metadata additions.
- Exact route paths and DTO shapes for submit/approve/reject/revoke/export/import — should extend `plugins.routes.ts`/`plugins.dto.ts` following the established `[domain].controller.ts → .service.ts → .repository.ts` layering, not a new domain.
- Whether the reviewer allow-list check is a new small middleware/helper (e.g. `requireMarketplaceReviewer(ctx)`) or inlined per-route — planning's call, but it must be centrally defined once and reused by review-queue-read, approve, reject, revoke, and export routes (all five need the same check).
- Exact UI placement/wording of the review queue page and the "submit for marketplace" action's confirmation copy.
- How "patch release, no action-set change" auto-approval is technically detected — the existing `version_major`/`version_minor`/`version_patch` columns and `declared_action_kinds` array already carry everything needed; planning decides the exact comparison/trigger point (on submit vs. a separate auto-review step).

### Deferred Ideas (OUT OF SCOPE)
None beyond what REQUIREMENTS.md already places in v2/Out of Scope (usage-gated promotion tiers, paid/revenue-share plugins, external/anonymous publishers) — discussion stayed within phase scope. Also out of scope per the phase description: connector lifecycle (Phase 40+), any new standalone "browse the marketplace" UI.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| MKT-01 | Publishing a plugin version across companies is an explicit per-version submission flow (`draft → submitted → approved/rejected → published`), never automatic on save. | §Review-State Storage Design, §State Machine, Code Example "Submit for marketplace" |
| MKT-02 | A human review gate blocks the first cross-company publish of any plugin version; reviewer identity is an env-configured allow-list; automated structural re-review is acceptable only for patch releases that don't change the declared action set. | §Reviewer Identity Gap (email-in-JWT finding), §Patch-Release Auto-Approval Detection |
| MKT-03 | Every cross-company catalog read goes through one centralized `approved + published` repository query/view; installs and review records stay tenant-scoped, proven by a tenant-isolation test. | §Centralized Catalog Query Design, §The Second Read Path Gotcha (`getVersion`), §Tenant-Isolation Test Design |
| MKT-04 | A reviewer can reject or revoke/un-publish a version after the fact; revocation surfaces as a visible flag rather than silently uninstalling. | §State Machine (terminal `revoked` state), Code Example "Revoke", `InstalledPluginsCard.tsx` badge pattern already read |
| MKT-05 | On-prem/air-gapped deployments participate via a catalog sync/export-import bundle, gated by `deploymentCapabilities`, never assumed network-reachable. | §Export/Import Bundle Design, §The FK Portability Gotcha, §`deploymentCapabilities` Extension |
</phase_requirements>

## Summary

This phase adds review-gated cross-company publishing on top of the immutable `plugin_versions` schema Phase 37 already shipped (`database/migrations/031_plugins.sql`, `apps/api/src/domains/plugins/*`). No new libraries or services are needed — everything is additive columns on `plugin_versions`, five to six new routes on the existing `plugins` domain, one new reviewer-only frontend page, and two small extensions to `InstalledPluginsCard.tsx`. The genuinely open design questions (flagged for this research pass) are: (1) where review-state lives and how the "one centralized query" is structurally guaranteed, not just conventionally followed; (2) a codebase gap that blocks D-01 as literally stated — the JWT payload and `RequestUser` type carry no `email` field, so the reviewer allow-list check needs a DB lookup, not a free field read; (3) a second, easy-to-miss read path (`getVersion()`, used by `install()`) that must also honor the review-state filter or cross-company installs of published plugins will 404; and (4) the on-prem export/import bundle carries two foreign keys (`publisher_company_id`, `reviewed_by`) that reference rows (`companies`, `users`) that structurally cannot exist with matching UUIDs on an independently-provisioned on-prem instance — this needs an explicit placeholder-row strategy or the FK insert fails outright.

**Primary recommendation:** Store review state as additive columns directly on `plugin_versions` (not a joined table), centralize the entire cross-tenant visibility predicate in one Postgres SQL function (`plugin_versions_visible(tenant_id)`) that every read path — including `getVersion()`, not just `listVisiblePlugins()` — selects from, add `email` resolution via a DB lookup (not a JWT field) for the reviewer allow-list check, and design the export bundle to upsert placeholder `companies`/NULL out `reviewed_by`/`created_by` FKs on import so a bundle actually loads into a structurally independent on-prem database.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Submission state transitions (draft→submitted→approved/rejected→published/revoked) | API / Backend (`plugins.service.ts`) | Database (CHECK constraint on `status`) | Business-rule transitions belong in the service layer; the DB CHECK constraint is a structural backstop, matching every other state-changing method in this file (`install`, `upgrade`, `uninstall`) |
| Cross-company catalog visibility (MKT-03) | Database (SQL function/view) | API / Backend (repository method call sites) | Pitfall 5 explicitly requires the filter be "checked in the query itself," not just service/controller code — a DB-level function is the strongest guarantee against a future 5th read path forgetting the filter |
| Reviewer identity check (email allow-list) | API / Backend (new middleware/helper) | Database (email lookup by `ctx.user.id`) | Cross-tenant, not company-scoped — must NOT be modeled through the existing per-company `CapabilityName`/`capabilityService` system, which assumes "capability = does this user have a role within the CURRENT company" |
| Review queue UI | Frontend (`apps/workspaces`, new page) | API / Backend (new GET route) | D-02 explicitly calls for a new small dedicated page — no existing admin/reviewer surface to extend |
| Revocation badge | Frontend (`InstalledPluginsCard.tsx`) | — | D-09 reuses the existing "update available" badge slot; purely a read of the already-fetched install/version data, no new fetch |
| On-prem export | API / Backend (reviewer-gated GET) | Database (read-only bundle assembly query) | D-13: same trust boundary as approve/reject |
| On-prem import | API / Backend (admin+on-prem-gated POST) | Database (upsert transaction, placeholder company rows) | D-14: admin-only, `deploymentCapabilities`-gated; the actual identity-preserving upsert needs the FK-portability handling described below |

## Standard Stack

No new external dependencies. This phase is pure extension of the existing `plugins` domain (`pg`, `zod`, `express`) already in use since Phase 37.

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| pg | 8.11.3 (existing) | Postgres client, transactions | Already the sole DB access layer across the codebase |
| zod | 4.3.6 (existing) | DTO validation for new submit/approve/reject/revoke/import request bodies | Matches every other domain's `dto/` convention |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| A Postgres SQL function for the centralized visibility predicate | A plain repository-level TS constant/helper string reused by string interpolation | The TS-helper approach is what the codebase already does informally (comment: "mirrors this exact ORDER BY" in `listVisiblePlugins`) but has already drifted across 4 methods without a single shared source — a DB-level function is a stronger, harder-to-bypass guarantee for a genuine security boundary (Pitfall 5's explicit ask) |
| Denormalizing `reviewed_by`/`publisher_company_id` as free-text on export/import | Keeping raw UUID FKs and requiring the on-prem operator to manually pre-provision matching `companies`/`users` rows before import | Manual pre-provisioning is operationally unrealistic for a genuinely air-gapped install; a placeholder-row upsert at import time is the only design that makes D-14's "just import the bundle" premise actually work |

**Installation:** None required — no `npm install` needed for this phase.

## Package Legitimacy Audit

Not applicable — this phase installs no external packages (pure extension of already-installed `pg`/`zod`/`express`). No `slopcheck`/registry verification needed.

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│ InstalledPluginsCard.tsx     │        │ New: Review Queue page (D-02) │
│ (existing, extended)         │        │ (new file, reviewer-only)     │
│                               │        │                                │
│ • "Submit for marketplace"   │        │ • Lists status='submitted'    │
│   button (D-05, company/ai   │        │   rows cross-company          │
│   installs only)             │        │ • Full manifest + declared_   │
│ • Revocation warning badge   │        │   action_kinds + publisher    │
│   (D-09, reused slot)        │        │   company (D-03)              │
└──────────────┬───────────────┘        │ • Approve / Reject (+reason)  │
               │ POST                    └───────────────┬────────────────┘
               │ /installs/:id/submit                    │ POST /marketplace/:versionId/{approve,reject}
               ▼                                          ▼
┌──────────────────────────────────────────────────────────────────────┐
│ plugins.controller.ts → plugins.service.ts → plugins.repository.ts    │
│                                                                          │
│  submitForReview()      approve()/reject()      revoke()               │
│    │ resolves install →   │ requireMarketplace-   │ same reviewer      │
│    │ pinned_version_id    │  Reviewer(ctx) first  │  gate, requires    │
│    │ checks ownership     │ patch-release auto-   │  D-04 reason       │
│    │ (publisher_company_  │  approval comparison  │                    │
│    │  id === tenantId)    │  inline (see below)   │                    │
│    ▼                      ▼                       ▼                    │
│  UPDATE plugin_versions SET status = ...   (single-txn, mirrors        │
│  existing install()/upgrade()/uninstall() BEGIN/COMMIT/ROLLBACK shape) │
└──────────────────────────────────────┬─────────────────────────────────┘
                                        │
                                        ▼
┌──────────────────────────────────────────────────────────────────────┐
│ plugin_versions_visible(tenant_id)  -- NEW: single Postgres function   │
│   WHERE publisher_company_id IS NULL                                   │
│      OR publisher_company_id = tenant_id                               │
│      OR status = 'published'                                           │
└───────────────┬───────────────────────────────┬────────────────────────┘
                │ selected FROM by               │ selected FROM by
                ▼                                 ▼
   listVisiblePlugins()/latestVersionFor()   getVersion()  ← MUST also route
   (existing catalog reads)                  through this function, or a
                                              cross-company install() 404s
                                              on an actually-published plugin
                                              (see "Second Read Path Gotcha")

┌──────────────────────────────────────────────────────────────────────┐
│ On-prem sync (D-12/D-13/D-14/D-15)                                     │
│                                                                          │
│  Cloud reviewer:  GET /marketplace/export  → JSON bundle                │
│                     (denormalizes reviewed_by_email, publisher_name;    │
│                      excludes raw reviewed_by/created_by UUIDs)         │
│                                          │                              │
│                                          ▼ (manual file transfer,       │
│                                             air-gapped — no network)    │
│  On-prem admin:   POST /marketplace/import  (deploymentCapabilities    │
│                     .mode === 'on-prem' gated)                          │
│                     1. upsert placeholder companies row per unique      │
│                        publisher_company_id in bundle (id + name only)  │
│                     2. INSERT plugin_versions ... ON CONFLICT DO NOTHING│
│                        (created_by/reviewed_by set NULL; reviewed_by_   │
│                        email column carries the denormalized identity)  │
│                     3. INSERT marketplace_sync_log row (imported_at)    │
│                                          │                              │
│                                          ▼                              │
│  UI: "Last synced: {imported_at}" shown wherever marketplace-origin     │
│       plugins appear (D-15)                                            │
└──────────────────────────────────────────────────────────────────────┘
```

### Recommended Project Structure
No new domain folder — everything extends `apps/api/src/domains/plugins/`:
```
apps/api/src/domains/plugins/
├── plugins.types.ts        # + status/reviewed_by/reviewed_at/review_reason/published_at
├── plugins.repository.ts   # + submitForReview/approve/reject/revoke/exportCatalog/importCatalog
├── plugins.service.ts      # + patch-release auto-approval comparison, requireMarketplaceReviewer call sites
├── plugins.controller.ts   # + 6 new handlers
├── plugins.routes.ts       # + /installs/:id/submit, /marketplace/queue, /marketplace/:id/{approve,reject,revoke}, /marketplace/export, /marketplace/import
└── dto/plugins.dto.ts      # + SubmitForReviewSchema (empty body), ReviewDecisionSchema (reason), ImportBundleSchema

apps/api/src/core/auth/
└── marketplaceReviewer.ts  # NEW — requireMarketplaceReviewer(ctx): email-allowlist check (NOT a CapabilityName)

apps/api/src/core/auth/request-context.ts
└── DeploymentCapabilities  # + allowsCatalogImport: mode === 'on-prem' (D-14)

apps/workspaces/src/
├── components/settings/InstalledPluginsCard.tsx     # + submit action, revocation badge
├── components/settings/MarketplaceReviewQueue.tsx   # NEW page component (D-02)
├── lib/api/plugins.api.ts                           # + submit/approve/reject/revoke/export/import client calls
└── lib/hooks/usePluginInstalls.ts (or new usePluginReview.ts)  # + review-queue hooks

database/migrations/
└── 032_plugin_marketplace_review.sql   # next available number after 031_plugins.sql
```

### Pattern 1: Review-State Storage — Columns on `plugin_versions`, Not a Joined Table

**What:** Add `status`, `reviewed_by`, `reviewed_at`, `review_reason`, `published_at` directly as columns on the existing `plugin_versions` table, rather than a separate `plugin_reviews`/`plugin_publish_requests` table.

**When to use:** This phase, specifically — the discretion item CONTEXT.md leaves open.

**Why (the concrete tradeoff this codebase's own conventions decide):**
- `listVisiblePlugins()`, `latestVersionFor()`, `getVersion()`, and `listVersions()` are all single-table `SELECT ... FROM plugin_versions` queries today. A joined table would require a `LEFT JOIN`/subquery in every one of those four methods — exactly the kind of "did every read path remember the join" risk Pitfall 5 warns about, multiplied by four call sites instead of one.
- A single immutable version row already carries one lifecycle (Phase 37's `PLG-02`: immutable-per-version, no in-place edits). Review state is *metadata about that same row's lifecycle*, not a separate entity with its own identity/history — D-11 ("revoked is a permanent dead-end row," never reopened) confirms there is no need for a review *history* (multiple review attempts per version), only a review *state* (current status + who/when/why for the most recent transition). A 1:1 joined table would only be justified if a version could be reviewed, rejected, resubmitted, and reviewed again — D-11 explicitly forecloses that.
- Every existing state-changing method in `plugins.service.ts` (`install`, `upgrade`, `uninstall`, `grantCapabilities`) is a single-row `UPDATE ... WHERE id = $1` inside one `BEGIN/COMMIT` transaction. Columns-on-row keeps `approve()`/`reject()`/`revoke()` symmetric with this existing shape; a joined table would introduce this phase's only two-table write for a single conceptual action.

**Recommended migration (`032_plugin_marketplace_review.sql`):**
```sql
-- Migration: Marketplace publish & review gate. Apply after 031. Idempotent.

ALTER TABLE plugin_versions
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'submitted', 'rejected', 'published', 'revoked'));
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS reviewed_by_email TEXT;  -- denormalized, survives cross-deployment import
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS review_reason TEXT;
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

-- Existing builtin rows (origin='builtin', publisher_company_id IS NULL) are
-- already globally visible via the untouched `publisher_company_id IS NULL`
-- branch below — backfill them to 'published' anyway so `status` is never
-- misleading if read directly, even though it plays no role in their
-- visibility.
UPDATE plugin_versions SET status = 'published', published_at = created_at
  WHERE publisher_company_id IS NULL AND status = 'draft';

-- Centralized cross-tenant visibility predicate (MKT-03 / Pitfall 5) — the
-- ONLY place "is this plugin_versions row visible to tenant X" is decided.
-- Every repository method that reads plugin_versions cross-company MUST
-- SELECT FROM this function, not FROM plugin_versions directly — including
-- getVersion() (used by install()), not just listVisiblePlugins().
CREATE OR REPLACE FUNCTION plugin_versions_visible(p_tenant_id UUID)
RETURNS SETOF plugin_versions AS $$
  SELECT * FROM plugin_versions
  WHERE publisher_company_id IS NULL          -- builtin: always visible
     OR publisher_company_id = p_tenant_id     -- own company: visible regardless of status (own drafts included)
     OR status = 'published';                  -- other companies: only the approved+published catalog
$$ LANGUAGE sql STABLE;

CREATE TABLE IF NOT EXISTS marketplace_sync_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  imported_by UUID REFERENCES users(id) ON DELETE SET NULL,
  bundle_exported_at TIMESTAMPTZ NOT NULL,
  versions_imported INTEGER NOT NULL,
  versions_skipped INTEGER NOT NULL
);
```

### Pattern 2: The Second Read Path Gotcha — `getVersion()` Must Also Use the Centralized Predicate

**What goes wrong if missed:** `install()` in `plugins.service.ts` calls `pluginsRepository.getVersion(tenantId, pluginId, version)` to resolve the exact version being installed. Today `getVersion()` has its own copy of the visibility predicate (`publisher_company_id IS NULL OR publisher_company_id = $1`) — identical to `listVisiblePlugins()`'s, but a **separate, hand-duplicated copy**. If this phase updates `listVisiblePlugins()` (so the catalog *shows* another company's published plugin per D-06) but forgets `getVersion()`, a user who sees the marketplace plugin in the palette will get a 404 the moment they try to actually install it — MKT-03's centralized-query requirement is violated in the install path, not just the browse path, and this is exactly the "any future read path" gap Pitfall 5 warns about.

**How to avoid:** Both `listVisiblePlugins()` and `getVersion()` (and `latestVersionFor()`, `listVersions()`) must `SELECT ... FROM plugin_versions_visible($1)` instead of `FROM plugin_versions`, so there is structurally one predicate, not four independently-maintained copies.

```typescript
// plugins.repository.ts — all four "visible" queries route through the
// same DB function; no method re-implements the WHERE clause locally.
async listVisiblePlugins(tenantId: string): Promise<PluginVersionRow[]> {
  const { rows } = await db.query<PluginVersionRow>(
    `SELECT DISTINCT ON (publisher_company_id, plugin_id) *
     FROM plugin_versions_visible($1)
     ORDER BY publisher_company_id, plugin_id, version_major DESC, version_minor DESC, version_patch DESC`,
    [tenantId],
  );
  return rows;
}

async getVersion(tenantId: string, pluginId: string, version: string): Promise<PluginVersionRow | null> {
  const { rows } = await db.query<PluginVersionRow>(
    `SELECT * FROM plugin_versions_visible($1) WHERE plugin_id = $2 AND version = $3`,
    [tenantId, pluginId, version],
  );
  return rows[0] ?? null;
}
```

**Note on `DISTINCT ON` key change:** the existing `DISTINCT ON (plugin_id)` assumes `plugin_id` is unique across the entire visible set. Once cross-company rows are included, two different companies could legitimately publish under the same human-chosen `plugin_id` string (e.g. both pick `"csv-cleaner"`) — `plugin_id` alone is no longer a safe distinct key once cross-company visibility is added. Change to `DISTINCT ON (publisher_company_id, plugin_id)` (shown above) so same-named plugins from different publishers don't silently collapse into one row, and confirm the frontend's `pluginRegistry`/`hydrateInstalledPlugins()` keys installed plugins by `(origin, plugin_id)` or install id — not bare `plugin_id` — wherever it must disambiguate two different companies' same-named plugin. **This is flagged as an open question for planning**, since `registry.ts`'s `Map<string, PluginBlockManifest>` is currently keyed by bare `m.id` (see Code Context below) and only ever hydrates from `listInstalls()` (already tenant-scoped, so today collisions can't occur) — cross-company `plugin_id` collisions become newly possible only via `listAvailable()`/`GET /plugins`, which as of Phase 38 has **no frontend consumer yet**.

### Pattern 3: Reviewer Identity — The Missing `email` Field (a real codebase gap, not just a design choice)

**What goes wrong:** D-01 says the reviewer allow-list "requires a lookup from the authenticated user's email." But `RequestUser` (`apps/api/src/core/auth/request-context.ts`) is exactly:
```typescript
export interface RequestUser {
  id: string;
  role: string;
  company_id: string | null;
  is_verified: boolean;
}
```
This is precisely what `authController.ts`'s `jwt.sign({ id, role, company_id, is_verified }, ...)` puts in the JWT payload — **no `email` field exists anywhere in the request context today.** A naive implementation that assumes `ctx.user.email` is available will fail to compile/will be `undefined` at runtime.

**Two ways to close the gap — recommend the DB lookup:**
1. **DB lookup at check-time (recommended):** `requireMarketplaceReviewer(ctx)` queries `SELECT email FROM users WHERE id = $1` using `ctx.user.id`, then compares against the parsed `MARKETPLACE_REVIEWERS` allow-list. Costs one extra query per reviewer-gated request (5 routes total, all admin-workflow, not hot-path) but requires zero changes to the JWT contract — reviewers who are already logged in are immediately covered, no forced re-login.
2. **Add `email` to the JWT payload:** Changes `authController.ts`'s `jwt.sign()` call and `RequestUser` interface. Works, but every already-issued token lacks the field until the user logs in again — a reviewer who's mid-session would need to log out/in before `requireMarketplaceReviewer` works, a confusing rollout gotcha for what's meant to be a low-ceremony feature.

**Recommendation:** Option 1 (DB lookup). Mirrors the existing precedent of `getAllowedOrigins()` (`core/config/cors.ts`) for the comma-separated env-var parsing shape:

```typescript
// apps/api/src/core/auth/marketplaceReviewer.ts — NEW file.
// Deliberately NOT a CapabilityName / not routed through capabilityService —
// that system's `can()` reasons entirely in terms of "this user's role
// within ctx.companyId" (the CURRENT company). A marketplace reviewer's
// authority is cross-tenant and orthogonal to company membership — D-01
// explicitly rejects modeling this as a new `is_platform_admin` role.
import { db } from '../db';
import { AppError } from '../errors/AppError';
import type { RequestContext } from './request-context';

function getReviewerAllowlist(): string[] {
  const raw = process.env.MARKETPLACE_REVIEWERS;
  if (!raw) return [];
  return raw.split(',').map((e) => e.trim().toLowerCase()).filter((e) => e.length > 0);
}

export async function requireMarketplaceReviewer(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new AppError(401, 'Unauthorized');
  const allowlist = getReviewerAllowlist();
  if (allowlist.length === 0) {
    throw new AppError(403, 'Marketplace review is not configured (MARKETPLACE_REVIEWERS unset)');
  }
  const { rows } = await db.query<{ email: string }>(`SELECT email FROM users WHERE id = $1`, [ctx.user.id]);
  const email = rows[0]?.email?.trim().toLowerCase();
  if (!email || !allowlist.includes(email)) {
    throw new AppError(403, 'Forbidden: not an authorized marketplace reviewer');
  }
}
```
Add to `.env.example`:
```
# Marketplace reviewer allow-list (optional). Comma-separated emails authorized
# to approve/reject/revoke cross-company plugin submissions and export the
# on-prem catalog bundle. Leave unset to disable marketplace review entirely
# (submissions stay stuck at 'submitted', which is the safe default).
# MARKETPLACE_REVIEWERS=alice@company.com,bob@company.com
```

### Pattern 4: Patch-Release Auto-Approval Detection

**What:** MKT-02 allows "automated structural re-review alone" for a patch release that doesn't change `declared_action_kinds`. Trigger point: **inline, synchronously, inside the submit action** — not a separate async/background re-review step. There is no operational reason to defer this check; it's a pure comparison against already-loaded data (the prior published version of the same `(publisher_company_id, plugin_id)`).

**Comparison logic** (mirrors the existing `normalizeActionSet`/`actionSetsEqual` helpers already in `plugins.service.ts` — reuse them, don't reimplement):
```typescript
// plugins.service.ts — new method, reuses existing normalizeActionSet/actionSetsEqual
async submitForReview(ctx: RequestContext, installId: string): Promise<PluginVersionRow> {
  assertCapability(ctx, 'workspace.admin');
  const tenantId = requireCompanyId(ctx);

  const install = await pluginsRepository.findInstallById(tenantId, installId);
  if (!install) throw new AppError(404, 'Plugin install not found');

  const version = await pluginsRepository.getVersion(tenantId, install.plugin_id, install.pinned_version);
  if (!version) throw new AppError(404, 'Plugin version not found');
  if (version.publisher_company_id !== tenantId) {
    // Builtin (NULL owner) or already-marketplace (another company's) rows
    // can never be "submitted" by a company that doesn't own them.
    throw new AppError(403, 'Only the publishing company can submit its own plugin version');
  }
  if (version.status !== 'draft') {
    throw new AppError(409, `Version is already ${version.status} — cannot resubmit`);
  }

  // Find the most recent PUBLISHED version of this exact plugin_id from this
  // exact publisher — NOT cross-company (a different company's same-named
  // plugin_id is a different lineage entirely; see Pattern 2's DISTINCT ON note).
  const priorPublished = await pluginsRepository.latestPublishedVersion(tenantId, install.plugin_id);

  const isPatchOnly =
    !!priorPublished &&
    version.version_major === priorPublished.version_major &&
    version.version_minor === priorPublished.version_minor &&
    version.version_patch > priorPublished.version_patch;

  const declaredNow = this.normalizeActionSet(version.declared_action_kinds);
  const declaredPrior = priorPublished ? this.normalizeActionSet(priorPublished.declared_action_kinds) : [];
  const actionSetUnchanged = isPatchOnly && this.actionSetsEqual(declaredNow, declaredPrior);

  // First-ever publish of this plugin_id (no priorPublished) is ALWAYS
  // human-gated — auto-approval only applies to a patch bump of an already-
  // reviewed lineage (MKT-02's literal wording: "the FIRST cross-company
  // publish ... is blocked until ... approved").
  if (actionSetUnchanged) {
    return pluginsRepository.markAutoApproved(tenantId, version.id); // status -> 'published', reviewed_by NULL, review_reason 'auto: patch release, no action-set change'
  }
  return pluginsRepository.markSubmitted(tenantId, version.id); // status -> 'submitted', submitted_at = NOW()
}
```

### Pattern 5: Export/Import Bundle Design (and the FK Portability Gotcha)

**What goes wrong if missed:** `plugin_versions.publisher_company_id` is `REFERENCES companies(id)` and `reviewed_by`/`created_by` are `REFERENCES users(id)`. An export bundle built from a cloud deployment's `companies`/`users` UUIDs, imported into a **structurally independent** on-prem Postgres instance, will hit a foreign-key violation on `INSERT` unless matching rows already exist locally — which they structurally cannot, for a genuinely separate deployment. D-14's "upsert by `(publisher_company_id, id, version)` identity" only works end-to-end if this is handled explicitly; it is not addressed by D-12 through D-15 as written and needs a concrete answer before this can be planned as tasks.

**Recommended bundle shape** (denormalizes exactly the fields needed to survive the FK gap):
```json
{
  "schema_version": 1,
  "exported_at": "2026-07-26T12:00:00.000Z",
  "exported_by_email": "alice@company.com",
  "versions": [
    {
      "publisher_company_id": "3f2a1e10-...",
      "publisher_company_name": "Acme Logistics",
      "plugin_id": "acme.helper",
      "version": "1.2.0",
      "version_major": 1, "version_minor": 2, "version_patch": 0,
      "origin": "marketplace",
      "title": "Acme Helper",
      "manifest": { "...": "full manifest JSON" },
      "declared_action_kinds": ["action.workflow.run"],
      "status": "published",
      "published_at": "2026-07-20T09:00:00.000Z",
      "reviewed_by_email": "alice@company.com",
      "review_reason": null
    }
  ]
}
```

**Import transaction (recommended):**
```typescript
// plugins.repository.ts — importCatalog(). ON CONFLICT target matches the
// existing plugin_versions_publisher_id_version_uniq constraint from 031;
// "skip on conflict" is always correct per D-14 (immutable versions).
async importCatalog(client: PoolClient, bundle: ImportBundle): Promise<{ imported: number; skipped: number }> {
  let imported = 0;
  for (const v of bundle.versions) {
    // Placeholder company row — id + name only (companies' only NOT NULL,
    // no-default column besides id). Never a real operational tenant; just
    // satisfies the FK so the imported row's publisher identity is preserved
    // for display. ON CONFLICT (id) DO NOTHING — never overwrites a REAL
    // local company that happens to reuse the id (astronomically unlikely
    // given UUIDs, but still the correct conflict behavior).
    await client.query(
      `INSERT INTO companies (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
      [v.publisher_company_id, v.publisher_company_name],
    );
    const { rowCount } = await client.query(
      `INSERT INTO plugin_versions
         (publisher_company_id, plugin_id, version, version_major, version_minor, version_patch,
          origin, title, manifest, declared_action_kinds, created_by, status, published_at,
          reviewed_by, reviewed_by_email, review_reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, NULL, $11,$12, NULL, $13,$14)
       ON CONFLICT ON CONSTRAINT plugin_versions_publisher_id_version_uniq DO NOTHING`,
      [v.publisher_company_id, v.plugin_id, v.version, v.version_major, v.version_minor, v.version_patch,
       v.origin, v.title, JSON.stringify(v.manifest), v.declared_action_kinds,
       v.status, v.published_at, v.reviewed_by_email, v.review_reason],
    );
    if (rowCount) imported += 1;
  }
  return { imported, skipped: bundle.versions.length - imported };
}
```
Note `created_by` and `reviewed_by` (the real FK columns) are always inserted as `NULL` on import — the local `users` table cannot possibly contain the exporting deployment's user UUIDs. `reviewed_by_email`/`publisher_company_name` are the durable, portable audit trail across deployments.

### `deploymentCapabilities` Extension (D-14)

```typescript
// apps/api/src/core/auth/request-context.ts
export interface DeploymentCapabilities {
  mode: DeploymentMode;
  allowsLocalAiProxy: boolean;
  allowsSelfSignup: boolean;
  allowsExplicitFallbacks: boolean;
  requiresTrustedPublicEdges: boolean;
  allowsCatalogImport: boolean;  // NEW
}

export function buildDeploymentCapabilities(mode: DeploymentMode): DeploymentCapabilities {
  return {
    mode,
    allowsLocalAiProxy: mode === 'on-prem',
    allowsSelfSignup: mode === 'cloud',
    allowsExplicitFallbacks: true,
    requiresTrustedPublicEdges: true,
    allowsCatalogImport: mode === 'on-prem',  // NEW — matches D-14 exactly
  };
}
```
Every caller/test constructing a `DeploymentCapabilities` object by hand (`folders.integration.test.ts`, `plugins.service.test.ts`, `middleware.test.ts` — all read above) will need the new field added to their fixture objects, or TypeScript strict mode will fail the build. Grep `requiresTrustedPublicEdges` across `*.test.ts` before writing this migration's tasks to find every fixture that needs the new field.

### Route Design and the T-37-14 Ordering Convention

`plugins.routes.ts` already has an established, commented convention (T-37-14): literal-segment routes must be registered before generic `/:id/...` wildcards, or Express greedily matches the literal as an `:id` value. The new `/marketplace/*` routes are a second literal-segment prefix (alongside the existing `/installs` and `/author`) and must follow the same rule:

```typescript
// Literal routes first (existing T-37-14 convention) — /marketplace/* added
// alongside /installs/* and /author, all before the generic /:id/* wildcards.
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
router.post('/installs/:id/grant-capabilities', requireCapability('workspace.admin'), grantInstallCapabilities);
router.post('/installs/:id/submit', requireCapability('workspace.admin'), submitPluginForReview);  // NEW
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

router.post('/author', requireCapability('program.build'), authorPlugin);

// NEW reviewer-only literal routes — requireMarketplaceReviewer is an async
// helper (DB lookup), not a sync middleware like requireCapability; wrap it
// the same way requireRequestContext-based middleware already does (see
// requireCapability's own next()/catch pattern in core/capabilities/index.ts).
router.get('/marketplace/queue', requireMarketplaceReviewerMw, listReviewQueue);
router.post('/marketplace/:versionId/approve', requireMarketplaceReviewerMw, approveVersion);
router.post('/marketplace/:versionId/reject', requireMarketplaceReviewerMw, rejectVersion);
router.post('/marketplace/:versionId/revoke', requireMarketplaceReviewerMw, revokeVersion);
router.get('/marketplace/export', requireMarketplaceReviewerMw, exportCatalog);
router.post('/marketplace/import', requireCapability('workspace.admin'), requireOnPremImport, importCatalog);

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);
```
`requireOnPremImport` is a second small middleware checking `ctx.deploymentCapabilities.allowsCatalogImport`, throwing `AppError(403, ...)` otherwise — kept separate from `requireCapability('workspace.admin')` since one is a role check and the other is a deployment-mode check, matching the codebase's existing pattern of composing small single-purpose middlewares rather than one large conditional.

### Anti-Patterns to Avoid
- **Modeling the reviewer check as a `CapabilityName`:** The existing `capabilityService.can()` always reasons about "does this user have a role within `ctx.companyId`" — a marketplace reviewer's authority is explicitly cross-tenant (D-01 rejects a new role). Keep it a fully separate helper.
- **Letting `getVersion()` keep its own hand-duplicated visibility predicate** while only updating `listVisiblePlugins()` — the exact "any future read path" gap Pitfall 5 names directly, and concretely breaks D-06's install flow (see Pattern 2).
- **Treating "approved" as a fourth stored status distinct from "published."** Nothing in D-01 through D-15 asks for a separate manual "publish" step after approval — the reviewer's one approve action should transition `submitted → published` directly (recording `reviewed_by`/`reviewed_at` as the approval evidence). Introducing an extra `approved`-but-not-yet-`published` limbo state adds a state nothing in this phase's locked decisions needs. **This is the one deliberate simplification against MKT-01's literal `draft → submitted → approved/rejected → published` wording — flagged explicitly in Assumptions Log below since it's not 100% textually locked.**
- **Raw UUID FKs in the export bundle with no placeholder-row strategy** — will hard-fail on import into a genuinely separate on-prem deployment (see Pattern 5).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Comma-separated env-var allow-list parsing | A bespoke parser inline in the reviewer middleware | The exact lazy-read, trim-split-filter shape already in `core/config/cors.ts`'s `getAllowedOrigins()` | Established, tested precedent in this exact codebase for this exact shape of config (comma-separated list, request-time not boot-time read) |
| Action-kind-set comparison for patch-release auto-approval | A new comparison helper | `plugins.service.ts`'s existing `normalizeActionSet()`/`actionSetsEqual()` private methods | Already handles the ordering/duplicate-array pitfall (RESEARCH.md Pitfall 4 reference in the existing code comment) — a second, subtly different implementation risks a false match/mismatch |
| Single-connection transaction for a state-changing write | A new transaction-wrapping utility | The `db.connect()` → `BEGIN`/`COMMIT`/`ROLLBACK`/`finally client.release()` shape used identically by `install()`, `upgrade()`, `uninstall()`, `grantCapabilities()` | Exact established convention; deviating (e.g. using the pooled `db.query()` directly for a multi-statement write) reintroduces the same partial-write risk those methods' comments explicitly guard against |
| Tenant-isolation proof | A unit test with mocked `db.query()` | A real-Postgres integration test modeled on `folders.integration.test.ts` (dedicated throwaway `company_id`s, `before`/`after` fixture lifecycle, `node:test` + `node:assert/strict`) | Mocked-repository tests cannot prove an actual FK/constraint/cross-tenant-query behavior — this codebase already has the correct pattern for this exact kind of proof |

**Key insight:** Every mechanism this phase needs (env-list parsing, action-set comparison, single-txn writes, tenant-isolation proof) already has a working, direct precedent somewhere in this exact codebase. The work here is composition and one genuinely new piece (the `plugin_versions_visible()` DB function), not new infrastructure.

## Common Pitfalls

### Pitfall 1 (Project Pitfall 4): Wrong-table copy of the "no `company_id` filter" precedent
**What goes wrong:** A developer instinctively adds `WHERE tenant_id = $1` to the *published catalog* query (breaking cross-company discovery), or copies the "no filter" habit onto `plugin_installs`/the new review columns (leaking one company's install/review data to another).
**Why it happens:** This is the first feature with two legitimately different scoping rules living in adjacent tables in one domain.
**How to avoid:** `plugin_versions_visible()` is the only place the "no filter" pattern lives; `plugin_installs` queries keep their existing `WHERE tenant_id = $1` unchanged everywhere.
**Warning signs:** A `plugin_installs` query without `tenant_id`; a catalog query that returns zero/own-company-only rows for another company.

### Pitfall 2 (Project Pitfall 5): Approval-gate state enforced only in service/controller code
**What goes wrong:** A future read path (search, admin dashboard, debug helper) queries `plugin_versions` directly and leaks unapproved/rejected/AI-drafted rows across companies.
**How to avoid:** Every cross-company read goes through `plugin_versions_visible($1)` — see Pattern 2's `getVersion()` gotcha specifically, since it's the easiest one to miss (it doesn't look like a "catalog" read, it looks like an "install-by-id" read).
**Test to write:** Tenant-isolation integration test (see Validation Architecture below) asserting both directions: cross-company catalog visible, cross-company install/review NOT visible.

### Pitfall 3 (Project Pitfall 13): Marketplace assumes network reachability, breaks on-prem
**What goes wrong:** Marketplace UI/API on an on-prem deployment silently 404s/times out with no explanation.
**How to avoid:** Gate export/import behind `deploymentCapabilities.allowsCatalogImport` explicitly (D-14); the review-queue/submit/approve/reject flow works identically on-prem (a self-contained cloud deployment can also run its own internal review — nothing about draft→submitted→published requires cloud reachability, only the *cross-deployment* sync does). Confirm the review queue UI on an on-prem single-company deployment shows an empty/explanatory state rather than an error when there are no cross-company submissions to review (structurally true already since queue = `WHERE status = 'submitted'`, but worth an explicit empty-state UI check).

### Pitfall 4 (new to this phase): The missing `email` field
See Pattern 3 above — `RequestUser`/JWT payload has no `email`, contradicting a literal reading of D-01. Resolved via DB lookup, not a JWT change.

### Pitfall 5 (new to this phase): FK-referenced UUIDs in the export bundle don't exist on the importing deployment
See Pattern 5 above — `publisher_company_id`/`reviewed_by`/`created_by` reference rows that cannot exist locally on a genuinely independent on-prem instance. Resolved via placeholder company rows + NULLing the user FKs + denormalized email/name columns.

## Runtime State Inventory

Not applicable — this is an additive-schema/new-routes phase, not a rename/refactor/migration of existing data.

## Code Examples

### Revoke (D-04/D-09/D-10/D-11)
```typescript
// plugins.service.ts
async revoke(ctx: RequestContext, versionId: string, reason: string): Promise<PluginVersionRow> {
  await requireMarketplaceReviewer(ctx);
  if (!reason?.trim()) throw new AppError(400, 'A revocation reason is required');

  const version = await pluginsRepository.findVersionById(versionId);
  if (!version) throw new AppError(404, 'Plugin version not found');
  if (version.status !== 'published') {
    throw new AppError(409, `Only a published version can be revoked (current status: ${version.status})`);
  }

  const userId = requireUserId(ctx);
  // D-10: no touch to installed_action_grants anywhere in this method —
  // revocation is a read-time visual flag only. D-11: status becomes a
  // permanent terminal value; no code path ever transitions OUT of 'revoked'.
  return pluginsRepository.markRevoked(versionId, { reviewedBy: userId, reason });
}
```

### Tenant-Isolation Test Design (MKT-03's required proof)
Model directly on `folders.integration.test.ts`'s fixture shape (dedicated throwaway `company_id`s, real Postgres, `before`/`after` cleanup):
```typescript
// plugins.marketplace.integration.test.ts — NEW file, real DB, not mocked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { db } from '../../core/db';

const companyA = randomUUID();
const companyB = randomUUID();
let publishedVersionId: string;
let draftVersionId: string;

before(async () => {
  await db.query(`INSERT INTO companies (id, name) VALUES ($1,'Co A'),($2,'Co B')`, [companyA, companyB]);
  const { rows: pub } = await db.query(
    `INSERT INTO plugin_versions (publisher_company_id, plugin_id, version, version_major, version_minor,
       version_patch, origin, title, manifest, status)
     VALUES ($1,'a.plug','1.0.0',1,0,0,'company','A Plug','{}'::jsonb,'published') RETURNING id`,
    [companyA],
  );
  publishedVersionId = pub[0].id;
  const { rows: draft } = await db.query(
    `INSERT INTO plugin_versions (publisher_company_id, plugin_id, version, version_major, version_minor,
       version_patch, origin, title, manifest, status)
     VALUES ($1,'a.secret','1.0.0',1,0,0,'company','A Secret','{}'::jsonb,'draft') RETURNING id`,
    [companyA],
  );
  draftVersionId = draft[0].id;
});

after(async () => {
  await db.query(`DELETE FROM plugin_versions WHERE publisher_company_id = ANY($1::uuid[])`, [[companyA, companyB]]);
  await db.query(`DELETE FROM companies WHERE id = ANY($1::uuid[])`, [[companyA, companyB]]);
});

test('MKT-03: Company B sees Company A\'s published version via plugin_versions_visible', async () => {
  const { rows } = await db.query(`SELECT id FROM plugin_versions_visible($1) WHERE id = $2`, [companyB, publishedVersionId]);
  assert.equal(rows.length, 1);
});

test('MKT-03: Company B does NOT see Company A\'s draft version', async () => {
  const { rows } = await db.query(`SELECT id FROM plugin_versions_visible($1) WHERE id = $2`, [companyB, draftVersionId]);
  assert.equal(rows.length, 0);
});

test('MKT-03: Company B cannot read Company A\'s plugin_installs rows (tenant_id-scoped, unaffected by this phase)', async () => {
  // Assert existing WHERE tenant_id = $1 convention on plugin_installs still
  // excludes cross-company rows — this table's scoping is NOT touched by
  // this phase and must stay that way.
});
```

## State of the Art

| Old Approach (Phase 37) | New Approach (Phase 39) | When Changed | Impact |
|--------------------------|--------------------------|---------------|--------|
| `listVisiblePlugins()`/`getVersion()`/etc. each independently duplicate `publisher_company_id IS NULL OR = $1` | All four route through one `plugin_versions_visible(tenant_id)` SQL function | This phase | Structurally closes the "forgot to update one read path" gap Pitfall 5 exists to prevent |
| `DISTINCT ON (plugin_id)` | `DISTINCT ON (publisher_company_id, plugin_id)` | This phase | Required once cross-company rows with possibly-colliding `plugin_id` strings enter the visible set |
| `origin` column values used as-authored (`builtin`/`company`/`ai`) | `'marketplace'` origin value (already reserved in the `PluginOrigin` union and DB CHECK constraint since 031, unused until now) becomes reachable | This phase | D-07: origin flips to `'marketplace'` only once approved+published, not at submit time |

**Deprecated/outdated:** None — no prior marketplace-review implementation exists to deprecate.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The reviewer's "approve" action transitions `submitted` directly to `published` in one step, with no separate stored `approved`-but-unpublished intermediate state | Pattern 1 (State Machine), Anti-Patterns | If planning/product actually wants a distinct "approved, pending publish" state (e.g. for scheduled/batched publishing later), the status enum and `approve()`/`markAutoApproved()` methods need a 6th value and an extra transition — low cost to add later since it's purely additive, but changes the exact SQL/TS shown above |
| A2 | DB lookup (not a JWT payload change) is the right fix for the missing `email` field on `RequestUser` | Pattern 3 | If the team prefers adding `email` to the JWT instead (accepting the forced-relogin rollout gotcha), the `requireMarketplaceReviewer` implementation and `.env.example` guidance stay the same, but `authController.ts`'s `jwt.sign()` call and `RequestUser` interface also need updating — a small scope increase, not a design conflict |
| A3 | The export bundle should upsert a placeholder `companies` row (id + denormalized name only) rather than dropping/nulling `publisher_company_id` on import | Pattern 5 | If instead the team prefers to import marketplace plugins as `publisher_company_id = NULL` (folding them into the "builtin-like, globally visible" bucket on the on-prem side, losing publisher attribution), the import logic is simpler but D-15's "shown wherever marketplace-origin plugins appear" provenance display loses the actual publisher name unless carried in a different denormalized field instead |
| A4 | Migration file is named `032_plugin_marketplace_review.sql` and is the single migration for this whole phase (matching `031_plugins.sql` being Phase 37's single migration) | Recommended Project Structure | Cosmetic only — any valid next-number/descriptive-name pair works; verified `031_plugins.sql` is indeed the latest existing migration via direct directory listing |

**If this table is empty:** N/A — 4 assumptions logged above, primarily around the one true design gap (state-machine granularity) and two genuinely unaddressed cross-deployment portability questions (email field, FK placeholder strategy) that CONTEXT.md's locked decisions don't resolve.

## Open Questions

1. **Does "approved" need to be a separately-visible status, distinct from "published"?**
   - What we know: MKT-01's literal requirement text is `draft → submitted → approved/rejected → published`; D-02/D-03 only describe "approve/reject actions" on the review queue, with no mention of a separate publish step.
   - What's unclear: Whether product intent is "approve = publish, same action" (this research's recommendation, Assumption A1) or "approve is a distinct gate before a separate publish trigger" (e.g. for a future scheduled-release feature).
   - Recommendation: Plan the simpler 5-value enum (`draft, submitted, rejected, published, revoked`) per this research's recommendation; it's a strict subset of the 6-value alternative and additive to extend later if wrong.

2. **Should `GET /api/v1/plugins` (`listAvailable`/`listVisiblePlugins`) actually get a frontend consumer in this phase, or does D-06's "inline in the palette" refer only to the already-installed-plugins palette (`InstalledPluginsCard.tsx`/`registry.ts`)?**
   - What we know: `registry.ts`'s palette (`pluginRegistry`) hydrates exclusively from `listInstalls()` (already-installed, tenant-scoped) — a plugin must be *installed* to appear in the builder palette. `listAvailable()`/`GET /plugins` currently has zero frontend callers (confirmed by the api client's own code comment: "used by a future authoring UI, not required by this phase's own tasks").
   - What's unclear: If nothing calls `listAvailable()` from the frontend, "other companies discover approved+published plugins inline in the existing palette" (D-06) can only be satisfied by *also* building an install-from-catalog UI surface this phase — but no D-decision explicitly describes that UI (D-05 only covers submission, not a "browse and install other companies' plugins" flow).
   - Recommendation: Flag this explicitly for the planner — MKT-03's backend requirement (extend the centralized query) is unambiguous and covered by this research, but the *frontend* half of D-06 ("discover... in the existing palette") needs either an explicit small addition to `InstalledPluginsCard.tsx` (e.g., a second list/section "Available from other companies" with an inline install button) or an explicit scope note that browsing/installing marketplace plugins is deferred past this phase's UI (leaving only the backend catalog-visibility piece done). This materially affects task count and should be resolved in planning, not assumed either way here.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Node.js built-in `node:test` + `node:assert/strict`, run via `ts-node/register` |
| Config file | none — `apps/api/package.json`'s `"test"` script glob |
| Quick run command | `node --require ts-node/register --test src/domains/plugins/plugins.service.test.ts` |
| Full suite command | `npm test` (from `apps/api`) → `node --require ts-node/register --test src/**/*.test.ts` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| MKT-01 | draft→submitted transition rejected if not owner / not draft | unit (mocked repo) | `node --require ts-node/register --test src/domains/plugins/plugins.service.test.ts` | ✅ existing file, extend |
| MKT-02 | Reviewer allow-list check rejects non-allow-listed email; patch-release auto-approval comparison | unit | new `src/core/auth/marketplaceReviewer.test.ts`; extend `plugins.service.test.ts` | ❌ Wave 0 |
| MKT-03 | Cross-company catalog visible; installs/reviews NOT cross-tenant-readable | integration (real DB) | new `src/domains/plugins/plugins.marketplace.integration.test.ts` | ❌ Wave 0 |
| MKT-04 | Revoke requires reason; revoked version permanent; grants untouched on revoke | unit | extend `plugins.service.test.ts` | ✅ existing file, extend |
| MKT-05 | Import endpoint blocked when `deploymentCapabilities.mode !== 'on-prem'`; placeholder company upsert; skip-on-conflict | unit + integration | extend `plugins.service.test.ts` (mode gate) + new integration test (real upsert) | ❌ Wave 0 (integration part) |

### Sampling Rate
- **Per task commit:** `node --require ts-node/register --test src/domains/plugins/*.test.ts` (scoped to the domain being changed)
- **Per wave merge:** `npm test` (from `apps/api`) — full suite
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` — covers MKT-03 (real-DB tenant isolation proof, modeled on `folders.integration.test.ts`)
- [ ] `apps/api/src/core/auth/marketplaceReviewer.test.ts` — covers MKT-02's allow-list check in isolation
- [ ] No new framework/fixture setup needed — `node:test` + real `db` pool + `mock` module are already fully wired for both unit and integration styles in this domain

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | No (unchanged) | Existing JWT `authenticateToken` middleware, untouched by this phase |
| V3 Session Management | No (unchanged) | — |
| V4 Access Control | Yes | New `requireMarketplaceReviewer` cross-tenant authorization check (email allow-list against DB-resolved identity, not a client-supplied claim); `requireOnPremImport` deployment-mode gate; ownership check in `submitForReview` (`version.publisher_company_id !== tenantId` rejection) |
| V5 Input Validation | Yes | Zod DTOs for submit (no body)/reject+revoke (reason string, min length)/import (bundle shape) in `dto/plugins.dto.ts`, matching the existing `AuthorPluginSchema`/`InstallPluginSchema` convention |
| V6 Cryptography | No (unchanged) | No new secrets/crypto surface — the export bundle is a curated catalog dump, not a secrets export (no `secretBox`-envelope data exists in `plugin_versions`) |

### Known Threat Patterns for this phase's stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Cross-tenant data leak via a forgotten/new read path (Pitfall 5) | Information Disclosure | Single `plugin_versions_visible()` DB function as the only legitimate cross-company read path — see Pattern 2 |
| Privilege escalation via a non-allow-listed user hitting `/marketplace/*` routes directly | Elevation of Privilege | `requireMarketplaceReviewer` DB-resolved email check on every one of the 5 reviewer routes, not a client-supplied header/claim |
| A company submitting/approving a version it doesn't own (via a crafted `versionId`) | Tampering | Explicit `version.publisher_company_id !== tenantId` ownership check in `submitForReview`; approve/reject/revoke don't need an ownership check (reviewers are cross-tenant by design) but DO need the allow-list check |
| On-prem import endpoint reachable on a `cloud`-mode deployment, letting any admin inject arbitrary `plugin_versions` rows bypassing review | Tampering / Elevation of Privilege | `requireOnPremImport` gate on `deploymentCapabilities.allowsCatalogImport`, checked server-side from the JWT-derived `RequestContext`, never from a client-supplied deployment-mode header |

## Sources

### Primary (HIGH confidence — direct codebase inspection)
- `apps/api/src/domains/plugins/{plugins.repository,plugins.service,plugins.controller,plugins.routes,plugins.types}.ts`, `dto/plugins.dto.ts` — exact current shapes this phase extends.
- `apps/api/src/domains/plugins/{plugins.repository.test,plugins.service.test}.ts` — existing test conventions (`node:test`, mocked `db.query`, fixture-builder functions).
- `apps/api/src/domains/folders/folders.integration.test.ts` — real-DB tenant-isolation test pattern this phase's MKT-03 proof is modeled on.
- `database/migrations/031_plugins.sql`, `028_folder_hierarchy_invariants.sql` — migration conventions (idempotent `ALTER TABLE ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION` precedent), confirmed `031_plugins.sql` is the latest migration (next number = `032`).
- `apps/api/src/core/auth/{request-context,middleware}.ts`, `apps/api/src/controllers/authController.ts` — confirmed `RequestUser`/JWT payload has no `email` field (Pattern 3's core finding).
- `apps/api/src/core/config/{cors,secrets}.ts` — comma-separated env-list parsing precedent (`getAllowedOrigins`), boot-time vs. request-time env-read convention.
- `apps/api/src/core/capabilities/index.ts` — confirmed the existing `CapabilityName`/`capabilityService` model is entirely company-role-scoped, not a fit for cross-tenant reviewer identity.
- `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` — existing "update available" badge slot D-09 reuses; existing two-step confirm-panel pattern D-05's submit action should likely mirror.
- `apps/workspaces/src/lib/{api/plugins.api.ts,hooks/usePluginInstalls.ts}`, `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` — confirmed `listAvailable()`/`GET /plugins` has no current frontend consumer, and `pluginRegistry` hydrates only from `listInstalls()` keyed by bare `plugin_id` (Open Question 2, Pattern 2's `DISTINCT ON` note).
- `database/init.sql` — `companies` table schema (only `id`/`name` required), confirming Pattern 5's placeholder-row strategy is schema-feasible without a `companies` migration.
- `.env.example` — existing env-var documentation style (`CORS_ALLOWED_ORIGINS`, `MS_CLIENT_ID` comment conventions) `MARKETPLACE_REVIEWERS` should match.
- `.planning/research/PITFALLS.md` §Pitfall 4, §Pitfall 5, §Pitfall 13 — verbatim pitfall text this phase must avoid.
- `.planning/research/SUMMARY.md` §Phase 39, §Research Flags — confirms this phase was flagged for exactly the two open questions (reviewer surface, on-prem participation) this research addresses.
- `.planning/phases/39-marketplace-publish-review-gate/39-CONTEXT.md` — all 15 locked decisions, verbatim.
- `.planning/REQUIREMENTS.md` §MKT-01 through MKT-05, §Out of Scope table.
- `.planning/STATE.md` — confirmed prior milestone-level decisions (env allow-list reviewer model, export/import on-prem model) already locked before this phase.

No external library/framework research was needed for this phase — no Context7/WebSearch lookups performed, since the phase introduces zero new dependencies.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new dependencies; pure extension of already-in-use `pg`/`zod`/`express`.
- Architecture: HIGH — every recommendation traced to a specific existing file/pattern in this codebase, not generic advice; the two genuine gaps found (missing `email` field, FK-portability) are verified by direct code reading, not inference.
- Pitfalls: HIGH — all five pitfalls anchored to specific code (`RequestUser`, `getVersion()`, `companies`/`users` FK definitions) or to the project's own pre-existing `PITFALLS.md` research.

**Research date:** 2026-07-26
**Valid until:** No external dependency/API surface in this research — valid until the codebase itself changes (e.g. Phase 37/38's `plugins` domain shape changes before this phase executes). Re-check `plugins.repository.ts`/`plugins.types.ts` line numbers if execution is delayed past other concurrent phase work touching the same files.

---
*Phase: 39-Marketplace Publish & Review Gate*
*Researched: 2026-07-26*
