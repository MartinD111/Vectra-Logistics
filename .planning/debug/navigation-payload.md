---
status: awaiting_human_verify
trigger: "Continue approved performance work"
created: 2026-10-04
updated: 2026-10-04
---

# Navigation payload performance

## Symptoms
- Navbar fetches full project/program/page configuration lists for metadata-only navigation.
- Expected company-scoped lightweight navigation summaries, preserving existing list API contracts.

## Current Focus
hypothesis: a dedicated metadata endpoint and isolated summary hook remove unnecessary JSON configuration payloads from Navbar.
next_action: parent verifies deployed navigation payload and live workspace interactions; scoped implementation and isolated checks complete.
reasoning_checkpoint:
  hypothesis: Navbar's usePrograms/useAllProjectPages fetch config JSON unnecessarily; one company-filtered metadata endpoint can preserve its folder/project/page associations.
  confirming_evidence:
    - Navbar only reads id/name/title/project_id/folder_id/parent_page_id/icon from four independent hooks.
    - existing listPrograms/listAllPages repository APIs select full rows containing config/header_settings.
  falsification_test: mocked repository query tests assert every branch's company parameter/filter and exact output fields; frontend callback tests check company keys and mutation invalidation.
  fix_rationale: separate whitelisted summary contracts remove payload without changing existing consumers' list API contracts.
  blind_spots: real DB cardinality, production payload/bundle comparison and live navigation need root integration; page/folder hook edits assigned to root.

## Ownership
- ONLY projects-domain navigation-summary endpoint/types/controller/repository/routes/service, frontend projects.api.ts/useProjects.ts isolated summary hook, Navbar.tsx and focused tests.
- Do not alter existing list response contracts/listAllPages, runtime, builder, saveQueue, unrelated files or STATE.
- Existing source dirty edits belong to user/root: preserve; no packages/commits/deployments.
- Relevant mutation invalidation must preserve existing behavior and refresh summary.
- Root approved limited extension: navigation-summary invalidations in useProjectPages.ts/useFolders.ts only; preserve save guards/scopes and do not invalidate on config-only canvas autosaves.

## Evidence
- timestamp: 2026-10-04
  finding: prior audit identified Navbar full program/page configs and duplicate navigation fetches.
- timestamp: 2026-10-04
  finding: Navbar consumes only metadata; dedicated /navigation-summary registered after authentication before /:id. Four SQL branches apply company/active filters, with extra active tenant parent-project checks for programs/pages and explicit output whitelisting.
- timestamp: 2026-10-04
  finding: source stable; Navbar replaces four list hooks with one company-keyed summary. Existing full list API contracts unchanged. Parent approved minimal summary invalidations in useFolders/useProjectPages; configuration-only page autosave skips summary invalidation, existing page result and session guard retained.
- timestamp: 2026-10-04
  finding: isolated API tests 2/2 and frontend hook/Navbar tests 2/2 pass. Canonical root npm run typecheck:web passed; API tsc noEmit passed; scoped Next lint passed. Standalone default-target Workspaces tsc gave misleading existing Set-target diagnostics, canonical command is authoritative.

## Resolution
root_cause: Navbar reused content list APIs that include full configs/header settings although navigation only needs metadata.
fix: lightweight company-scoped summary endpoint/API/hook; metadata-only Navbar and summary invalidation for project/program/folder/page metadata mutations, excluding canvas-only autosave. No old response contract change.
files_changed: apps/api/src/domains/projects/projects.types.ts, projects.repository.ts, projects.service.ts, projects.controller.ts, projects.routes.ts, navigation-summary.test.ts; apps/workspaces/src/lib/api/projects.api.ts; lib/hooks/useProjects.ts, useProjectPages.ts, useFolders.ts, navigationSummary.test.ts; components/layout/Navbar.tsx
verification: API 2/2, frontend 2/2, canonical typecheck:web, API noEmit, scoped Next lint passed. No DB/external AI/network service (HTTP tests use ephemeral local server and mocked DB). Production payload/latency and live browser checks remain integration work. Existing sidebar/full-tree and other full-list consumers remain unchanged; no full performance completion claimed. No commits/packages/deployment.
