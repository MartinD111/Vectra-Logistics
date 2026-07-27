---
phase: 39-marketplace-publish-review-gate
reviewed: 2026-07-27T00:00:00Z
depth: standard
files_reviewed: 25
files_reviewed_list:
  - .env.example
  - apps/api/src/core/auth/marketplaceReviewer.test.ts
  - apps/api/src/core/auth/marketplaceReviewer.ts
  - apps/api/src/core/auth/request-context.ts
  - apps/api/src/domains/actions/actions.service.test.ts
  - apps/api/src/domains/folders/folders.integration.test.ts
  - apps/api/src/domains/folders/folders.service.test.ts
  - apps/api/src/domains/plugins/dto/plugins.dto.ts
  - apps/api/src/domains/plugins/plugins.controller.ts
  - apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts
  - apps/api/src/domains/plugins/plugins.repository.test.ts
  - apps/api/src/domains/plugins/plugins.repository.ts
  - apps/api/src/domains/plugins/plugins.routes.ts
  - apps/api/src/domains/plugins/plugins.service.test.ts
  - apps/api/src/domains/plugins/plugins.service.ts
  - apps/api/src/domains/plugins/plugins.types.ts
  - apps/api/src/domains/records/records.service.test.ts
  - apps/api/src/domains/workflows/workflows.service.test.ts
  - apps/workspaces/src/app/plugins/review/page.tsx
  - apps/workspaces/src/components/settings/InstalledPluginsCard.tsx
  - apps/workspaces/src/components/settings/MarketplaceReviewQueue.tsx
  - apps/workspaces/src/lib/api/plugins.api.ts
  - apps/workspaces/src/lib/hooks/usePluginInstalls.ts
  - apps/workspaces/src/lib/hooks/usePluginReview.ts
  - database/migrations/032_plugin_marketplace_review.sql
findings:
  critical: 2
  warning: 3
  info: 1
  total: 6
status: fixed
fixed_commit: 48f1cc7
---

**Post-review update:** CR-01, WR-01, WR-02, and WR-03 were fixed in commit
`48f1cc7` (see `git show 48f1cc7`). IN-01 (a code-comment cross-reference)
remains open as a non-blocking documentation nit.

# Phase 39: Code Review Report

**Reviewed:** 2026-07-27T00:00:00Z
**Depth:** standard
**Files Reviewed:** 25
**Status:** issues_found

## Summary

This phase adds the marketplace publish/review gate: a reviewer allow-list
(`marketplaceReviewer.ts`), review-state lifecycle columns + a centralized
cross-tenant visibility function (`032_plugin_marketplace_review.sql`), and
the submit/approve/reject/revoke/export/import/install-from-catalog surface
in `plugins.repository.ts` / `plugins.service.ts` / routes / controller, plus
two new frontend surfaces (`InstalledPluginsCard.tsx`,
`MarketplaceReviewQueue.tsx`).

The reviewer-allow-list gate itself (`requireMarketplaceReviewer`,
fail-closed on an empty list, DB-resolved email, never a client-supplied
claim) is solid and well tested. However, the review-state write path has
two real correctness/security gaps that the code's own extensive commentary
elsewhere explicitly warns against and partially fixes for a sibling code
path, but not here:

1. `markPublished()` is the only review-state mutator that doesn't guard its
   `UPDATE` with a `WHERE status = '<expected>'` clause, unlike every sibling
   (`markSubmitted`/`markRejected`/`markRevoked`), breaking the file's own
   documented "guarded UPDATE, null on race" contract and D-11's "revoked is
   a permanent dead-end" invariant under a genuine race.
2. `getVersion(tenantId, pluginId, version)` — used by `install()`,
   `upgrade()`, `submitForReview()`, and `grantCapabilities()` — resolves a
   plugin version by an ambiguous `(plugin_id, version)` string pair with no
   `ORDER BY`/company-preference tie-break, even though the repository's own
   comments establish that two different companies can legitimately publish
   under the same `plugin_id` once cross-company visibility applies (exactly
   the scenario `getVersionById()` was built to close for
   `installFromCatalog()` only).

Also flagged: an internal DB id leaking into the on-prem export bundle
outside its declared type, and a couple of smaller quality items.

## Critical Issues

### CR-01: `markPublished()` has no status guard, unlike every sibling review-state mutator — can silently reopen a rejected/revoked version

**File:** `apps/api/src/domains/plugins/plugins.repository.ts:120-133`

**Issue:** The repository's own class-level comment (lines 97-100) states the
review-state write methods are each "a single-row UPDATE guarded by a
`WHERE id = $1 AND status = '<expected prior state>'` clause, returning
`null` (never throwing) on a state-mismatch/no-op race." `markSubmitted`
(`WHERE id = $1 AND status = 'draft'`), `markRejected`
(`WHERE id = $1 AND status = 'submitted'`), and `markRevoked`
(`WHERE id = $1 AND status = 'published'`) all honor this. `markPublished`
does not:

```ts
async markPublished(
  versionId: string,
  input: { reviewedBy: string | null; reviewedByEmail: string | null; reviewReason: string | null },
): Promise<PluginVersionRow> {
  const { rows } = await db.query<PluginVersionRow>(
    `UPDATE plugin_versions
     SET status = 'published', origin = 'marketplace', published_at = NOW(),
         reviewed_by = $2, reviewed_by_email = $3, reviewed_at = NOW(), review_reason = $4
     WHERE id = $1
     RETURNING *`,
    [versionId, input.reviewedBy, input.reviewedByEmail, input.reviewReason],
  );
  return rows[0];
}
```

Every caller (`approve()` in `plugins.service.ts:588-603`, and the
auto-approval branch of `submitForReview()` at `plugins.service.ts:571-577`)
only checks the version's status via a prior, non-atomic `SELECT`
(`findVersionById`/`getVersion`) before calling `markPublished` — there is no
transaction or row lock spanning the check and the write. Concretely:

- Two concurrent `approve()` calls on the same `submitted` version both pass
  the pre-check and both execute the unguarded `UPDATE`, silently double-
  writing `reviewed_by`/`reviewed_at` (last write wins) with no 409 surfaced,
  unlike every other action in this file which correctly reports "already
  reviewed by another request."
- More seriously: reviewer calls `reject()` (atomically flips
  `submitted` → `rejected` via `markRejected`'s guarded UPDATE) concurrently
  with another `approve()` call that already passed its own pre-check while
  the version was still `submitted`. `approve()`'s `markPublished` UPDATE has
  no status precondition at all, so it unconditionally flips the row back to
  `published` — overwriting the reviewer's `rejected` decision without any
  error, and silently discarding `review_reason`. The same applies for a
  race against `revoke()`'s guarded `markRevoked`, undermining D-11's
  explicit "revoked is a permanent dead-end (never reopened)" invariant
  (stated in this same migration/repository file).

**Fix:** Add the same guard pattern used by the sibling methods, and have the
service layer treat a `null` return as a 409 exactly like `reject`/`revoke`
already do:

```ts
async markPublished(
  versionId: string,
  input: { reviewedBy: string | null; reviewedByEmail: string | null; reviewReason: string | null },
): Promise<PluginVersionRow | null> {
  const { rows } = await db.query<PluginVersionRow>(
    `UPDATE plugin_versions
     SET status = 'published', origin = 'marketplace', published_at = NOW(),
         reviewed_by = $2, reviewed_by_email = $3, reviewed_at = NOW(), review_reason = $4
     WHERE id = $1 AND status IN ('submitted', 'draft')
     RETURNING *`,
    [versionId, input.reviewedBy, input.reviewedByEmail, input.reviewReason],
  );
  return rows[0] ?? null;
}
```

(`approve()` only ever calls this from `submitted`; the auto-approval branch
of `submitForReview()` only ever calls it from `draft` — a shared
`status IN ('submitted','draft')` guard covers both without needing to
duplicate the method, but a stricter caller-supplied expected-status
parameter would be even safer.) Update `approve()`/`submitForReview()` to
throw `AppError(409, ...)` on a `null` result, mirroring `reject()`/`revoke()`.

## Warnings

### WR-01: `getVersion(tenantId, pluginId, version)` resolves an ambiguous cross-company `(plugin_id, version)` pair — no tie-break, unlike `getVersionById`

**File:** `apps/api/src/domains/plugins/plugins.repository.ts:60-66`, called from
`apps/api/src/domains/plugins/plugins.service.ts:56` (`install`), `:348`
(`grantCapabilities`), `:406` (`upgrade`), `:538` (`submitForReview`)

**Issue:** `plugins.repository.ts` documents at length (lines 68-79, and the
`DISTINCT ON` comment at lines 31-38) that two different companies can
legitimately publish plugin versions under the identical human-chosen
`plugin_id` string once cross-company (`published`) rows enter the visible
set, and that a string-based `(plugin_id, version)` lookup across that
visible set is "genuinely ambiguous (which company's row does it mean?)" —
which is exactly why `getVersionById()` exists and is used by
`installFromCatalog()`. `getVersion()` was never given the same treatment:

```ts
async getVersion(tenantId: string, pluginId: string, version: string): Promise<PluginVersionRow | null> {
  const { rows } = await db.query<PluginVersionRow>(
    `SELECT * FROM plugin_versions_visible($1) WHERE plugin_id = $2 AND version = $3`,
    [tenantId, pluginId, version],
  );
  return rows[0] ?? null;
}
```

No `ORDER BY`, no `LIMIT 1`, no company preference. If a tenant has visibility
into two rows sharing the same `(plugin_id, version)` — e.g. their own
draft/company version plus another company's `published` marketplace version
that happens to reuse the same id+version string — `rows[0]` returns
whichever row Postgres's unordered scan happens to return first, which is
unspecified and not guaranteed stable. Because this same method backs
`install()` (`plugins.service.ts:56`), `upgrade()` (`:406`),
`submitForReview()` (`:538`), and `grantCapabilities()` (`:348`), the caller
can silently install/upgrade a company's own plugin slot with a *different*
company's manifest (including its `logic.source`), or grant capabilities
derived from the wrong row's `declared_action_kinds`. `submitForReview()`
partially self-corrects via its explicit
`version.publisher_company_id !== tenantId` ownership check right after the
fetch, but `install()`, `upgrade()`, and `grantCapabilities()` have no such
check and would proceed with whichever row was returned.

**Fix:** Either (a) make `getVersion()` deterministically prefer the calling
tenant's own row when a collision exists, e.g.
`ORDER BY (publisher_company_id = $1) DESC LIMIT 1`, or (b) — preferable
where the caller already holds a `pinned_version_id` (`upgrade()`,
`submitForReview()`, `grantCapabilities()` all have `existing.pinned_version_id`
available from `findInstallById()`) — resolve via `getVersionById()` instead
of the ambiguous string pair, the same pattern already proven safe for
`installFromCatalog()`.

### WR-02: `exportCatalog()` leaks the internal `plugin_versions.id` UUID into the export bundle outside its declared type

**File:** `apps/api/src/domains/plugins/plugins.repository.ts:442-453`, type at
`apps/api/src/domains/plugins/plugins.types.ts:70-86`

**Issue:** The SQL selects `pv.id` as the first column:

```sql
SELECT pv.id, pv.publisher_company_id, c.name AS publisher_company_name, pv.plugin_id, pv.version, ...
FROM plugin_versions pv
JOIN companies c ON c.id = pv.publisher_company_id
WHERE pv.status IN ('published', 'revoked')
```

but `ExportBundleVersion` (the declared return/response type, and the shape
`exportCatalog()` in `plugins.service.ts:671-680` returns verbatim to
`GET /marketplace/export`) has no `id` field. Since the repository method is
typed as `Promise<ExportBundleVersion[]>` but the actual pg row object
carries the extra `id` key, TypeScript's structural typing doesn't catch the
mismatch, and the raw DB row (including `id`) is serialized directly into the
downloadable export bundle JSON. This isn't a severe leak (reviewers can
already see version ids via `listPublishedCatalog`), but it (a) exposes an
internal database identifier from the source deployment into a file meant to
be portable across deployments, and (b) means the type contract lies about
the runtime shape, which risks a future consumer relying on
`ExportBundleVersion` being exactly those fields.

**Fix:** Drop `pv.id` from the `SELECT` list (it isn't used anywhere in
`ImportBundleVersionSchema`/`importCatalog()`), or explicitly destructure it
out before returning, matching the pattern `plugins.repository.ts` already
uses elsewhere (e.g. `listInstalls()`'s destructuring off `InstallJoinRow`).

### WR-03: `InstalledPluginsCard.tsx`'s stale-manifest fallback for the upgrade confirm dialog can show the wrong action-kind list

**File:** `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx:123-134`

**Issue:** When the backend's 400 `action_set_changed` response lacks
`details.declared` (comment: "an older backend build without the structured
field"), the fallback derives the confirm-dialog's action list from
`install.manifest.durableAction` — but `install.manifest` is the *currently
installed* version's manifest, not the *target* version's. The entire point
of the `action_set_changed` error is that the target version's declared set
differs from the current install's, so falling back to the current
manifest's `durableAction` will show the user the wrong (stale) action kinds
to confirm in exactly the case this fallback is meant to handle. Low
practical impact today since the backend always populates
`details.declared` (per `plugins.service.ts:429`), but the fallback path
exists specifically to be hit and currently would mislead the reviewer.

**Fix:** If `details.declared` is ever absent, treat it as an error state
(show "couldn't determine the new capabilities — try again" and block
confirmation) rather than silently substituting the old manifest's data.

## Info

### IN-01: `getVersion()`'s SQL comment block doesn't mention its own lack of the collision guard it warns about

**File:** `apps/api/src/domains/plugins/plugins.repository.ts:58-66`

**Issue:** The method-level comment for `getVersion()` says it "Resolves the
exact pinned version a user is confirming, before any transaction opens,"
but doesn't carry any note (unlike `getVersionById`'s extensive comment)
about the string-pair collision risk documented elsewhere in this same file.
Given WR-01 above, a future reader skimming only this method's comment would
reasonably assume it's collision-safe.

**Fix:** Once WR-01 is fixed, add a short comment cross-referencing the
`getVersionById` collision note so the next reader understands why this
method needed the tie-break/company-preference.

---

_Reviewed: 2026-07-27T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
