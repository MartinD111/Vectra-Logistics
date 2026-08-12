# Requirements: Vectra Platform — v7.0 Mini Program v3 & Connector Lifecycle

**Defined:** 2026-07-20
**Core Value:** Dispatchers must never be able to assign a load to a client who is over their credit limit or has a bad payment history — the risk semaphore is a hard, visible block, not a suggestion.

**Milestone goal:** Make mini programs first-class extensible tools — durable, persisted, installable, and publishable — and mature the Integration Engine from hardcoded Outlook/webhooks into a generic connector lifecycle. Grounded in `.planning/research/SUMMARY.md`.

## v1 Requirements

Committed scope for v7.0. Categories are listed in strict dependency order (each depends only on categories above it). Phase numbering continues from v6 → v7 starts at **Phase 35**.

### Actions & Capability Enforcement (ACT)

The universal prerequisite — every other v7 category gates against this. Fills the currently-empty `actions` domain.

- [ ] **ACT-01**: A fixed, versioned, server-owned action catalog (typed `ActionKind` vocabulary with per-kind Zod input/output schemas) must exist and an action must be declared before it is invocable — untrusted callers can invoke actions but never extend the vocabulary.
- [ ] **ACT-02**: Every action invocation is authorized by a per-caller/per-install capability grant checked at execution time (data-driven grant table), not merely at install time — no ambient/global "any authenticated user can call any action" authority.
- [ ] **ACT-03**: Action execution is durable and idempotent — routed through the existing `event_outbox`/`workflows` spine, producing `action_invocation` + step-log rows, never a bespoke synchronous direct-call path.
- [ ] **ACT-04**: Every action invocation is audit-logged (trigger source, action id, caller, status, redacted inputs/outputs).

### Mini Program Durable Actions (MPA)

Proves the actions foundation against a real caller and establishes the descriptor trust boundary.

- [x] **MPA-01**: A mini program can invoke a real durable action via an additive `durableAction` manifest field; the browser sandbox returns a plain data descriptor only, and the trusted main-thread runtime makes the durable call — no plugin-authored code ever executes server-side.
- [x] **MPA-02**: A mini-program-triggered action runs end-to-end into a real `workflow_run`, with the idempotency key scoped to the actual user interaction so a repeated click does not double-execute.

### Plugin Persistence & Install (PLG)

Replaces the in-memory frontend registry with a persisted, versioned, company-scoped backend. Domain is named `plugins` (NOT `marketplace` — that name is taken by the LTL freight marketplace).

- [ ] **PLG-01**: The backend persists the plugin registry (manifests + versions), and the frontend `pluginRegistry` hydrates from it instead of the in-memory `EXAMPLE_PLUGINS` seed.
- [ ] **PLG-02**: Every published plugin version is an immutable row keyed by `(publisher_company_id, id, version)`; "latest" is a read-time computed pointer, never a place code is swapped in place.
- [ ] **PLG-03**: A company can install/uninstall a plugin scoped to that tenant, pinned to an explicit version — no silent auto-update.
- [ ] **PLG-04**: The capability grant a plugin requires is shown and confirmed at install time, and re-confirmed on version update if the declared action set changed.
- [ ] **PLG-05**: Plugin origin/trust (`builtin` / `company` / `ai` / `marketplace`) is surfaced as a first-class, always-visible label wherever a plugin appears (palette, install list).

### AI-Authored Plugins (AIP)

Depends only on PLG (not on Marketplace) — AI plugins install company-local/unpublished by default.

- [x] **AIP-01**: AI-generated plugin manifests are validated through the exact same `validateManifest()` path as human-authored manifests — no looser AI-only bypass, and the AI can only reference actions already in the fixed catalog.
- [x] **AIP-02**: AI-authored plugins install company-local and unpublished by default (`origin: 'ai'`), and can be promoted into the marketplace submission flow (MKT) rather than through a second gate.
- [x] **AIP-03**: An AI-authored plugin receives a minimal default capability (no side-effecting actions) until a human explicitly grants specific actions — the same consent affordance as any other install.

### Marketplace & Review (MKT)

Cross-company publish — deliberately the last plugin-side category, gated on ACT enforcement existing.

- [x] **MKT-01**: Publishing a plugin version across companies is an explicit per-version submission flow (`draft → submitted → approved/rejected → published`), never automatic on save.
- [x] **MKT-02**: A human review gate blocks the first cross-company publish of any plugin version; reviewer identity is an env-configured allow-list of operator user IDs/emails; automated structural re-review is acceptable only for patch releases that do not change the declared action set.
- [x] **MKT-03**: Every cross-company catalog read goes through one centralized `approved + published` repository query/view — the catalog is cross-company-visible, but installs and review records are never cross-tenant-readable (proven by a tenant-isolation test).
- [x] **MKT-04**: A reviewer can reject or revoke/un-publish a version after the fact; revocation surfaces as a visible flag to companies that already installed it rather than silently uninstalling.
- [x] **MKT-05**: On-prem/air-gapped deployments participate in the marketplace via a catalog sync / export-import bundle (not live cloud reach); behavior is gated by `deploymentCapabilities` and verified explicitly, never assumed network-reachable.

### Connector Lifecycle (CONN)

Generic Integration Engine. Independent of the plugin-side categories except for reusing the ACT capability model — a parallel workstream once ACT lands.

- [x] **CONN-01**: A generic connector catalog + per-tenant `connection` record exists (connector id, company-scoped, declared auth type, credential blob encrypted via the existing `secretBox` AES-256-GCM envelope with a reserved `key_id`/`key_version` field for future rotation).
- [x] **CONN-02**: A connection can be enabled/disabled per tenant without deleting its stored credentials.
- [x] **CONN-03**: Each connection surfaces a health/status indicator (active / error / needs re-auth) with an on-demand "test connection" action and a scheduled background health check that is jittered and lock-safe (no thundering-herd, mirroring the `event_outbox` claim pattern).
- [x] **CONN-04**: Each connection has a per-connection run/attempt log (timestamp, outcome, error), reusing the shipped `workflow_run`/step-log shape rather than a new logging table.
- [x] **CONN-05**: OAuth2 connections refresh their token transparently in the background, guarded against refresh races; the user is only prompted to re-auth when the refresh itself fails.
- [x] **CONN-06**: A connector declares which actions it can perform using the same ACT capability model as plugin installs — one shared security model, not a parallel one.

### Connector Migration & Gmail Connector (CMIG)

Retires the hardcoded paths onto the new lifecycle and proves the seam end-to-end.

- [x] **CMIG-01**: Outlook is migrated onto the connector lifecycle, with its OAuth2 mechanics extracted into a shared `connectors/oauth2.ts` helper and the domain repointed at the generic `connections` table.
- [x] **CMIG-02**: Inbound webhooks are migrated onto the lifecycle with per-connection encrypted secrets generated at connect time, retiring the global per-provider-type secrets; a negative test proves company A's webhook secret cannot authenticate company B's traffic.
- [x] **CMIG-03**: The two legacy, mutually-unaware credential tables (`integration_credentials`, `api_credentials`) are reconciled into the generic `connections` table via a numbered migration, the legacy table(s) retired with no parallel path, and `fleet/telematics` repointed at the reconciled table.
- [x] **CMIG-04**: A new Gmail connector is built end-to-end on the new lifecycle (catalog entry, OAuth2 connect/refresh, health check, enable/disable, logs), exercising every piece of the CONN + CMIG schema and helper code.

## v2 Requirements

Deferred to a future release. Acknowledged but not in the v7.0 roadmap.

### Plugin & Marketplace (deferred)

- **DEF-01**: "Update available" diff/changelog UI surfaced on plugin version bumps.
- **DEF-02**: Self-validation retry loop for AI generation (feed validator errors back to the model).
- **DEF-03**: Dry-run/preview mode for side-effecting actions before committing.
- **DEF-04**: Usage-gated marketplace promotion tiers (Zapier-style beta→public bar).

### Connector (deferred)

- **DEF-05**: Server-side execution of plugin-authored logic via `quickjs-emscripten` (only if a future requirement genuinely needs bespoke logic to run in the trusted server process — explicitly NOT a v7 baseline).
- **DEF-06**: `ENCRYPTION_KEY` rotation tooling (the `key_id`/`key_version` field is reserved in v7; rotation tooling itself is deferred).
- **DEF-07**: Full OIDC (discovery/JWKS) connector auth beyond plain OAuth2.

## Out of Scope

Explicitly excluded. Anti-features from research included here with warnings.

| Feature | Reason |
|---------|--------|
| Ambient/global capability grant (any installed plugin can call any action) | Re-opens the exact undeclared-powers gap this milestone exists to close; enforcement is per-install by ACT-02 |
| Mutable "latest" version pointer swapped in place | GitHub-Actions tag-mutation supply-chain risk class; PLG-02 mandates immutable per-version rows |
| Silent auto-update of installed plugins | Plugin logic can trigger durable real-world actions; PLG-03 requires explicit version pin + re-approval |
| Fully-automated (no-human) first cross-company publish | Vectra plugins invoke durable actions (assign a load, send email) — blast radius demands the Slack/Zapier review bar, not VS Code's automated model (MKT-02) |
| Open/anonymous/external-publisher marketplace | Publisher identity is an existing authenticated `company_id`; external third-party publishers need an identity/legal/billing layer the platform doesn't have |
| Paid / revenue-share plugins | No marketplace monetization/billing design exists yet |
| AI emitting arbitrary JS / new UI primitives / DOM / network | Collapses the fixed-vocabulary sandbox security model; AI is constrained to the `FieldSpec`/`UiNode`/`PluginLogic` vocabulary (AIP-01) |
| New server-side sandbox (`quickjs-emscripten`) as v7 baseline | The descriptor + fixed-action-vocabulary pattern (MPA-01) is the complete v7 solution; adopting the sandbox now would be scope creep (deferred as DEF-05) |
| Bespoke/plaintext connector credential storage | The existing `secretBox` envelope is mandatory for every connector (CONN-01) |
| New OAuth/OIDC client library, separate DAG/queue engine, document store for manifests | Existing hand-rolled OAuth2, BullMQ, and JSONB+Zod already carry these shapes (reuse-over-rebuild) |

## Traceability

Which phases cover which requirements. Populated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| ACT-01 | Phase 35 | Pending |
| ACT-02 | Phase 35 | Pending |
| ACT-03 | Phase 35 | Pending |
| ACT-04 | Phase 35 | Pending |
| MPA-01 | Phase 36 | Complete |
| MPA-02 | Phase 36 | Complete |
| PLG-01 | Phase 37 | Pending |
| PLG-02 | Phase 37 | Pending |
| PLG-03 | Phase 37 | Pending |
| PLG-04 | Phase 37 | Pending |
| PLG-05 | Phase 37 | Pending |
| AIP-01 | Phase 38 | Complete |
| AIP-02 | Phase 38 | Complete |
| AIP-03 | Phase 38 | Complete |
| MKT-01 | Phase 39 | Complete |
| MKT-02 | Phase 39 | Complete |
| MKT-03 | Phase 39 | Complete |
| MKT-04 | Phase 39 | Complete |
| MKT-05 | Phase 39 | Complete |
| CONN-01 | Phase 40 | Complete |
| CONN-02 | Phase 40 | Complete |
| CONN-03 | Phase 40 | Complete |
| CONN-04 | Phase 40 | Complete |
| CONN-05 | Phase 40 | Complete |
| CONN-06 | Phase 40 | Complete |
| CMIG-01 | Phase 41 | Complete |
| CMIG-02 | Phase 41 | Complete |
| CMIG-03 | Phase 41 | Complete |
| CMIG-04 | Phase 42 | Complete |

**Coverage:**
- v1 requirements: 29 total
- Mapped to phases: 29
- Unmapped: 0

---
*Requirements defined: 2026-07-20*
*Last updated: 2026-07-20 after v7.0 ROADMAP.md creation — all 29 requirements mapped to Phases 35-42.*
