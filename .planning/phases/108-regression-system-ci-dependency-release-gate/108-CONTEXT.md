# Phase 108 — Regression System, CI & Dependency Release Gate

Date: 2026-10-22
Source: user request to continue work that does not require human testing; ROADMAP.md Phase 108 early critical-check exception; PRODUCTION-REQUIREMENTS.md QA-01/QA-02.

## Boundary and decisions

Start with 108-01, an independently verifiable infrastructure slice. Default frontend discovery must include Workspaces, Marketplace, CMR and shared UI, preserving substring filters. Run each app with its own TypeScript configuration and propagate failures. Add CI using the existing isolated API database setup, all frontend tests/typechecks/builds, and matching-engine Python tests. Do not require sign-in, external providers, or human UAT for this slice.

97.10 and 97.8 remain human_needed; no prior acceptance or security gate is waived. Existing root STATE/ROADMAP and four 97.8 planning edits predate this work and must be preserved. No product UI redesign or business runtime changes.

## Canonical references

- `.planning/ROADMAP.md` — Phase 108 goal and permission to bring critical checks forward.
- `.planning/PRODUCTION-REQUIREMENTS.md` — QA-01, QA-02, SAFE-06; none closes from this slice alone.
- `.planning/PRODUCT-PRIORITIES.md` — pilot scope; deferred operational modules stay deferred.
- `scripts/test-web.mjs`, `scripts/test-api.mjs`, `scripts/test-environment.mjs` — existing runner and isolated database authority.
- `.planning/phases/97.10-ui-redesign-projects-and-pages-restyle/97.10-NEXT-CHAT.md` — known test/typecheck failures and pending acceptance evidence.

## Deferred phase scope

Authenticated browser E2E and tenant/business-concurrency coverage, broader historical upgrade/restore, dependency reachability/upgrades, reproducible Python transitive locking, performance evidence, and the first hosted CI execution remain separate evidence. Do not mark all of Phase 108 or QA-01/QA-02/SAFE-06 complete after these automated slices.

## 108-03 authorized continuation

User requested the next automated step after 108-02. Add isolated fresh/base-only/legacy-upgrade migration contracts, failure/retry, no-op and advisory-lock concurrency using the real deployment CLI and a new disposable container. Historical 021 tender filename compatibility is a reconstructed fixture; no real production/restore claim. The checks reproduced bootstrap SQL recreating the table retired by 034. Scope was amended before the narrow runner fix, retaining historical SQL and existing data. Four database checks, API build and 60 focused regressions pass. 97.10/97.8 UAT stays pending; next suggested automated work is dependency triage/remediation.
