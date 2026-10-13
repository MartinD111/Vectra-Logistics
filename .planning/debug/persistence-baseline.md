---
status: awaiting_human_verify
trigger: "okej se strinjam pejdi v akcijo"
created: 2026-10-04
updated: 2026-10-04
---

## Symptoms
Expected: serialized page/header saves, visible retryable failures, page-scoped drafts and clean caches on identity changes; authenticated users can read public AI capabilities.
Actual: dirty flag cleared before response, independent PATCH calls race, seeded flag survives route identity, logout preserves caches, public AI GET is admin-only.

## Current Focus
reasoning_checkpoint:
  hypothesis: "Unserialized mutations and prematurely cleared dirty refs lose edits; stable cache with unscoped keys leaks prior UI results; admin-only public config blocks generator."
  confirming_evidence:
    - "Page route clears dirtyRef before update.mutate and header issues a separate mutation."
    - "All three stable QueryClients survive auth callbacks; public config serializer excludes keys but GET requires admin."
  falsification_test: "Deferred saves must never overlap; failures retain latest pending values; identity switch must cancel and clear once; GET non-admin succeeds without secret fields."
  fix_rationale: "A page-keyed session and serialized coalescing queue own all writes; auth callbacks reset caches; GET uses existing sanitized service."
  blind_spots: "No live browser/production checks; cross-tab/server version conflicts remain out of scope."
next_action: root integration validation, then human verification of delayed/offline saves, page navigation, logout/login and dispatcher AI.

## Evidence
- 2026-10-04: Complete route, hooks, all local providers and shared auth read. Mutation clearing precedes success; header uses independent writes.
- 2026-10-04: Auth restored-token rejection also needs cache cleanup, not only explicit logout.
- 2026-10-04: Deferred regression confirms queue coalesces edits, never reports stale Saved, retains failed fields and serializes full old/new page-session drains.
- 2026-10-04: HTTP test confirms unauthenticated AI GET 401, company-less GET 403, dispatcher GET 200 with only public fields, dispatcher POST 403.
- 2026-10-04: Parent validation tests confirm inaccessible/cross-project parents rejected before writes; same-project and null unparenting allowed, self-parent rejected.
- 2026-10-04: Integration review identified that query cancellation cannot stop late mutation callbacks. Page and AI config now use tenant/user-scoped keys and mutation variables carry the originating identity/token guard; both request start and response acceptance reject stale sessions. Actual QueryClient/MutationCache tests confirm late results do not repopulate old caches, including same-user relogin token changes.
- 2026-10-05: Static continuation audit traced project-page title/header/config through one page-keyed SaveQueue into a session-guarded partial PATCH and verified Mini Program snapshot saves retain a newer unsaved local edit, retry failures, and reject a changed-session completion. Focused frontend persistence tests passed 11/11; the repository's isolated API runner passed the 28 project-domain tests. No authenticated browser/API environment was available, so real reopen delivery remains a human verification item.

## Resolution
root_cause: confirmed static control flow above
fix: page-keyed draft/session, serialized coalescing saves and retry; beforeunload dirty warning; auth callback query cancellation/clear; public AI GET; activity-limit cache key; scoped parent validation.
verification: focused web queue/cache/Mini Program regressions 11/11 and isolated project-domain API tests 28/28 pass; scoped page/auth/hooks lint clean; Workspaces typecheck target es2022 without incremental passes. Root handles full suite. Browser/production verification still required.
limitations: cross-tab conflict detection requires server revisions; no guaranteed hard-exit flush; no new localStorage copy of sensitive page contents; longer hierarchy cycles beyond self-parent not addressed in this baseline.
