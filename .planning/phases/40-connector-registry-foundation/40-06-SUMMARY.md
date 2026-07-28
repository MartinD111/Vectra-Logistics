---
phase: 40-connector-registry-foundation
plan: 06
subsystem: frontend
tags: [react-query, api-client, connector-registry, typescript]

# Dependency graph
requires:
  - phase: 40-04
    provides: "connectors.controller.ts / connectors.routes.ts: 7 HTTP endpoints mounted at /api/v1/connectors"
provides:
  - "connectors.api.ts: typed apiFetch wrapper for all 7 /api/v1/connectors endpoints"
  - "useConnectors.ts: React Query hooks (useConnectorCatalog, useConnectionLogs, useConnectConnector, useDisconnectConnector, useToggleConnection, useTestConnection)"
affects: [40-07]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "{ methodName: () => apiFetch<T>(...) }` object-shape API client mirroring outlook.api.ts exactly, including the `.then((r) => r.field)` unwrapping idiom"
    - "Object-notation qk factory (`qk.catalog`, `qk.logs(id)`) per CLAUDE.md's established React Query key convention"
    - "Every mutation hook's onSuccess invalidates qk.catalog so ConnectorCard.tsx always re-renders with fresh state after any action"

key-files:
  created:
    - apps/workspaces/src/lib/api/connectors.api.ts
    - apps/workspaces/src/lib/hooks/useConnectors.ts

key-decisions:
  - "Followed the plan's literal interface/method bodies exactly — ConnectorDefinition/ConnectionSummary/ConnectorCatalogEntry/ConnectionLog field names mirror connectors.types.ts's ConnectorDefinitionRow/ConnectionRow/ConnectionLogRow 1:1, with ConnectionSummary deliberately narrower (excludes credentials_json/granted_action_kinds/locked_at/locked_by)"
  - "useConnectionLogs takes an explicit `enabled` param (not just `!!id`) so ConnectorCard.tsx's 'view logs' expander (Plan 40-07, D-08) can defer the fetch until the user actually expands it"

requirements-completed: [CONN-01, CONN-02, CONN-03, CONN-04]

# Metrics
duration: 12min
completed: 2026-07-28
---

# Phase 40 Plan 06: Connector Registry Frontend API Client & Hooks Summary

**Typed `apiFetch` client + React Query hook layer for all 7 `/api/v1/connectors` endpoints, giving `ConnectorCard.tsx` (Plan 40-07) ready-made catalog/logs/connect/disconnect/toggle/test hooks with zero fetch or query-key plumbing of its own**

## Performance

- **Duration:** ~12 min
- **Started:** 2026-07-28T14:04:00Z
- **Completed:** 2026-07-28T14:16:00Z
- **Tasks:** 2
- **Files modified:** 2 (both created)

## Accomplishments
- `connectors.api.ts` — `connectorsApi` object with 7 methods (`catalog`, `connectionDetail`, `logs`, `connect`, `disconnect`, `toggle`, `test`) plus exported `ConnectorDefinition`, `ConnectionSummary`, `ConnectorCatalogEntry`, `ConnectionLog` interfaces mirroring the backend's field names 1:1 while structurally excluding every credential/secret field
- `useConnectors.ts` — 6 hooks (`useConnectorCatalog`, `useConnectionLogs`, `useConnectConnector`, `useDisconnectConnector`, `useToggleConnection`, `useTestConnection`) using the codebase's exact `qk`/`useQuery`/`useMutation`/`invalidateQueries` idiom from `useOutlook.ts`/`usePluginInstalls.ts`

## Task Commits

Each task was committed atomically:

1. **Task 1: connectors.api.ts** - `2c612b2` (feat)
2. **Task 2: useConnectors.ts hooks** - `5a84351` (feat)

_No TDD tasks in this plan — pure API-client/hook plumbing, no `<behavior>` blocks._

## Files Created/Modified
- `apps/workspaces/src/lib/api/connectors.api.ts` - Typed client: `connectorsApi.{catalog,connectionDetail,logs,connect,disconnect,toggle,test}`
- `apps/workspaces/src/lib/hooks/useConnectors.ts` - React Query hooks wrapping every `connectorsApi` method; every mutation invalidates `qk.catalog`

## Decisions Made
- Followed the plan's literal method/interface bodies exactly — no deviation from field names, endpoint paths, or the `.then((r) => r.field)` unwrapping idiom.
- Kept `qk` as an object-notation factory (`{ catalog, logs(id) }`) per CLAUDE.md's documented React Query key convention rather than `usePluginInstalls.ts`'s flat const-array style, since the plan's action block specified the object form explicitly.

## Deviations from Plan

**1. [Informational — not a code defect] Literal acceptance-criteria grep produces an expected match on `auth_type`'s enum literal**

- **Found during:** Task 1 verification
- **Issue:** The plan's Task 1 acceptance criteria states `grep -iE "credentials_json|access_token|refresh_token|api_key" apps/workspaces/src/lib/api/connectors.api.ts` should return no match. However, the same plan's action text explicitly requires `auth_type: 'oauth2' | 'api_key'` on `ConnectorDefinition` (mirroring the backend's `ConnectorAuthType` union in `connectors.types.ts`). The literal string `'api_key'` as an enum *value* substring-matches the grep pattern, even though no field is *named* `api_key`.
- **Resolution:** Kept `auth_type: 'oauth2' | 'api_key'` exactly as specified (required for `ConnectorDefinition` to type-match the backend's `auth_type` field and for `ConnectorCard.tsx` to branch on auth flow in Plan 40-07). Confirmed via manual review that no *field* named `credentials_json`, `access_token`, `refresh_token`, or `api_key` exists in any exported interface — the only match is the `auth_type` enum literal, which is not a credential value, matching how the backend's own `connectors.types.ts` already declares `ConnectorAuthType = 'oauth2' | 'api_key'` without issue. The threat model's actual concern (T-40-18: no secret-bearing field reachable from a frontend type) is satisfied — `ConnectionSummary` has no `credentials_json`/`access_token`/`refresh_token`/`api_key` field.
- **Files affected:** `apps/workspaces/src/lib/api/connectors.api.ts`
- **Commit:** `2c612b2`

## Issues Encountered

**Environment limitation (not a code defect):** This worktree has no `node_modules` installed anywhere (same limitation noted in the 40-03/40-04 summaries), so `tsc --noEmit`/`npm run build` could not be run to verify the `<verification>` block directly. Verified type correctness by manual review against:
- `apps/api/src/domains/connectors/connectors.types.ts`'s exact `ConnectorDefinitionRow`/`ConnectionRow`/`ConnectionLogRow`/`ConnectorCatalogEntry` field names and types (Plan 40-01).
- `apps/api/src/domains/connectors/connectors.routes.ts`'s mounted paths (Plan 40-04's `/api/v1/connectors/*` GET/POST routes) — every `connectorsApi` method's URL matches exactly.
- `apps/workspaces/src/lib/api/outlook.api.ts`'s working `apiFetch<T>(...)`/`.then((r) => r.field)` idiom, `apps/workspaces/src/lib/api/client.ts`'s `apiFetch` signature.
- `apps/workspaces/src/lib/hooks/useOutlook.ts` and `usePluginInstalls.ts`'s working `useQuery`/`useMutation`/`useAuth()`/`invalidateQueries` usage.

Also grep-verified both literal acceptance criteria for Task 2: `grep -c "qk.catalog" apps/workspaces/src/lib/hooks/useConnectors.ts` returns `5` (>= 5 required), and `useConnectorCatalog` sets `enabled: !!user?.company_id`.

Live `tsc`/build verification against a real toolchain was not performed in this sandboxed worktree (no installed dependencies) — this should be included in the phase's live-verification checklist alongside Plans 40-01 through 40-04's deferred runtime verification.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

The frontend now has a complete, typed client + hook layer for every backend connector endpoint (`connectorsApi` + `useConnectors.ts`). Plan 40-07's `ConnectorCard.tsx` can consume `useConnectorCatalog`, `useConnectionLogs`, `useConnectConnector`, `useDisconnectConnector`, `useToggleConnection`, and `useTestConnection` directly with no fetch/query-key plumbing of its own. No credential/secret field is reachable from any exported frontend type (T-40-18 satisfied). No blockers for Plan 40-07. Live `tsc`/build verification remains deferred to the phase's overall verification pass, consistent with prior plans in this phase.

---
*Phase: 40-connector-registry-foundation*
*Completed: 2026-07-28*

## Self-Check: PASSED

All created files verified present on disk (`apps/workspaces/src/lib/api/connectors.api.ts`, `apps/workspaces/src/lib/hooks/useConnectors.ts`, this SUMMARY.md). All three commit hashes (`2c612b2`, `5a84351`, `a71d298`) confirmed present in `git log --oneline --all`.
