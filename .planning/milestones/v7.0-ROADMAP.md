# Roadmap: Vectra

## Milestones

- ✅ **v1.0 CRM Rework** — Phases 1-6 (shipped 2026-07-06) — [archive](milestones/v1.0-ROADMAP.md)
- ✅ **v2.0 Workspace Engine — Engine Unification** — Phases 7-13 (shipped 2026-07-12) — [archive](milestones/v2.0-ROADMAP.md)
- ✅ **v3.0 On-Premise GA** — Phases 14-20 (shipped 2026-07-13) — [archive](milestones/v3.0-ROADMAP.md)
- ✅ **v4.0 Workspace Records & Views** — Phases 21-26 (shipped 2026-07-15) — [archive](milestones/v4.0-ROADMAP.md)
- ✅ **v5.0 Platform Foundation & Durable Execution** — Phases 27-30 (shipped 2026-07-15) — [archive](milestones/v5.0-ROADMAP.md)
- ✅ **v6.0 Unified Workspace Hierarchy** — Phases 31-34 (shipped 2026-07-20) — [archive](milestones/v6.0-ROADMAP.md)
- 🚧 **v7.0 Mini Program v3 & Connector Lifecycle** — Phases 35-42 (in progress)

## Phases

<details>
<summary>✅ v1.0 CRM Rework (Phases 1-6) — SHIPPED 2026-07-06</summary>

Full detail: [milestones/v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md)

</details>

<details>
<summary>✅ v2.0 Workspace Engine — Engine Unification (Phases 7-13) — SHIPPED 2026-07-12</summary>

Full detail: [milestones/v2.0-ROADMAP.md](milestones/v2.0-ROADMAP.md)
Milestone audit: [milestones/v2.0-MILESTONE-AUDIT.md](milestones/v2.0-MILESTONE-AUDIT.md)

</details>

<details>
<summary>✅ v3.0 On-Premise GA (Phases 14-20) — SHIPPED 2026-07-13</summary>

Full detail: [milestones/v3.0-ROADMAP.md](milestones/v3.0-ROADMAP.md)
Milestone audit: [milestones/v3.0-MILESTONE-AUDIT.md](milestones/v3.0-MILESTONE-AUDIT.md)

</details>

<details>
<summary>✅ v4.0 Workspace Records & Views (Phases 21-26) — SHIPPED 2026-07-15</summary>

Full detail: [milestones/v4.0-ROADMAP.md](milestones/v4.0-ROADMAP.md)
Requirements archive: [milestones/v4.0-REQUIREMENTS.md](milestones/v4.0-REQUIREMENTS.md)
Milestone audit: [milestones/v4.0-MILESTONE-AUDIT.md](milestones/v4.0-MILESTONE-AUDIT.md)

</details>

<details>
<summary>✅ v5.0 Platform Foundation & Durable Execution (Phases 27-30) — SHIPPED 2026-07-15</summary>

- [x] Phase 27: Baseline Truth & Roadmap Reconciliation (1/1 plans)
- [x] Phase 28: Security, Tenancy & Capabilities Foundation (4/4 plans)
- [x] Phase 29: Event Spine & Durable Outbox (2/2 plans)
- [x] Phase 30: Workflow MVP Persistence & Manual Trigger (1/1 plans)

Full detail: [milestones/v5.0-ROADMAP.md](milestones/v5.0-ROADMAP.md)
Requirements archive: [milestones/v5.0-REQUIREMENTS.md](milestones/v5.0-REQUIREMENTS.md)
Milestone audit: [milestones/v5.0-MILESTONE-AUDIT.md](milestones/v5.0-MILESTONE-AUDIT.md)

</details>

<details>
<summary>✅ v6.0 Unified Workspace Hierarchy (Phases 31-34) — SHIPPED 2026-07-20</summary>

- [x] Phase 31: Data Model + Modernize Folders Domain (6/6 plans)
- [x] Phase 32: Aggregated Tree Read API + Reorder/Move Endpoints (5/5 plans)
- [x] Phase 33: Tree-Based Sidebar UI (Read + Navigate) (4/4 plans)
- [x] Phase 34: Drag-to-Reorder/Reparent + Create/Rename/Archive Flows (6/6 plans)

Full detail: [milestones/v6.0-ROADMAP.md](milestones/v6.0-ROADMAP.md)
Requirements archive: [milestones/v6.0-REQUIREMENTS.md](milestones/v6.0-REQUIREMENTS.md)
Milestone audit: [milestones/v6.0-MILESTONE-AUDIT.md](milestones/v6.0-MILESTONE-AUDIT.md)

</details>

### 🚧 v7.0 Mini Program v3 & Connector Lifecycle (In Progress)

**Milestone Goal:** Make mini programs first-class extensible tools — durable, persisted, installable, and publishable — and mature the Integration Engine from hardcoded Outlook/webhooks into a generic connector lifecycle.

- [x] **Phase 35: Action & Capability Foundation** - Fills the empty `actions` domain with a fixed action catalog, per-install capability grants, durable execution, and audit logging — the universal prerequisite. (completed 2026-07-21)
- [x] **Phase 36: Mini Program to Durable Action Wiring** - Mini programs invoke real durable actions/workflows through the trusted runtime, proving the actions foundation against a real caller. (completed 2026-07-22)
- [x] **Phase 37: Backend Plugin Registry & Install** - Backend-persisted, versioned, company-scoped plugin registry replaces the in-memory frontend seam. (completed 2026-07-26)
- [x] **Phase 38: AI-Authored Draft Plugins** - AI authors new plugin manifests within the fixed vocabulary, installed company-local/unpublished with human capability consent. (completed 2026-07-26)
- [x] **Phase 39: Marketplace Publish & Review Gate** - Cross-company plugin publishing gated by explicit per-version human review, with on-prem catalog sync. (10 plans across 7 waves)
 (completed 2026-07-27)
- [x] **Phase 40: Connector Registry Foundation** - Generic connector catalog + per-tenant connection lifecycle (auth/health/enable-disable/logs), reusing the existing secret envelope.
 (completed 2026-07-28)
- [x] **Phase 41: Outlook + Webhooks Migration** - Retires the two hardcoded integration paths onto the generic connector lifecycle, closing the cross-tenant webhook-secret gap. (10 plans across 3 waves) (gaps found 2026-07-29 - see 41-VERIFICATION.md; gap-closure plans 41-08/09/10 created 2026-07-29) (completed 2026-07-30)
- [x] **Phase 42: Gmail Connector, End to End** - A new connector built entirely on the finished generic lifecycle, proving the seam. (completed 2026-08-12)

## Phase Details

### Phase 35: Action & Capability Foundation

**Goal**: A fixed, versioned, capability-gated action catalog exists in the previously-empty `actions` domain so every other v7 category (plugin install grants, marketplace review, connector-declared capabilities) has something concrete to gate against.
**Depends on**: Nothing new — builds directly on the already-shipped v5 `event_outbox`/`workflows` spine.
**Requirements**: ACT-01, ACT-02, ACT-03, ACT-04
**Success Criteria** (what must be TRUE):

  1. Every action kind is registered in a fixed, versioned catalog with a per-kind Zod input/output schema, and invoking an undeclared action kind is rejected — untrusted callers can invoke actions but never extend the vocabulary.
  2. Invoking a registered action without a per-caller/per-install capability grant is rejected, even for an otherwise-authenticated company user — there is no ambient/global "any authenticated user can call any action" authority.
  3. Every action invocation produces a durable `action_invocation` row plus step-log rows, routed through the existing `event_outbox`/`workflows` spine — no bespoke synchronous direct-call path exists.
  4. Every action invocation appears in an audit log capturing trigger source, action id, caller, status, and redacted inputs/outputs.

**Plans**: 6 plans across 4 waves

Plans:
**Wave 1**

- [x] 35-01-PLAN.md — Contracts: 030_actions.sql migration, actions.types.ts (ActionKind vocabulary), dto/actions.dto.ts (per-kind Zod schemas)
- [x] 35-02-PLAN.md — Prerequisite refactors: outbox.ts name-to-handler registry, 'action.invoke' CapabilityName

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 35-03-PLAN.md — actions.repository.ts: idempotent insert-or-find, step log, grant CRUD
- [x] 35-04-PLAN.md — actions.handlers.ts: extracted shared notification executor + ACTION_HANDLERS registry (action.workflow.run real handler, 501 stubs)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 35-05-PLAN.md — actions.service.ts: invoke() (vocabulary + grant + idempotency + audit) and actions.redaction.ts

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 35-06-PLAN.md — actions.controller.ts/actions.routes.ts wiring + domain mount + D-04 manual end-to-end verification

### Phase 36: Mini Program to Durable Action Wiring

**Goal**: Mini programs can trigger real durable actions/workflows through the trusted runtime, proving the actions foundation against a real caller while the browser sandbox stays pure.
**Depends on**: Phase 35
**Requirements**: MPA-01, MPA-02
**Success Criteria** (what must be TRUE):

  1. A mini program manifest can declare an additive `durableAction` field, and interacting with its bound control causes the trusted main-thread runtime — never the sandbox — to call the real durable-action endpoint.
  2. The browser sandbox's output remains a plain data descriptor only; no plugin-authored code executes server-side.
  3. A mini-program-triggered action runs end-to-end into a real `workflow_run` row.
  4. Repeating the same UI interaction (e.g. a double-click) does not double-execute the action, because the idempotency key is scoped to the actual user interaction, not the workflow.

**Plans**: 3 plans across 3 waves

Plans:
**Wave 1**

- [x] 36-01-PLAN.md — Contracts: manifest.ts durableAction field + closed-vocabulary validation, actions.api.ts frontend client

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 36-02-PLAN.md — Runtime wiring: durableAction.ts pure functions, DynamicBlockView.tsx runAction() post-sandbox invoke call, "Run Workflow" builtin example plugin

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 36-03-PLAN.md — Manual setup (capability grants + active-workflow precondition) + end-to-end proof checkpoint

### Phase 37: Backend Plugin Registry & Install

**Goal**: Plugin manifests are backend-persisted, immutably versioned, and installable per company, replacing the in-memory frontend registry.
**Depends on**: Phase 35
**Requirements**: PLG-01, PLG-02, PLG-03, PLG-04, PLG-05
**Success Criteria** (what must be TRUE):

  1. The frontend plugin palette hydrates from a backend-persisted registry instead of the in-memory `EXAMPLE_PLUGINS` seed.
  2. Every published plugin version is stored as an immutable row keyed by `(publisher_company_id, id, version)`; "latest" is computed at read time and is never swapped in place.
  3. A company can install a specific plugin version pinned explicitly (no silent auto-update) and uninstall it.
  4. Installing a plugin requires confirming its declared capability grant, and upgrading to a version with a changed action set re-triggers that confirmation.
  5. Every plugin displays a visible origin label (`builtin`/`company`/`ai`/`marketplace`) wherever it appears, including the palette and install list.

**Plans**: 8 plans across 4 waves

Plans:
**Wave 1**

- [x] 37-01-PLAN.md — Schema & backend contracts: 031_plugins.sql migration (plugin_versions, plugin_installs, installed_action_grants extension, builtin seed + auto-install/auto-grant backfill), plugins.types.ts, dto/plugins.dto.ts

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 37-02-PLAN.md — plugins.repository.ts: version visibility/ordering queries, install lifecycle CRUD, tenant-scoped in-use scan, builtin self-heal
- [x] 37-03-PLAN.md — Cross-cutting actions grant threading: plugin_id on the invoke envelope, install-scoped grant resolution, Phase 36 caller regression re-verification
- [x] 37-06-PLAN.md — Frontend contracts: plugins.api.ts, actions.api.ts plugin_id field, registry.ts hydrate(), builtinSnapshot.ts rename, drift/origin Wave-0 tests

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 37-04-PLAN.md — plugins.service.ts: install()/upgrade() grant-confirmation + action-set-diff gate, uninstall() transactional in-use block, listInstalls() self-heal
- [x] 37-07-PLAN.md — Frontend player/builder wiring: RuntimeProvider hydration trigger, DynamicBlockView plugin_id threading, palette origin badge
- [x] 37-08-PLAN.md — Installed Plugins management UI: usePluginInstalls hooks, InstalledPluginsCard (uninstall in-use block, upgrade re-confirm dialog)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 37-05-PLAN.md — plugins.controller.ts/plugins.routes.ts wiring + domain mount + live end-to-end verification checkpoint

### Phase 38: AI-Authored Draft Plugins

**Goal**: AI can author new plugin manifests within the fixed vocabulary; they install company-local and unpublished by default with explicit human capability consent.
**Depends on**: Phase 37
**Requirements**: AIP-01, AIP-02, AIP-03
**Success Criteria** (what must be TRUE):

  1. An AI-generated manifest is validated through the exact same `validateManifest()` path as a human-authored one, with no AI-only bypass, and the AI can only reference actions already in the fixed catalog.
  2. An AI-authored plugin installs company-local and unpublished (`origin: 'ai'`) by default, and can be promoted into Phase 39's submission flow without going through a second gate.
  3. An AI-authored plugin starts with a minimal default capability (no side-effecting actions); a human must explicitly grant specific actions before it can invoke them, via the same consent affordance as any other install.

**Plans**: 7 plans across 4 waves

Plans:
**Wave 1**

- [x] 38-01-PLAN.md — Backend authoring contracts: AuthorPluginSchema DTO + plugins.repository.ts::insertVersion()
- [x] 38-03-PLAN.md — Frontend contracts: plugins.api.ts author()/grantCapabilities() (+ Phase 37 response-shape fix), usePluginInstalls hooks, idSuffix.ts (D-13)
- [x] 38-04-PLAN.md — Frontend AI generation pure functions: aiGenerator.ts (system prompt builder + tolerant response parser)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 38-02-PLAN.md — plugins.service.ts authorAndInstall()/grantCapabilities() (D-09 AI-origin grant exception) + controller/routes wiring

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 38-05-PLAN.md — AiPluginAuthoring.tsx generate/preview/edit-id/save modal + MiniProgramBuilder.tsx palette entry point (D-01)
- [x] 38-06-PLAN.md — grantEligibility.ts + InstalledPluginsCard.tsx Grant-capabilities affordance (D-10)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 38-07-PLAN.md — Live end-to-end verification checkpoint

### Phase 39: Marketplace Publish & Review Gate

**Goal**: Cross-company plugin publishing is gated by explicit, per-version human review, with on-prem participating via catalog sync rather than assumed live network reach.
**Depends on**: Phase 37 (independent of Phase 38 — AI authoring does not require the marketplace gate)
**Requirements**: MKT-01, MKT-02, MKT-03, MKT-04, MKT-05
**Success Criteria** (what must be TRUE):

  1. Publishing a plugin version across companies requires an explicit submission flow (`draft → submitted → approved/rejected → published`) — it never happens automatically on save.
  2. The first cross-company publish of any plugin version is blocked until an env-configured allow-listed reviewer approves it; only a patch release that doesn't change the declared action set may pass through automated structural re-review alone.
  3. Every cross-company catalog read goes through one centralized `approved + published` query, proven by a tenant-isolation test showing the catalog is cross-company-visible while installs and review records are never cross-tenant-readable.
  4. A reviewer can reject or revoke/un-publish a version after the fact, and companies that already installed a revoked version see a visible flag rather than a silent uninstall.
  5. An on-prem/air-gapped deployment participates in the marketplace via catalog sync/export-import, gated explicitly by `deploymentCapabilities` — never assumed to have live cloud reach.

**Plans**: 10 plans across 7 waves

Plans:
**Wave 1**

- [x] 39-01-PLAN.md — Contracts: 032_plugin_marketplace_review.sql migration, plugins.types.ts/dto/plugins.dto.ts review-state fields, DeploymentCapabilities.allowsCatalogImport
- [x] 39-02-PLAN.md — core/auth/marketplaceReviewer.ts: DB-resolved email allow-list reviewer check

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 39-03-PLAN.md — plugins.repository.ts: centralized plugin_versions_visible() reads, review-state writes, listPublishedCatalog, export/import
- [x] 39-04-PLAN.md — plugins.marketplace.integration.test.ts: MKT-03 real-DB tenant-isolation proof

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 39-05-PLAN.md — plugins.service.ts: submitForReview (patch auto-approval), approve/reject/revoke, listReviewQueue/listPublishedCatalog, exportCatalog/importCatalog

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 39-06-PLAN.md — plugins.controller.ts/plugins.routes.ts: 9 new endpoints, requireOnPremImport middleware, T-37-14 route ordering

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 39-07-PLAN.md — Frontend contracts: plugins.api.ts + usePluginInstalls.ts/usePluginReview.ts hooks

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 39-08-PLAN.md — InstalledPluginsCard.tsx: submit action, status badge, revocation badge, last-synced timestamp
- [x] 39-09-PLAN.md — MarketplaceReviewQueue.tsx + /plugins/review page: reviewer queue, approve/reject/revoke UI

**Wave 7** *(blocked on Wave 6 completion)*

- [x] 39-10-PLAN.md — Live end-to-end verification checkpoint

### Phase 40: Connector Registry Foundation

**Goal**: A generic, tenant-scoped connector catalog and connection lifecycle exists, reusing the existing `secretBox` envelope and the Phase 35 capability model.
**Depends on**: Phase 35
**Requirements**: CONN-01, CONN-02, CONN-03, CONN-04, CONN-05, CONN-06
**Success Criteria** (what must be TRUE):

  1. A company can create a per-tenant connection to a cataloged connector, with credentials stored via the existing `secretBox` AES-256-GCM envelope (with a reserved `key_id`/`key_version` field for future rotation).
  2. A company can enable/disable a connection without losing its stored credentials.
  3. Each connection shows a health/status indicator, supports an on-demand "test connection" action, and is checked by a jittered, lock-safe scheduled background health check with no thundering-herd behavior.
  4. Each connection has a visible run/attempt log reusing the shipped `workflow_run`/step-log shape.
  5. An OAuth2 connection's token refreshes transparently in the background, guarded against refresh races; the user is only prompted to re-auth when the refresh itself fails.
  6. A connector declares which actions it can perform using the same capability model plugin installs use — one shared security model, not a parallel one.

**Plans**: 8 plans across 7 waves

Plans:
**Wave 1**

- [x] 40-01-PLAN.md — Contracts: 033_connector_registry.sql migration (connector_definitions/connections/connection_logs + Test Connector seed), connectors.types.ts, secretBox.ts key_id/key_version reservation

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 40-02-PLAN.md — dto/connectors.dto.ts + connectors.repository.ts (catalog reads, tenant-scoped connection CRUD, claim-with-lock for health-check/refresh, connection_logs)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 40-03-PLAN.md — connectors.service.ts (connect/disconnect/toggle/testConnection/lock-guarded refresh/health-check sweep/invokeConnectorAction) + actions.handlers.ts action.connector.invoke wiring

**Wave 4** *(blocked on Wave 3 completion — 40-04 and 40-05 run in parallel)*

- [x] 40-04-PLAN.md — connectors.controller.ts/connectors.routes.ts + domains/index.ts mount
- [x] 40-05-PLAN.md — connectorHealthCheck.worker.ts + server.ts bootstrap registration

**Wave 5** *(blocked on Wave 4 completion)*

- [x] 40-06-PLAN.md — Frontend contracts: connectors.api.ts, useConnectors.ts hooks

**Wave 6** *(blocked on Wave 5 completion)*

- [x] 40-07-PLAN.md — ConnectorCard.tsx (4 status states, enable/disable toggle, test-connection, inline run log) + integrations/page.tsx wiring

**Wave 7** *(blocked on Wave 6 completion)*

- [x] 40-08-PLAN.md — Live end-to-end verification checkpoint

### Phase 41: Outlook + Webhooks Migration

**Goal**: The two existing hardcoded integration paths are retired onto the generic connector lifecycle, with no parallel path and no cross-tenant webhook-spoofing risk.
**Depends on**: Phase 40
**Requirements**: CMIG-01, CMIG-02, CMIG-03
**Success Criteria** (what must be TRUE):

  1. Outlook operates entirely through the connector lifecycle, with its OAuth2 mechanics extracted into a shared `connectors/oauth2.ts` helper and its domain repointed at the generic `connections` table.
  2. Inbound webhooks use a per-connection encrypted secret generated at connect time, replacing the global per-provider-type secret; a negative test proves company A's webhook secret cannot authenticate company B's traffic.
  3. The legacy `integration_credentials` and `api_credentials` tables are reconciled into `connections` via a numbered migration and retired with no parallel path, and `fleet/telematics` reads from the reconciled table.

**Plans**: 10 plans across 3 waves (7 original + 3 gap-closure)

Plans:
**Wave 1**

- [x] 41-01-PLAN.md — 034_connector_reconciliation.sql migration: api_credentials schema formalization, connections.last_sync_at column, outlook/samsara/geotab catalog seed, opaque credential reconciliation, legacy table rename
- [x] 41-02-PLAN.md — connectors.types.ts/repository.ts/service.ts: getConnectionById, demo_only-scoped health-check claim guard (protects real connectors from Test-Connector-only simulated refresh)
- [x] 41-03-PLAN.md — connectors/oauth2.ts: shared provider-config-parameterized OAuth2 helper with lock-guarded refresh (Pitfall 10 fix)
- [x] 41-04-PLAN.md — Delete legacy dead /api/webhooks/:provider + /api/integrations mount (D-01); re-home ANPR/OCR onto gate.public.routes.ts

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 41-05-PLAN.md — Outlook migration: outlook.repository.ts/outlook.service.ts repointed at connections + connectors/oauth2.ts
- [x] 41-06-PLAN.md — Per-connection webhook secrets: webhook.service.ts/webhook.controller.ts/integrations.routes.ts + CMIG-02 negative cross-tenant test
- [x] 41-07-PLAN.md — telematics.worker.ts + integrations.repository.ts/service.ts repointed at connections (D-06 secretBox consolidation) + D-08 webhook-secret backfill script

**Wave 3 — Gap closure** *(41-VERIFICATION.md found 3 CRITICAL defects post-execution; independent of each other, run in parallel)*

- [x] 41-08-PLAN.md — CR-01 fix: express.json({verify}) raw-body capture ahead of route dispatch (server.ts) + delete broken route-local captureRawBody listener + real-HTTP-pipeline test proving Samsara webhook signatures verify over actual Express traffic
- [x] 41-09-PLAN.md — CR-02 fix: integrations.service.ts::saveIntegration generates/preserves a per-connection webhook_secret on every connect and re-save (not only via the one-time backfill script)
- [x] 41-10-PLAN.md — CR-03 fix: connectors/oauth2.ts::ensureFreshToken catches refresh failures (needs_reauth status flip + connection_logs entry) instead of throwing uncaught; email.worker.ts logs rejected per-company syncs

### Phase 42: Gmail Connector, End to End

**Goal**: A new connector is built entirely on the finished generic lifecycle, proving the seam works rather than becoming another special-cased path.
**Depends on**: Phase 41
**Requirements**: CMIG-04
**Success Criteria** (what must be TRUE):

  1. Gmail appears as a connector catalog entry that a company can connect via OAuth2.
  2. The Gmail connection supports connect/refresh, an on-demand health check, enable/disable, and a visible run/attempt log — exercising every piece of the CONN and CMIG schema and helper code.
  3. No Gmail-specific hardcoded path exists outside the generic connector lifecycle.

**Plans**: 4 plans across 4 waves
**Research flag**: yes — Gmail's specific OAuth2 scopes/API shape (vs. Outlook/Graph) are external-API-specific and not yet verified beyond "OAuth2-shaped and well-documented"; confirm the concrete API surface during planning.

Plans:
**Wave 1**

- [x] 42-01-PLAN.md — Contracts: oauth2.ts extraAuthorizeParams, 035_gmail_connector.sql catalog seed + GOOGLE_* env vars, connectors.repository.ts widened health-check sweep claim

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 42-02-PLAN.md — connectors.service.ts real Gmail OAuth2 branch (connect/callback/refresh/health-check) + connectors.controller.ts/connectors.routes.ts callback wiring

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 42-03-PLAN.md — Frontend: connectors.api.ts ConnectResult union, useConnectors.ts redirect branch, integrations/page.tsx Gmail card mount

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 42-04-PLAN.md — Full suite + live callback-route auth-bypass curl proof + live end-to-end verification checkpoint

## Progress

**Execution Order:**
Phases execute in numeric order: 31 → 32 → 33 → 34 → 35 → 36 → 37 → 38 → 39 → 40 → 41 → 42

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 21. Missing Content Blocks | v4.0 | 5/5 | Complete | 2026-07-13 |
| 22. Records + Views Data Model | v4.0 | 4/4 | Complete | 2026-07-14 |
| 23. Record Detail Page | v4.0 | 2/2 | Complete | 2026-07-14 |
| 24. Board View & Legacy Kanban Migration | v4.0 | 4/4 | Complete | 2026-07-14 |
| 25. View UX Parity | v4.0 | 4/4 | Complete | 2026-07-15 |
| 26. Additional View Types | v4.0 | 5/5 | Complete | 2026-07-15 |
| 27. Baseline Truth & Roadmap Reconciliation | v5.0 | 1/1 | Complete | 2026-07-15 |
| 28. Security, Tenancy & Capabilities Foundation | v5.0 | 4/4 | Complete | 2026-07-15 |
| 29. Event Spine & Durable Outbox | v5.0 | 2/2 | Complete | 2026-07-15 |
| 30. Workflow MVP Persistence & Manual Trigger | v5.0 | 1/1 | Complete | 2026-07-15 |
| 31. Data Model + Modernize Folders Domain | v6.0 | 6/6 | Complete   | 2026-07-17 |
| 32. Aggregated Tree Read API + Reorder/Move Endpoints | v6.0 | 5/5 | Complete   | 2026-07-19 |
| 33. Tree-Based Sidebar UI (Read + Navigate) | v6.0 | 4/4 | Complete    | 2026-07-20 |
| 34. Drag-to-Reorder/Reparent + Create/Rename/Archive Flows | v6.0 | 6/6 | Complete   | 2026-07-20 |
| 35. Action & Capability Foundation | v7.0 | 6/6 | Complete   | 2026-07-21 |
| 36. Mini Program to Durable Action Wiring | v7.0 | 3/3 | Complete   | 2026-07-22 |
| 37. Backend Plugin Registry & Install | v7.0 | 8/8 | Complete   | 2026-07-26 |
| 38. AI-Authored Draft Plugins | v7.0 | 7/7 | Complete    | 2026-07-26 |
| 39. Marketplace Publish & Review Gate | v7.0 | 10/10 | Complete    | 2026-07-27 |
| 40. Connector Registry Foundation | v7.0 | 8/8 | Complete    | 2026-07-28 |
| 41. Outlook + Webhooks Migration | v7.0 | 10/10 | Complete    | 2026-07-31 |
| 42. Gmail Connector, End to End | v7.0 | 4/4 | Complete   | 2026-08-12 |

---
*Roadmap updated: 2026-07-29 — Phase 41 gap-closure plans 41-08/09/10 created (3 plans, 1 wave, run in parallel) per 41-VERIFICATION.md. Next: `/gsd:execute-phase 41 --gaps-only`.*
