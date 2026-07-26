# Phase 39: Marketplace Publish & Review Gate - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-26
**Phase:** 39-Marketplace Publish & Review Gate
**Areas discussed:** Reviewer workflow, Submission & catalog browsing, Revocation UX, On-prem catalog sync shape

---

## Reviewer Workflow

| Option | Description | Selected |
|--------|-------------|----------|
| By email | `MARKETPLACE_REVIEWERS=alice@co.com,bob@co.com` — human-readable, matches existing `.env.example` env var conventions | ✓ |
| By user id (UUID) | No lookup needed, but unreadable/unmaintainable in `.env` and breaks if a reviewer row is recreated | |

**User's choice:** By email.

| Option | Description | Selected |
|--------|-------------|----------|
| Dedicated review queue page | New small UI surface listing submitted versions cross-company with approve/reject actions | ✓ |
| API-only for v1 | Approve/reject via endpoint only, no dedicated frontend page this phase | |

**User's choice:** Dedicated review queue page.

| Option | Description | Selected |
|--------|-------------|----------|
| Full manifest + declared actions + publisher | Full manifest JSON, declared_action_kinds, plugin id/version, publishing company | ✓ |
| Summary only (title, actions, publisher) | Lighter-weight, less upfront detail | |

**User's choice:** Full manifest + declared actions + publisher.

| Option | Description | Selected |
|--------|-------------|----------|
| Reason required, surfaced on next check | Reject/revoke requires a text reason; publisher sees it next time they check status, no new notification channel | ✓ |
| Reason optional, no explicit notification | Reason nullable; publisher only sees the status flip | |

**User's choice:** Reason required, surfaced on next check.

---

## Submission & Catalog Browsing

| Option | Description | Selected |
|--------|-------------|----------|
| New action on Installed Plugins | Add "Submit for marketplace" next to upgrade/uninstall on a company-owned install | ✓ |
| New standalone "My Plugins" publishing page | Dedicated page separate from install management | |

**User's choice:** New action on Installed Plugins.

| Option | Description | Selected |
|--------|-------------|----------|
| Inline in existing palette | `listVisiblePlugins()` extended to return other companies' approved+published rows, tagged `origin: 'marketplace'` | ✓ |
| New dedicated "Marketplace" browse page | Distinct app-store-like catalog surface | |

**User's choice:** Inline in existing palette.

| Option | Description | Selected |
|--------|-------------|----------|
| Submit as-is, origin flips to 'marketplace' on publish | AI-authored plugins submittable directly, matching AIP-02's "no second gate" | ✓ |
| AI-authored plugins must be re-saved as 'company' origin first | Extra manual re-authoring step | |

**User's choice:** Submit as-is, origin flips to 'marketplace' on publish.

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, same consent screen, no exception | Marketplace installs require the same PLG-04 capability-grant confirmation as any non-builtin install | ✓ |

**User's choice:** Yes, same consent screen, no exception.

---

## Revocation UX

| Option | Description | Selected |
|--------|-------------|----------|
| Warning badge on the install row | Reuses the existing "update available" badge slot in `InstalledPluginsCard.tsx`, carries the reviewer's reason | ✓ |
| Blocking banner + forced action | More intrusive, no precedent in codebase for forced-acknowledgment UI | |

**User's choice:** Warning badge on the install row.

| Option | Description | Selected |
|--------|-------------|----------|
| Visual flag only, actions keep working | Matches MKT-04's literal wording; avoids a second enforcement path alongside Phase 35's grant checks | ✓ |
| Also revoke the install's action grants | Stronger safety net but adds a second place grants disappear, not required by REQUIREMENTS.md | |

**User's choice:** Visual flag only, actions keep working.

| Option | Description | Selected |
|--------|-------------|----------|
| Must cut a new version | Matches PLG-02's immutable-per-version-row rule; revoked version is a permanent dead-end | ✓ |
| Same version can be edited and resubmitted | Would require reopening an immutable row, conflicts with PLG-02 | |

**User's choice:** Must cut a new version.

---

## On-Prem Catalog Sync Shape

| Option | Description | Selected |
|--------|-------------|----------|
| Manual export/import bundle | JSON bundle, physically transferred, imported by an on-prem admin — the only shape consistent with genuinely air-gapped installs | ✓ |
| Optional live sync when reachable, bundle as fallback | Covers more deployments but adds a second sync path to build/test | |

**User's choice:** Manual export/import bundle.

| Option | Description | Selected |
|--------|-------------|----------|
| Reviewer-only endpoint | Export sits behind the same trust boundary as approve/reject | ✓ |
| Any authenticated user can export | Simpler, no new authorization check | |

**User's choice:** Reviewer-only endpoint.

| Option | Description | Selected |
|--------|-------------|----------|
| Admin-only import endpoint, skip existing | Upserts by `(publisher_company_id, id, version)`, skips rows that already exist on conflict | ✓ |
| CLI script only (like migrate.ts/install.ts) | Matches existing installer/migration CLI pattern, no in-app UI trigger | |

**User's choice:** Admin-only import endpoint, skip existing.

| Option | Description | Selected |
|--------|-------------|----------|
| Track last-import timestamp, show it in UI | Small sync-metadata row; avoids the "looks broken" on-prem UX pitfall flagged in research | ✓ |
| No tracking, just import silently | Simpler, but no staleness visibility | |

**User's choice:** Track last-import timestamp, show it in UI.

---

## Claude's Discretion

- Exact review-state storage shape: column(s) on `plugin_versions` vs. a separate joined table.
- Migration number and exact column/table names.
- Exact route paths and DTO shapes for submit/approve/reject/revoke/export/import.
- Whether the reviewer allow-list check is a shared middleware/helper or inlined per-route (must be centrally defined once, reused by 5 routes).
- Exact UI placement/wording of the review queue page and submit-action confirmation copy.
- Exact technical detection point for "patch release, no action-set change" auto-approval.

## Deferred Ideas

None beyond what REQUIREMENTS.md already places in v2/Out of Scope (usage-gated promotion tiers, paid/revenue-share plugins, external/anonymous publishers) — discussion stayed within phase scope.
