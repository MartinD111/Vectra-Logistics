# Phase 1 Research: Correctness, Persistence & AI Access Baseline

**Researched:** 2026-10-07  
**Phase:** 01 — Correctness, Persistence & AI Access Baseline  
**Scope source:** `01-CONTEXT.md`, workstream requirements, roadmap, and current repository state

## Summary

Phase 1 spans five isolated correctness seams: workspace compile/runtime regressions, map marker hook order, authenticated AI capability reads, serialized project-page persistence, and parent-page/activity-cache isolation. The repository already contains substantial in-progress implementations and focused tests for most seams in the current working tree. Planning should treat these as existing WIP to verify and finish, not reimplement blindly. This is a high-churn worktree containing unrelated Logistics/CRM changes; limit phase changes and verification to the named files/requirements and preserve all unrelated edits.

No database migration is indicated. The phase changes API access/validation and frontend state/cache behavior without changing persisted page or mini-program formats.

## Locked Decisions and Scope Fences

Preserve the following decisions from `01-CONTEXT.md`:

- Move React hooks before every conditional return; do not disable or suppress the Rules of Hooks lint rule.
- Keep tender status types aligned with the actual `load_tenders.status` lifecycle. `spot_market` is a funnel stage/concept and must not be inserted into the tender status enum.
- AI action-vocabulary tests must derive the allowed set from the authoritative manifest and still reject unknown `action.*` tokens.
- Authenticated same-company users may read a sanitized `GET /ai/config`; saving configuration via `POST /ai/config` stays admin-only. Never expose API keys or encrypted values. Cloud completion remains server-proxied; local AI remains browser-direct for this phase.
- Project-page state must initialize in an effect and be scoped/reset on `pageId` (and session identity). Each edit receives a monotone revision; only the newest revision may display Saved. Dirty state clears only after a successful server response; failures remain visible and retryable. Unmount flush is best-effort and cannot claim success.
- A parent page must belong to the same company and project; reject self-parent updates. Activity query keys must include `limit`.
- Do not pull forward Phase 2 payload/bundle optimization, Phase 3 canvas redesign, Phase 4 local AI cancellation/deep generated-config validation, or Phase 5 modal/accessibility polish except where a narrow fix is necessary to establish Phase 1 correctness.

## Relevant Code and Existing Patterns

### TypeScript, hook order, and test regressions

- `apps/workspaces/src/components/maps/LoadMarker.tsx`: `VehicleMarker` and `StopPinMarker` create their `useMemo` icons before validating positions/coordinates. The current working copy has moved invalid-coordinate early returns below hooks; this is the precise Rules of Hooks pattern to retain. The icon memo dependencies should be checked against the inputs actually interpolated into the icon HTML when the planner addresses STAB-02.
- `apps/workspaces/src/components/dispatch/control-tower/ControlTower.test.ts`: plain `node:assert` smoke test, with a typed `ControlTowerFunnelData` fixture. Current WIP adds `spot_market: []` to satisfy the current API shape; keep the separate funnel-stage fixture rather than widening `TenderStatus`.
- `apps/workspaces/src/lib/miniProgram/plugins/aiGenerator.test.ts` and `manifest.ts`: current test imports `IMPLEMENTED_DURABLE_ACTION_KINDS`, then compares the generated prompt's unique `action.*` tokens to that closed set. This replaces a duplicated literal list; retain the unknown-token assertion so the test remains a drift detector.
- `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts`: cross-app source-level drift check compares manifest durable actions with real (non-stub) backend `ACTION_HANDLERS`. This is additional useful coverage, but the phase-specific AI generator smoke test still checks the prompt contract.
- `apps/workspaces/src/components/dispatch/control-tower/TenderDetailDrawer.tsx` and `ControlTowerView.tsx` are nearby UI paths; avoid making unrelated Control Tower behavior changes under STAB-01.

### AI capability access and secret boundary

- `apps/api/src/domains/ai/ai.routes.ts`: `GET /config` uses `authenticateToken` only; `POST /config` additionally uses `requireRole(['admin'])`; `/complete` stays authenticated. This is reflected in the current WIP.
- `apps/api/src/domains/ai/ai.service.ts`: `toPublic()` maps DB rows to `AiConfigPublic` and exposes `hasApiKey`, provider/model, local endpoint/model, and timestamp only. `getConfig(companyId)` scopes lookup by company. Do not return `AiConfigRow` or repository rows from the controller.
- `apps/api/src/domains/ai/ai.controller.ts`: shared `requireCompany()` guard is the company boundary. Completion uses the configured server-side key without returning it.
- `apps/api/src/domains/ai/ai.routes.test.ts`: focused HTTP regression test covers unauthenticated (401), missing company (403), same-company dispatcher GET (200), exact public response keys/no encrypted secret, company-scoped lookup, and denied dispatcher POST (403). This test is new in the working tree and is a good template for the access contract.
- `apps/workspaces/src/lib/api/ai.api.ts` and `apps/workspaces/src/lib/hooks/useAi.ts`: `AiConfigPublic` is the frontend type; `useAiConfig()` is available to signed-in company users and `useAiComplete()` routes local browser-direct vs cloud API proxy. Keep Phase 1 to access/capability baseline; timeout/cancel and deep AI result validation are explicitly deferred.

### Page persistence and query/cache scoping

- `apps/workspaces/src/app/projects/[id]/pages/[pageId]/page.tsx`: `ProjectPagePage` keys a session component by project, page, and identity. The session owns a `SaveQueue`, initializes config after `waitForSaveGroup()` in an effect, queues both canvas and header updates, flushes on unmount, warns before browser exit while dirty, and exposes pending/saving/saved/error plus retry UI. Current WIP has replaced the previous render-time initialization and fire-and-forget save timer. Verify race behavior, especially page/session changes, old response completion, failed writes, and header+config partial patch merging.
- `apps/workspaces/src/lib/projectPage/saveQueue.ts` and `.test.ts`: queue serializes requests, coalesces edits, tracks revisions, retains failed fields when newer fields arrive, retries, and serializes remounted sessions for a page ID. The tests cover stale Saved state, merged retry, independent page queues, and same-page remount ordering. These are the primary unit-level persistence contract; do not simplify back to overlapping mutations.
- `apps/workspaces/src/lib/hooks/useProjectPages.ts`: `useUpdateProjectPage` centralizes the mutation and page query cache update. Reuse this path rather than adding a parallel API write mechanism.
- `apps/api/src/domains/projects/projects.service.ts`: `createPage`/`updatePage` validate through Zod then call `assertPageParent`; update also rejects self-parent. The helper uses `projectsRepository.findPageForCompany` and fails closed if company or project differs. `apps/api/src/domains/projects/projects.page-parent.test.ts` covers inaccessible, cross-project, self-parent, same-project and explicit-null unparent behavior. Parent lookup may return 404 for inaccessible parent to avoid existence disclosure.
- `apps/api/src/domains/projects/projects.repository.ts`: `findPageForCompany(id, companyId)` is already tenant-scoped and is the allowed reusable lookup. Repository updates remain project-scoped.
- `apps/workspaces/src/lib/hooks/useProjects.ts`: `useProjectActivity()` currently appends `limit` to the query key. Keep query identity aligned with `projectsApi.listActivity(id, { limit })`; test 20-row and 100-row consumers do not alias.

## Dependencies and Risks

1. **High-churn shared worktree:** `git status` shows a large set of modified/untracked files, including Phase 1 targets and unrelated fleet, tendering, CRM, UI, and milestone work. Avoid broad formatting, resets, or cleanup. Review the actual target-file diff before planning any remaining edits.
2. **WIP is not verified:** Several target changes and new tests are already uncommitted. The current source view suggests implementation coverage, but no tests/typecheck were run during research; do not infer phase completion from presence alone.
3. **Hook regression can recur through validation placement:** both Leaflet marker components depend on early returns for invalid coordinates. Keep all hooks unconditional and place returns after hook calls; typecheck alone does not prove render-path hook-order safety.
4. **Autosave navigation races:** a stale query-cache snapshot on remount can overwrite fresh local state unless the new session waits for the leaving session's full drain. Likewise, `Saved` must mean the latest revision has been acknowledged, not merely an earlier serialized request.
5. **API access/security boundary:** changing GET role middleware is safe only while controller/service return `AiConfigPublic`. Exercise dispatcher read and dispatcher write denial independently; preserve company scoping and avoid secret-bearing response properties.
6. **Test portability:** web tests are plain Node test files executed by `scripts/test-web.mjs` with `ts-node` configured for the Workspaces tsconfig; API route/service tests use Node's test runner. New tests should follow these existing mechanisms, not add a framework.
7. **Tender terminology:** the funnel may contain a `spot_market` stage even though the persisted tender lifecycle is only `offered | accepted | rejected | expired | withdrawn | cancelled`. Keep these concepts separate to avoid widening types and downstream state assumptions.

## Suggested Planning Slices

1. Reconcile existing type/lint regressions: validate the map hook order, Control Tower fixture/types, tendering lifecycle semantics, and AI vocabulary manifest test; fix only confirmed remaining failures.
2. Lock down AI access: ensure sanitized public config is authenticated/company-scoped for any role while configuration writes remain admin-only; preserve cloud/local routing behavior.
3. Complete autosave correctness: verify effect-based page seeding, queue serialization/revision state, failure retention/retry, page/session switching and unmount flush; extend focused tests only for uncovered cases.
4. Complete parent and activity scoping: enforce same-company/same-project parent validation and include activity limit in React Query identity; maintain tests at service/hook contract level.
5. Run scoped validation and report exact results; do not fold Phase 2–5 work into the baseline.

## Validation Architecture (Nyquist)

Use the narrowest existing checks first, then the phase gates from the roadmap. Research did not execute these commands.

- **Workspace typecheck gate:** `npm run typecheck:web` runs TypeScript checks for Workspaces, Marketplace, and CMR. Phase 1 specifically needs Workspaces type correctness; this command is a wider existing gate and may expose unrelated app issues in the busy worktree. Root `npm run typecheck` also builds the API before web checks.
- **Critical frontend smoke tests:** `npm run test:web -- "ControlTower.test.ts" "aiGenerator.test.ts"` (the runner filters discovered tests by path substring; invoke each filter if argument handling needs isolation). Add/run the focused `saveQueue.test.ts` and any hook-order regression coverage with the same runner. `npm run test:web` with no filter runs all frontend Node tests.
- **API security/ownership tests:** from root, use the API workspace Node test runner on `src/domains/ai/ai.routes.test.ts`, `src/domains/projects/projects.page-parent.test.ts`, plus `src/domains/projects/projects.service.test.ts` for shared behavior. Existing script is `npm run test --workspace @vectra/api`; focused direct Node test arguments may be used where npm's glob script is too broad/platform-sensitive.
- **Lint gate:** `npm run lint --workspace @vectra/workspaces` runs Next lint. Confirm no conditional-hook suppression was introduced and inspect actual lint output for the affected map component. The context explicitly forbids muting Rules of Hooks.
- **Requirement-to-evidence mapping:** STAB-01 is typecheck + targeted Control Tower/AI generator tests; STAB-02 is lint plus hook-order regression coverage; STAB-03 is dispatcher HTTP GET/POST and response-redaction test; STAB-04 is SaveQueue ordering/failure/remount test coverage plus page UI status; STAB-05 is backend parent service tests plus activity key limit distinction.
- **Future test additions should target behavior, not source text alone:** SaveQueue unit tests and API service/route tests already give deterministic seams. If query-key behavior needs a regression test, extract or export a pure key factory rather than rendering a React hook without the app's providers.

## Open Planning Questions

None required to plan. The context already locks the relevant behavior and leaves only implementation details (save error wording and whether parent validation uses the existing scoped lookup or a narrow repository method) to discretion. Existing code provides the scoped lookup and a revision-aware save queue.
