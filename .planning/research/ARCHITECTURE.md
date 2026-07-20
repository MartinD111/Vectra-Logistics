# Architecture Research

**Domain:** v7.0 Mini Program v3 & Connector Lifecycle — integration architecture on the existing Vectra DDD backend
**Researched:** 2026-07-20
**Confidence:** HIGH (all findings verified by direct code/migration reading, not training-data inference)

This is a **subsequent-milestone integration** research doc, not a greenfield domain survey. Every recommendation below is scoped to fitting v7 features into the shipped v5/v6 spine (`RequestContext` → capability → `event_outbox` → `workflows`) and the shipped frontend Mini Programs engine (`registry.tsx`, `plugins/{manifest,registry,sandbox}.ts`, `generator.ts`). Nothing here proposes redesigning those layers.

## System Overview

```
┌───────────────────────────────────────────────────────────────────────────┐
│ FRONTEND (apps/workspaces)                                                │
│  ┌────────────────┐  ┌───────────────────┐  ┌─────────────────────────┐   │
│  │ Mini Program    │  │ pluginRegistry    │  │ generator.ts (AI)       │   │
│  │ runtime.tsx     │  │ (in-memory seam)  │  │ trust-boundary parser   │   │
│  │ - folds dataset │  │ MODIFIED: hydrate │  │ MODIFIED: also reads    │   │
│  │   through blocks│  │   from backend    │  │   pluginRegistry.list() │   │
│  │ - runs sandbox  │  │   on company load │  │                         │   │
│  │ - NEW: calls    │  └─────────┬─────────┘  └─────────────────────────┘   │
│  │   actions.api   │            │ React Query                             │
│  │   on action node│            ▼                                          │
│  └───────┬─────────┘  lib/api/plugins.api.ts (NEW), actions.api.ts (NEW)   │
└──────────┼─────────────────────┬──────────────────────────────────────────┘
           │ apiFetch (JWT)      │ apiFetch (JWT)
           ▼                     ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ API (apps/api/src/domains) — all routes: authenticateToken → requireCapability │
│                                                                             │
│  ┌───────────────┐   ┌──────────────┐   ┌───────────────┐  ┌────────────┐ │
│  │ actions (NEW)  │──▶│ workflows    │   │ plugins (NEW)  │  │ connectors │ │
│  │ - fixed action │   │ (MODIFIED)   │   │ - registry     │  │  (NEW)     │ │
│  │   kind vocab   │   │ - node exec  │   │ - install      │  │ - catalog  │ │
│  │ - action_      │   │   delegates  │   │ - version pin  │  │ - connect  │ │
│  │   invocations  │   │   to actions │   │ - publish/     │  │ - health   │ │
│  │   run log      │   │   executors  │   │   review gate  │  │ - logs     │ │
│  └───────┬────────┘   └──────┬───────┘   └───────┬────────┘  └─────┬──────┘ │
│          │                   │                    │                 │       │
│          └─────────┬─────────┘                    │                 │       │
│                     ▼                              ▼                 ▼      │
│         core/events/outbox.ts (event_outbox) ── core/capabilities ──────────│
│                     │ dispatched by                                          │
│                     ▼                                                       │
│         workers/eventOutbox.worker.ts (BullMQ, existing, MODIFIED:          │
│         handler map keyed by event_name instead of one hardcoded `if`)      │
│                                                                             │
│  ┌────────────────────┐        ┌──────────────────────────────────────┐    │
│  │ outlook (MODIFIED)  │        │ integrations (MODIFIED/RETIRED)      │    │
│  │ - OAuth2 mechanics  │        │ - api_credentials retired            │    │
│  │   extracted to a    │        │ - webhook.service moves under        │    │
│  │   shared connectors │        │   connectors domain                  │    │
│  │   OAuth helper      │        └──────────────────────────────────────┘    │
│  └─────────┬───────────┘                                                    │
│            └──────────────► connections table (was integration_credentials) │
└───────────────────────────────────────────────────────────────────────────┘
                                     │
                                     ▼
                        PostgreSQL (numbered migrations, next = 030)
```

### Component Responsibilities

| Component | Responsibility | Status |
|-----------|-----------------|--------|
| `actions` domain | Fixed, versioned vocabulary of action *kinds* (`action.notification.create`, `action.record.update`, `action.connector.invoke`, `action.workflow.run`, …); per-kind Zod config schema; per-kind capability gate; durable `action_invocations` run log | **NEW** (directory currently exists and is empty) |
| `workflows` domain | Graph of trigger→action nodes, publish lifecycle, `workflow_runs`/`workflow_run_steps` | **MODIFIED** — node execution delegates to `actions` executors instead of the inline notification call in `manualRun` |
| `plugins` domain | Backend-persisted plugin manifests, company-scoped install + version pin, AI-authored draft plugins, publish/review workflow | **NEW** — do not reuse the existing `marketplace` domain name (see Anti-Pattern below) |
| `connectors` domain | Generic connector catalog + per-tenant `connections` (install/auth/health/enable-disable/logs) | **NEW** |
| `outlook` domain | Microsoft Graph OAuth2 + mail/calendar sync | **MODIFIED** — becomes the first connector migrated onto the new lifecycle; OAuth2 mechanics extracted into a reusable helper |
| `integrations` domain | Legacy `api_credentials` table + telematics stubs | **MODIFIED → mostly retired**; `internal_api_keys` generation stays, everything provider-credential-shaped moves to `connectors` |
| `event_outbox` / dispatcher | Durable, at-least-once publication of domain events | **MODIFIED (small)** — handler dispatch generalized from one hardcoded `if` to a handler map, so `action.invoked` / `connector.connection.changed` events get their own hooks without further hardcoding |
| Frontend `pluginRegistry` | In-memory, process-wide plugin block store; explicitly documented in its own source comment as "the single seam" for backend persistence | **MODIFIED (additive)** — gains a `hydrate()` method; public API (`usePlugins`, `getPlugin`) unchanged |
| Frontend `sandbox.ts` | Hardened Web Worker execution of untrusted plugin `logic.source` (no DOM/network/storage) | **UNCHANGED** — this is the load-bearing constraint for durable actions (see Pattern 1) |

## Recommended Backend Structure (new/modified only)

```
apps/api/src/domains/
├── actions/                          # NEW
│   ├── actions.controller.ts         # POST /actions/invoke
│   ├── actions.service.ts            # capability + schema gate, delegates to executors
│   ├── actions.repository.ts         # action_invocations / action_invocation_steps
│   ├── actions.routes.ts
│   ├── actions.types.ts              # ActionKind union, ActionInvocationRow
│   ├── executors/                    # one file per action kind (pure functions)
│   │   ├── notification-create.executor.ts
│   │   ├── record-update.executor.ts
│   │   ├── connector-invoke.executor.ts
│   │   └── workflow-run.executor.ts  # the ONE kind that creates a workflow_runs row
│   └── dto/invoke-action.dto.ts      # discriminated-union Zod schema keyed by kind
├── plugins/                           # NEW — do NOT call this "marketplace" (name taken)
│   ├── plugins.controller.ts
│   ├── plugins.service.ts            # install/uninstall/version-pin/publish/review
│   ├── plugins.repository.ts
│   ├── plugins.routes.ts
│   ├── plugins.types.ts
│   └── dto/{save-plugin,install-plugin,publish-plugin,review-plugin}.dto.ts
├── connectors/                        # NEW
│   ├── connectors.controller.ts
│   ├── connectors.service.ts          # connect/health-check/enable-disable
│   ├── connectors.repository.ts
│   ├── connectors.routes.ts           # includes the generalized inbound webhook edge
│   ├── connectors.types.ts
│   ├── oauth2.ts                      # extracted generic OAuth2 helper (from outlook.service.ts)
│   └── dto/{connect-connector,update-connection}.dto.ts
├── workflows/                         # MODIFIED
│   └── workflows.service.ts           # manualRun's inline node-execution replaced by
│                                       # actionsService.execute(node.kind, node.config, ctx)
├── outlook/                            # MODIFIED
│   └── outlook.service.ts             # OAuth2 plumbing thinned to a connectors/oauth2.ts config
└── integrations/                       # MODIFIED (shrinks)
    ├── integrations.service.ts         # api_credentials + telematics stubs retired
    └── webhook.service.ts              # signature-verification helpers move to connectors domain
```

### Structure Rationale

- **`actions/` is new and sits *underneath* `workflows/`, not beside it as a peer orchestrator.** `workflows` owns *graphs* (trigger → action nodes, publish state, run history for saved automations). `actions` owns *what a single action node is actually allowed to do* — the same relationship `manifest.ts`'s `FieldSpec`/`UiNode` vocabularies have to plugins: a fixed, Vectra-owned vocabulary that untrusted or semi-trusted callers (a mini program button, a future workflow trigger) can invoke but never extend. Concretely: `workflows.service.ts`'s `manualRun` today inlines a single `notificationsService.create(...)` call for its one supported node kind — that inline call is exactly what should become the first `actions/executors/notification-create.executor.ts`, called from both `workflows` (for saved automations) and `actions` (for mini-program ad hoc invocations). This is a refactor of ~15 lines, not a rewrite.
- **`plugins/` cannot be named `marketplace`.** A `marketplace` domain already exists (`apps/api/src/domains/marketplace/`) and owns the LTL freight `Shipment`/`Capacity` marketplace (`marketplace.types.ts`, `marketplace.service.ts`) — completely unrelated to plugin distribution. Reusing the name would either collide or force an awkward rename of shipped freight-marketplace code. `plugins` (or `plugin-catalog`) is the correct name; the review/publish-gate flow lives inside this same domain rather than a separate one, because install rows, version rows, and publish-request rows all reference the same `plugin_versions` table and are naturally one bounded context.
- **`connectors/` absorbs and retires two existing, mutually-unaware credential tables.** Prior architecture research already committed to this repo (`docs/specs/modules/external-systems.md`, `docs/specs/modules/oauth-connections.md`) documented that `integration_credentials` (used by `outlook.repository.ts` and `fleet/telematics.service.ts`) and `api_credentials` (used by `integrations.service.ts`) both claim to track "is this company connected to Samsara/Geotab" and never read or write each other — a real, previously-flagged bug (a company connected through one path shows disconnected in the other). v7's connector migration is the natural, already-recommended moment to fix this: rename/extend `integration_credentials` → `connections` in the new numbered migration, backfill `api_credentials` rows into it, and repoint `fleet/telematics.service.ts::connectedProvider()` at the unified table. That same prior research also flagged that `integration_credentials` itself lives in `database/extensions.sql`, outside the numbered `database/migrations/*.sql` sequence the migration runner scans — the v7 connector migration should fold it into the numbered sequence at the same time, not leave that gap for later.

## Architectural Patterns

### Pattern 1: Sandbox stays pure; the runtime (not the plugin) makes the durable call

**What:** `sandbox.ts`'s Web Worker explicitly nukes `fetch`/`XMLHttpRequest`/`WebSocket`/etc. — a plugin's `logic.source` **cannot** call the backend even if you wanted it to. Durable action invocation must therefore happen in the trusted runtime (`runtime.tsx`, main thread), *after* the sandboxed transform/action call returns, not inside it.

**When to use:** Any mini-program action node that needs to reach the backend (create a notification, update a record, invoke a connector, run a saved workflow).

**Trade-offs:** Keeps the hardened sandbox model completely unchanged (no new escape surface to audit) at the cost of a slightly split execution shape: a manifest's `logic.action` runs in-sandbox for *pure* row/var transforms, while a *separate*, explicit `durableAction` binding on the manifest (new, additive field) declares which backend action kind + config mapping to invoke. The runtime calls the sandbox first (compute `rows`/`vars`), then — only if `durableAction` is present — calls `POST /actions/invoke` with the mapped config. This is additive to `PluginBlockManifest`, not a breaking change to `PluginLogic`.

**Example:**
```typescript
// manifest.ts — additive field, does not change the existing PluginLogic shape
export interface PluginBlockManifest {
  // ...existing fields unchanged...
  /** Optional: what real backend action this block's button triggers, run
   *  by the TRUSTED runtime after the sandbox call returns — never inside it. */
  durableAction?: {
    kind: string; // one of the actions domain's fixed ActionKind union
    configFrom: Record<string, string>; // maps sandbox vars/config -> action config keys
  };
}
```

### Pattern 2: Durable action invocation reuses `event_outbox` + a workflow-run-shaped log, never a bespoke queue

**What:** `POST /actions/invoke` runs inside one DB transaction, mirroring `workflowsService.manualRun`'s exact shape: insert an `action_invocations` row (idempotent on `(tenant_id, source_id, idempotency_key)`, same pattern as `workflow_runs_tenant_workflow_idempotency_uniq`), call `insertDurableEvent(client, ...)` for audit/replay, execute the looked-up executor synchronously, insert a step row, mark the invocation succeeded/failed, commit. No new async job type, no bespoke retry loop — the durability guarantee comes from the DB row + outbox audit trail, exactly as the shipped Workflow MVP already does.

**When to use:** Every mini-program-triggered backend mutation. Two sub-cases share one gate:
1. **Simple action** (`action.notification.create`, `action.record.update`, `action.connector.invoke`) → writes to the new `action_invocations`/`action_invocation_steps` tables.
2. **"Run this saved workflow" action** (`action.workflow.run`) → its executor is the only one that calls into `workflowsService` to create a real `workflow_runs` row, reusing `createOrFindManualRun`'s idempotency. This is the literal mini-program → `workflow_run` path the milestone requires, and it is a thin executor, not a parallel run-orchestration system.

**Trade-offs:** Two run-log tables (`action_invocations` for ad hoc/plugin-triggered actions, `workflow_runs` for saved, user-authored automations) instead of one. This is deliberate: `workflow_runs.workflow_id` is `NOT NULL` and FKs to a user-saved `workflows` row — widening it to nullable to represent "no saved workflow, just a bare action" would blur a table with existing tests and shipped semantics. A sibling table with the same proven shape (idempotency key, status enum, step log) is safer than an ALTER on a v5-shipped, tested table.

### Pattern 3: One event-name → handler map, not one hardcoded `if`

**What:** `core/events/outbox.ts::publishDurableEvent` currently has exactly one hardcoded branch (`if (event.event_name === 'records.collection.created')`). v7 adds at least two more event names that need side effects on publish (`action.invoked` for audit, `connector.connection.changed` for cache invalidation / health-status broadcast). Before adding a third `if`, extract a small `Record<string, (client, event) => Promise<void>>` handler map.

**When to use:** Any time a new domain needs to react to a durable event being published, going forward — not just for v7.

**Trade-offs:** ~20 lines of refactor now, prevents `publishDurableEvent` from becoming an unreadable if/else chain as the Automation/Integration Engines grow. Low risk: it's a pure internal refactor of a function with existing unit tests (`outbox.test.ts`).

## Data Flow

### Key Flow 1: Mini program invokes a durable action → optional `workflow_run`

```
[Player button click, runtime.tsx]
    │ 1. runInSandbox(source, {rows, config, vars, actionId})  — pure, no network
    ▼
[sandbox.ts Web Worker] → returns {rows?, vars?}
    │ 2. if manifest.durableAction present:
    ▼
[lib/api/actions.api.ts] apiFetch POST /api/v1/actions/invoke
    { kind, config: mapped-from-vars, idempotencyKey, correlationId }
    │
    ▼
[actions.routes.ts] authenticateToken → requireCapability('action.invoke')
    │
    ▼
[actions.controller.ts] → actions.service.invoke(ctx, body)
    │ 3. Zod-parse body against the per-kind discriminated union
    │ 4. capability check specific to this kind (e.g. connector-invoke needs
    │    integration.admin; workflow-run needs workflow.run)
    │ 5. BEGIN
    │    insertDurableEvent(client, {eventName:'action.invoked', ...})
    │    insert action_invocations (status='running')
    │    executor = actionExecutors[kind]
    │    result = await executor(config, ctx, client)
    │      └─ IF kind === 'action.workflow.run':
    │            workflowsService equivalent of manualRun(ctx, workflowId)
    │            → creates workflow_runs + workflow_run_steps row (real, durable)
    │    insert action_invocation_steps (status from result)
    │    update action_invocations (status=succeeded|failed)
    │ 6. COMMIT
    ▼
[Response] { invocation, steps } → runtime merges any returned vars into player state
```

### Key Flow 2: Frontend `pluginRegistry` hydration from backend

```
[Workspace shell mounts, company context resolved]
    ▼
useQuery(['plugins','installed'], () => pluginsApi.listInstalled())
    │  GET /api/v1/plugins/installed  (company-scoped: builtin + company + ai-drafted + marketplace-installed)
    ▼
onSuccess → pluginRegistry.hydrate(manifests)   // NEW method: clear, registerUnsafe each
                                                 // (validateManifest still runs — never trust the wire)
    ▼
usePlugins() consumers (builder palette, DynamicBlockView/Settings, generator.ts) re-render
    — EXAMPLE_PLUGINS (builtin) remain always-seeded first, so palette never regresses
      to empty if the fetch is loading or fails (same explicit-fallback philosophy as
      core/capabilities's resolveCapabilityMode)
```

### Key Flow 3: Outlook migrates onto the connector lifecycle

```
[Before] outlook.service.ts owns its own OAuth2 flow end-to-end, writes directly to
         integration_credentials (provider_id='outlook'), fleet/telematics.service.ts
         and integrations.service.ts each independently check a DIFFERENT table.

[After]  connectors/oauth2.ts holds the generic authorize/callback/refresh mechanics,
         parameterised by a per-provider config. outlook.service.ts becomes a thin
         provider config + Graph-specific adapters (fetch calendar, send mail, fetch
         profile) on top of it. connector_definitions row: id='outlook', category='email'.
         Credentials land in `connections` (renamed from integration_credentials).
         fleet/telematics.service.ts and any future connector both read the SAME table
         — the two-tables bug the prior research flagged is closed as a side effect.
```

## Scaling Considerations

| Scale | Adjustments |
|-------|-------------|
| Current (single-tenant-at-a-time load, low plugin/action volume) | Synchronous transaction-per-invoke (Pattern 2) is fine — matches the existing Workflow MVP's synchronous `manualRun` shape. No new worker needed. |
| Higher action-invocation volume (many mini programs firing actions per minute) | The event_outbox dispatcher already polls every 30s via BullMQ (`eventOutbox.worker.ts`) — if action invocation needs to become async (e.g. slow connector calls), add a SECOND BullMQ queue for action execution rather than growing the outbox poll loop's per-event work, keeping the outbox purely a durability/audit log. |
| Connector count growth (many providers beyond Outlook/Samsara/Geotab) | `connector_definitions` + `connections` already generalize this — the bottleneck becomes writing enough real provider adapters, not schema. Each new adapter is a thin file behind the shared `oauth2.ts`/webhook-verification helpers, same shape as the already-documented Gmail extraction recommendation. |
| Marketplace plugin count growth | `plugin_versions` is append-only per plugin id; a `GROUP BY plugin_id ORDER BY created_at DESC LIMIT 1` (or an `is_latest` flag maintained on write) keeps "current version" lookups cheap without a separate materialized view until listing volume is much larger than any near-term projection. |

## Anti-Patterns

### Anti-Pattern 1: Naming the new plugin/marketplace domain `marketplace`

**What people do:** Assume "marketplace" is the obvious domain name for "plugin marketplace."
**Why it's wrong:** `apps/api/src/domains/marketplace/` already exists and owns the LTL freight load/capacity marketplace (`Shipment`, `Capacity`, `marketplace.service.ts`). Reusing the name either collides outright or forces a confusing rename of shipped, unrelated freight code mid-milestone.
**Instead:** Name the new domain `plugins` (registry + install + publish/review all in one bounded context, since they share `plugin_versions`).

### Anti-Pattern 2: Letting plugin `logic.source` make the durable call directly

**What people do:** Assume "durable action" means teaching the sandbox to `fetch()` the backend.
**Why it's wrong:** `sandbox.ts` deliberately strips `fetch`/`XMLHttpRequest`/`WebSocket`/etc. at the Worker-global-prototype level specifically so untrusted plugin code can never reach the network. Punching a hole in that for "just this one case" reopens the exact exfiltration/escape risk the sandbox was built to close, for every plugin, including third-party marketplace ones.
**Instead:** The sandboxed call stays pure (rows/vars in, rows/vars out). The trusted runtime, on the main thread, makes the actual `/actions/invoke` call after the sandbox returns, using an explicit `durableAction` manifest field the sandbox never sees (Pattern 1).

### Anti-Pattern 3: Adding a third credential table for connectors

**What people do:** Add a fresh `connector_credentials` table for the new lifecycle, leaving `integration_credentials` and `api_credentials` both in place "to avoid touching legacy code."
**Why it's wrong:** This is the exact mistake already made once (two tables, mutually unaware, tracking the same "is this company connected to Samsara/Geotab" fact) — prior research (`docs/specs/modules/external-systems.md` §1) explicitly calls this the highest-priority reconciliation item, recommending against a third table for the next integration before the first two are resolved.
**Instead:** Rename/extend `integration_credentials` → `connections` in the new migration; migrate `api_credentials` rows into it; retire `api_credentials` entirely as part of the v7 connector work, not after it.

### Anti-Pattern 4: Treating the marketplace review gate as just another `requireCapability` check

**What people do:** Assume the publish/review gate can be enforced the same way every other v7 capability is — via `assertCapability(ctx, 'plugin.review')` against the requester's own company.
**Why it's wrong:** Every existing capability in `core/capabilities/index.ts` is scoped to the requester's OWN `ctx.companyId` (`isWorkspaceAdmin` checks roles within that tenant). Reviewing a plugin submitted by a *different* company is a cross-tenant action — there is no cross-tenant "platform admin" concept anywhere in the current auth model (`RequestUser.role` is per-company; no `is_platform_admin` flag, no reviewer role exists today — confirmed by grep across `core/auth`).
**Instead:** Treat the review gate as a genuinely new, narrow surface: either an env-configured allow-list of reviewer user IDs/emails (consistent with the codebase's existing "feature gated by env var, demo-mode fallback otherwise" philosophy — e.g. `MS_CLIENT_ID` for Outlook) checked by a new `requirePlatformReviewer` middleware that does NOT go through `RequestContext.companyId`, or a new `is_platform_admin` boolean column on `users` if a real reviewer team is expected. Do not force this into the existing per-tenant capability function.

## Integration Points

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Mini Program runtime (frontend) ↔ `actions` domain | HTTP (`POST /actions/invoke`), JWT-authenticated, capability-gated per action kind | Sandbox never talks to this directly (Pattern 1) |
| `actions` ↔ `workflows` | Direct in-process call (`workflows.service` imports the same executor functions `actions` exposes; `action.workflow.run` executor calls into `workflowsService`) | One capability/idempotency model, per the existing v5 workstream coordination rule: "Event/outbox, workflow, and integration work must share one capability and idempotency model; no parallel action systems." |
| `actions`/`workflows` ↔ `core/events/outbox` | Direct call (`insertDurableEvent` inside the same transaction) | Same pattern as `folders`/`records`/`workflows` today — no new event mechanism |
| Frontend `pluginRegistry` ↔ `plugins` domain | React Query (`GET /plugins/installed`, `POST /plugins/:id/install`) | `hydrate()` is additive; `validateManifest` still runs client-side on every hydrate, regardless of source, since backend persistence is not itself a trust boundary |
| `plugins` (AI-authored draft) ↔ `ai` domain | `plugins.service` calls the AI generator's config-parsing path server-side (mirror of `generator.ts`'s `parseGeneratedConfig` trust-rebuild pattern) before inserting an `origin='ai'` version, company-scoped and unpublished by default | Matches the milestone's explicit constraint: AI-authored manifests are installed local/unpublished, never auto-submitted to the marketplace |
| `outlook`/`connectors` ↔ `fleet.telematics.service.ts` | Both read the same `connections` table post-migration | Closes the previously-documented two-table disconnect bug |
| `connectors` webhook edge ↔ Samsara/Geotab | Same HMAC/token verification as today (`verifyTrustedPublicRequest`), generalized to look up the connector's verification strategy instead of a hardcoded provider switch | Reuses `webhook.service.ts` logic, does not reimplement it |

### External Services (unchanged by v7, for context)

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Microsoft Graph (Outlook) | OAuth2 authorization-code + refresh, demo-mode fallback when unconfigured | Reference implementation for the new `connectors/oauth2.ts` extraction |
| Samsara / Geotab | Inbound HMAC/token-verified webhooks + stub outbound location fetch | Payload processing remains a stub (already flagged in prior research); v7 only needs the lifecycle wrapper, not fixing the stub |

## Suggested Build Order

Ordered strictly by dependency — enforcement before marketplace publish gate, foundation before migration, per the quality gate for this research.

1. **`actions` domain foundation** — migration adding `action_invocations`/`action_invocation_steps`; `actions` domain skeleton (controller/service/repository/routes/types + dto) with the fixed `ActionKind` union and per-kind Zod schemas; extend `CapabilityName` with `action.invoke`; refactor `workflows.service.ts::manualRun`'s inline notification call into the first shared executor (`notification-create.executor.ts`), consumed by both `workflows` and `actions`. This is the "prerequisite that unblocks cross-company publishing" the milestone names explicitly — nothing plugin- or marketplace-facing should start before this lands.
2. **Mini program → durable action wiring** — additive `durableAction` field on `PluginBlockManifest`; runtime.tsx calls `/actions/invoke` after the sandbox call; `action.workflow.run` executor proves the mini-program → `workflow_run` path end to end. Validates the actions foundation against a real caller before building persistence/marketplace on top of it.
3. **Backend plugin registry** — migration adding `plugins`/`plugin_versions`/`plugin_installs`; `plugins` domain (install/uninstall/version-pin, company-scoped); frontend `pluginRegistry.hydrate()` + `usePlugins()`/`generator.ts` wiring to the new endpoint. Builds on step 1's capability model (reuse or extend as needed) but has no dependency on step 4.
4. **AI-authored draft plugins** — `plugins.service` AI-draft endpoint (server-side manifest validation, `origin='ai'`, company-scoped, unpublished by default). Depends on step 3's persistence existing; independent of the marketplace/review gate.
5. **Marketplace publish + review gate** — `plugin_publish_requests` table/flow; the new cross-tenant reviewer surface (Anti-Pattern 4). Deliberately last among the plugin-side work — this is the "gated by an approval/curation review gate" cross-company publishing the milestone explicitly blocks until actions/capabilities are enforced (step 1).
6. **Connector registry foundation** — new migration: `connector_definitions`, rename/extend `integration_credentials` → `connections`, `connection_logs`; `connectors` domain skeleton; fold the legacy `extensions.sql`-defined table into the numbered migration sequence at the same time. Independent of steps 1–5; can run in parallel once step 1's capability reuse (`integration.admin`, already existing) is confirmed.
7. **Outlook migration onto the connector lifecycle** — extract `connectors/oauth2.ts` from `outlook.service.ts`; repoint `outlook` domain at `connections`; repoint `fleet/telematics.service.ts` at the same table, closing the two-table bug. Depends on step 6.
8. **Webhooks migration + retire `integrations` legacy paths** — move `webhook.service.ts` verification helpers under `connectors`; migrate `api_credentials` rows into `connections`; retire `integrations.service.ts`'s telematics stubs and the old table. Depends on step 6; can run alongside step 7.
9. **One new connector, end to end** — build the "proof" connector (Gmail is the best-documented candidate, since a prior research pass already scoped its OAuth2/API-shape differences from Outlook in detail) fully on the new lifecycle, exercising catalog, connect, health, enable/disable, and logs. Depends on steps 6–7 (needs the generic OAuth helper proven by Outlook first).

## Sources

- Direct repository reads (HIGH confidence, verified 2026-07-20): `database/migrations/026_event_outbox.sql`, `027_workflows.sql`; `apps/api/src/core/events/outbox.ts`, `apps/api/src/core/capabilities/index.ts`, `apps/api/src/core/auth/request-context.ts`, `apps/api/src/core/auth/middleware.ts`; `apps/api/src/domains/{workflows,folders,integrations,outlook,marketplace}/*`; `apps/api/src/workers/eventOutbox.worker.ts`; `apps/workspaces/src/lib/miniProgram/{registry.tsx,runtime.tsx,generator.ts}`, `apps/workspaces/src/lib/miniProgram/plugins/{manifest,registry,sandbox}.ts`; `database/extensions.sql`.
- Prior internal architecture research already committed to this repo (HIGH confidence — an earlier, independently-verified audit pass): `docs/specs/modules/external-systems.md` (two-credential-table bug, EDI/ERP greenfield status, internal API key verification gap), `docs/specs/modules/oauth-connections.md` (Outlook as reference OAuth2 implementation, Gmail extraction recommendation, `extensions.sql` migration-runner gap).
- `.planning/PROJECT.md` (Current Milestone, Five Engines, Platform Vision & Architecture, AI Constraint) and `.planning/AGENT-WORKSTREAMS.md` (v5-era coordination rule: "no parallel action systems").

---
*Architecture research for: Vectra Platform v7.0 Mini Program v3 & Connector Lifecycle*
*Researched: 2026-07-20*
