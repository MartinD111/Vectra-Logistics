# Project Research Summary

**Project:** Vectra Platform v7.0 -- Mini Program v3 & Connector Lifecycle
**Domain:** Durable action execution + backend plugin registry/marketplace + safe third-party/AI code execution + generic connector lifecycle, layered onto a mature, shipped multi-tenant platform (v1-v6)
**Researched:** 2026-07-20
**Confidence:** HIGH

## Executive Summary

v7.0 is not a greenfield build. It is the milestone that finally makes the empty `actions` domain real and turns two already-shipped seams (the frontend's in-memory `pluginRegistry`, the backend's hardcoded `IntegrationProvider` union) into persisted, tenant-aware, capability-gated systems. Experts building this class of product (VS Code Marketplace, Slack App Directory, Zapier, Workato, GitHub Actions) converge on the same shape: a fixed, declared action/capability vocabulary that untrusted code can invoke but never extend; immutable, versioned, explicitly-installed artifacts (never silent auto-update); and a human-in-the-loop review gate before anything crosses a trust boundary (company-to-company, or AI-authored-to-production). All four research passes independently converge on the same sequencing: action/capability enforcement must ship first. It is both the explicit `PROJECT.md` prerequisite and the thing every other v7 feature (plugin install grants, marketplace review, connector-declared capabilities) needs to gate against.

The recommended approach reuses far more than it builds new: the v5 durable-execution spine (`event_outbox`, `workflows`/`workflow_runs`, BullMQ, Socket.io) already has the exact shape "durable plugin action" needs; the existing `secretBox` AES-256-GCM envelope and the hand-rolled Outlook OAuth2 flow already have the exact shape "connector credential lifecycle" needs. Only one narrow new capability is a real gap: safely running untrusted plugin/AI-authored transform logic. That gap is already closed on the client (a hardened Web Worker sandbox) and does not need to be re-solved server-side for v7's core path (see Reconciled Contradiction below). `quickjs-emscripten` is flagged as an available, low-friction option but is explicitly not a v7 baseline dependency.

The main risk is not technical novelty, it's discipline under time pressure: the coarse existing capability enum (`program.run`, `workflow.run`) looks like it already solves authorization, but it collapses to "any authenticated company user" and cannot express per-plugin/per-action grants; the existing `marketplace` domain name is already taken by an unrelated logistics feature; today's webhook secrets are global per-provider-type rather than per-connection, which is fine for two hardcoded providers but becomes a live cross-tenant spoofing risk the moment the lifecycle is generalized. All three research passes (Features, Architecture, Pitfalls) flag these as the highest-consequence mistakes to make in the first two phases. Get the capability-grant table and the domain naming right before building persistence and marketplace on top of them, and treat webhook-secret scoping as an acceptance-test gate on the migration itself, not a "works the same as before" refactor.

## Key Findings

### Recommended Stack

This is a delta-only stack: the core platform stack (TS 5.3 strict, Express 4.18, Next 14/React 18, PostgreSQL 15 no-ORM, Redis 7, BullMQ 5.76, Socket.io 4.7, Zod 4.3.6) is fixed and not re-evaluated. Three of the four v7 capability areas need zero new npm dependencies -- new tables and application logic on top of infrastructure that already exists. Only safe server-side execution of untrusted plugin logic would require a new dependency, and per the reconciliation below, that dependency is deferred, not adopted at v7 baseline.

**Core technologies:**
- `event_outbox` + `workflows`/`workflow_runs` (existing, v5) - durable, idempotent, retryable execution spine; every plugin-triggered action must route through this, never a bespoke direct-call path.
- BullMQ `FlowProducer` (existing dependency, unused feature) - multi-step action/workflow orchestration; do not adopt a separate DAG engine (Temporal, Inngest) at this scope.
- `secretBox` (AES-256-GCM envelope, existing) - connector credential storage; generalize the existing pattern, add a reserved (even if unused) `key_id`/`key_version` field for future rotation rather than inventing new encryption.
- Hand-rolled OAuth2 pattern from `outlook.service.ts` (existing) - generalize into one shared `ConnectorOAuthService`/`connectors/oauth2.ts` rather than adopting `passport`/`simple-oauth2`/`openid-client`.
- `semver` 7.8.5 (new, narrow) - correct version-range resolution for plugin version-pin/"install latest compatible" logic; avoids the real bug class of naive string comparison of version numbers.
- `quickjs-emscripten` 0.32.0 (new, optional/deferred - see reconciliation) - only relevant if/when plugin-authored logic must ever execute server-side; not required for v7's descriptor-based baseline.

Explicitly rejected for this milestone: `vm2` (deprecated, active CVE wave through 2026), Node's built-in `vm`/`worker_threads` as a security boundary for untrusted code (documented as not a security mechanism), a new generic OAuth/OIDC client library, a new job-queue/scheduler, and a document store or schema-registry for plugin manifests (JSONB + Zod already carries this shape).

### Expected Features

Five categories, in strict dependency order: Actions/Capability Enforcement -> Plugin Persistence & Install -> {Marketplace & Review, AI Authoring} (parallelizable) -> Connector Lifecycle -> Outlook/Webhooks Migration + One New Connector.

**Must have (table stakes):**
- Declared, typed action catalog (id, input/output schema) registered server-side before invocable -- the direct fix for the "empty `actions` domain" gap.
- Capability/permission check before execution, scoped per install (not ambient/global) -- the single most-repeated non-negotiable across all four research files.
- Idempotent execution wired to `event_outbox`/`workflows` with audit logging.
- Company-scoped plugin install/uninstall with explicit version pin -- no silent auto-update (VS Code's default auto-update model is explicitly the wrong precedent here; GitHub Actions' mutable-tag supply-chain risk is the cautionary tale).
- Immutable per-version plugin rows; "latest" is a read-time computed pointer, never a place code is swapped in place.
- Explicit submission flow + human-in-loop review gate before first cross-company publish of any plugin version; automated-only re-review acceptable only for patch releases that don't change the declared action set.
- AI-generated manifests validate through the exact same schema/validator as human-authored ones; AI-authored plugins install company-local/unpublished by default, but must still go through the same capability-grant confirmation as any other install (this is the one place Pitfalls flags a real gap in the "no review needed" framing -- see Pitfall 11).
- Generic connection record (connector id, company-scoped, declared auth type, encrypted credential blob); enable/disable without deleting credentials; health/status indicator with "test connection"; run/attempt log per connection; transparent OAuth2 refresh.

**Should have (competitive differentiators):**
- Per-install capability allowlist shown/re-confirmed at install (Slack-style OAuth-scope consent screen), tied to Vectra's own action catalog.
- Origin/trust labeling in install UI (`builtin`/`company`/`ai`/`marketplace`) -- the manifest field already exists unused; this is a cheap, high-value UI task.
- One generic connector lifecycle serving both system (Outlook/webhooks) and third-party connectors uniformly -- this is the milestone's stated architectural goal, not a nice-to-have.
- Connector-level capability declarations reusing the same action/capability model as plugins (avoids two parallel security systems).

**Defer (v7.x / v8+):**
- "Update available" diff/changelog UI, self-validation AI retry loop, dry-run/preview mode for actions, usage-gated marketplace promotion tiers.
- External/public marketplace beyond Vectra's existing tenants, paid/revenue-share plugins, content-hash/commit-level pinning UI -- all explicitly deferred because they require identity/legal/billing layers the platform doesn't have yet and doesn't need at current publisher trust level (publishers are known `company_id`s).

### Architecture Approach

v7 fits new work into the shipped v5/v6 spine without redesigning it. Two new backend domains (`actions`, `connectors`) and one renamed/repurposed domain (`plugins` -- explicitly NOT named `marketplace`, since that name is already owned by the unrelated logistics load/capacity marketplace) sit alongside modified existing domains (`workflows`, `outlook`, `integrations`). The frontend's `pluginRegistry` gains an additive `hydrate()` method fed from a new `plugins.api.ts`; `runtime.tsx` gains a call to `POST /actions/invoke` after the sandbox returns, never from inside it.

**Major components:**
1. `actions` domain (new) -- fixed, versioned vocabulary of action kinds (`action.notification.create`, `action.record.update`, `action.connector.invoke`, `action.workflow.run`); per-kind Zod schema + capability gate; durable `action_invocations`/`action_invocation_steps` log. Sits underneath `workflows`, not beside it -- the same relationship `manifest.ts`'s fixed vocabulary has to plugins.
2. `plugins` domain (new) -- backend-persisted manifests, company-scoped install + immutable version pin, AI-authored drafts, and the publish/review gate all in one bounded context (they share `plugin_versions`).
3. `connectors` domain (new) -- generic connector catalog + per-tenant `connections` (install/auth/health/enable-disable/logs); absorbs and retires the two existing, mutually-unaware credential tables (`integration_credentials`, `api_credentials`) -- a previously-flagged bug this migration closes as a side effect.
4. `workflows` domain (modified) -- `manualRun`'s single inline action call becomes the first shared executor, consumed by both `workflows` and `actions`.
5. `outlook` domain (modified) -- becomes the reference/first connector migrated onto the new lifecycle; OAuth2 mechanics extracted into `connectors/oauth2.ts`.

Key pattern: durable action invocation is one DB transaction mirroring `workflowsService.manualRun`'s exact shape (idempotent insert, `insertDurableEvent`, executor call, step log, commit) -- no new async job type, no bespoke queue. `publishDurableEvent`'s single hardcoded `if` must be refactored into a name-to-handler registry before a second event-name branch is added.

### Critical Pitfalls

1. **Server-side execution of plugin-authored JS via `vm`/`worker_threads`** -- these are explicitly documented as NOT a security boundary (unlike the browser Worker). Avoid by never executing plugin-authored code server-side; the server only ever calls its own trusted TypeScript handler, looked up by a fixed action-kind name.
2. **Coarse capability enum standing in for per-action authorization** -- `assertCapability(ctx, 'program.run')` collapses to "any authenticated company user," so wiring plugin actions onto it means any installed plugin (including third-party marketplace ones) can invoke any action any user can trigger. Avoid with a data-driven `installed_action_grants` table checked at execution time, not just install time.
3. **Domain-name collision with the existing `marketplace` domain** -- that folder already owns the unrelated logistics shipment/capacity marketplace. Avoid by naming the new domain `plugins` and mounting it at a distinct route prefix from day one.
4. **Approval-gate state enforced only in UI/service code, not the query layer** -- any future read path (search, admin dashboard, debug helper) that forgets an `approved`/`published` filter leaks unapproved or AI-drafted manifests cross-tenant. Avoid by centralizing the approved+published filter in one repository method/view that is the only code path any cross-company read is allowed to use.
5. **Global, per-provider-type webhook secrets carried forward into the generic lifecycle** -- today one shared secret per provider (not per company) authenticates all companies' webhook traffic; migrating "code structure" while preserving this data model reopens cross-tenant spoofing risk in the very migration meant to close it. Avoid by making webhook secrets per-connection, encrypted, generated at connect time, with a negative test proving company A's secret cannot authenticate company B's traffic.

Additional pitfalls worth carrying into planning: no `key_id`/versioning in the `secretBox` envelope (rotation becomes a flag-day event without it -- reserve the field now, even unused); token-refresh races and health-check thundering-herds once many companies' connectors are checked on a shared schedule (needs row-level locking + jitter, mirroring `event_outbox`'s claim pattern); no plugin-id namespace (persisted registry must key identity as `(publisher_company_id, id, version)` and reserve the `builtin` origin for platform-only migrations); marketplace/publish assuming network reachability, which silently breaks on-prem/air-gapped installs unless explicitly gated behind `deploymentCapabilities`.

## Reconciled Contradiction: Server-Side Sandbox vs. Descriptor Pattern

Pitfalls flags a hard rule: durable execution must never run plugin-authored JS server-side, because Node's `vm`/`worker_threads` are not a real trust boundary (only the browser Worker sandbox is). Stack, taken in isolation, recommends adding `quickjs-emscripten` as a new server-side sandbox, reasoning that the existing sandbox is browser-only while durable actions execute in the Node/BullMQ worker. Architecture resolves the apparent conflict directly: mini programs run their transform/decision logic in the existing, unchanged browser sandbox; the sandbox returns a plain data descriptor (rows/vars), never executable code; the trusted runtime (`runtime.tsx`, main thread) is the only thing that makes the actual durable call, and it does so against a fixed, versioned, Vectra-owned action vocabulary (the `actions` domain) -- an explicit, additive `durableAction` manifest field maps sandbox output to one of these fixed action kinds. No plugin-authored code ever executes on the server, full stop.

**Resolution for v7 baseline:** the "descriptor + fixed server-owned action vocabulary" pattern is the complete v7 solution and requires no new server-side sandbox. `quickjs-emscripten` is not a v7 baseline dependency. Treat it strictly as an optional, later-milestone capability -- relevant only if a future requirement genuinely needs to execute plugin- or AI-authored logic (not just declarative config) inside the trusted server process (e.g., a marketplace connector that must run bespoke response-transform code server-side). The roadmapper should not scope quickjs-emscripten adoption into any v7 phase; if a phase's design starts to require it, that is a signal the phase has drifted from the descriptor pattern and should be re-examined, not a signal to add the dependency.

## Open Questions (carry into requirements/roadmap)

These are product decisions research surfaced but could not resolve; they should be explicit requirements-definition or roadmap-kickoff decisions, not implementation-time defaults.

1. **Which connector is "the one new connector built end-to-end"?** Architecture's Suggested Build Order names Gmail as the leading candidate -- best-documented, OAuth2-shaped, and closely mirrors the already-proven Outlook extraction (shared `connectors/oauth2.ts` helper), making it the lowest-risk proof of the generic lifecycle seam. The alternative is a webhook-only connector (closer to the existing Samsara/Geotab shape), which would instead prove the inbound-webhook/HMAC-verification side of the lifecycle rather than the OAuth2 side. Both are legitimate "proof" choices; they exercise different halves of the connector lifecycle (OAuth authorize/refresh vs. webhook signature verification + per-connection secrets). Requirements/roadmap must pick one explicitly -- Gmail is the research-recommended default given it reuses proven Outlook plumbing most directly.
2. **Marketplace reviewer model.** There is no cross-tenant "platform admin" concept anywhere in the current auth model today (`RequestUser.role` is strictly per-company). Two options were surfaced: (a) an env-configured operator allow-list of reviewer user IDs/emails, consistent with the codebase's existing "feature gated by env var, demo-mode fallback otherwise" idiom (e.g. `MS_CLIENT_ID`); or (b) a new `is_platform_admin` boolean column on `users` (or equivalent cross-tenant role), if a real, ongoing reviewer team/workflow is expected. The env allow-list is cheaper and matches existing convention; the DB-backed role is more scalable if review volume grows. This determines the shape of the marketplace review-gate phase and should be decided before that phase is planned in detail.
3. **Does on-prem participate in the marketplace at all?** A cross-company marketplace is inherently a shared-catalog, cloud-shaped concept. The platform explicitly supports air-gapped on-prem deployments. Requirements must decide: does on-prem marketplace browse/install (a) reach a central cloud catalog over the network, (b) participate not at all (company-local plugin management only, with an explicit `deploymentCapabilities`-driven fallback message, matching the existing pattern used for other cloud/on-prem-divergent features), or (c) something in between (e.g., periodic catalog sync/export-import)? This must be an explicit design line item verified in that phase's `VERIFICATION.md`, not discovered late the way the project's own retrospective history flags as a recurring failure mode.

## Implications for Roadmap

Based on research, suggested phase structure (numbering continues from v6, which ended at Phase 34 -- v7 starts at Phase 35):

### Phase 35: Action & Capability Foundation
**Rationale:** Explicit prerequisite named in `PROJECT.md` and independently confirmed by all four research files as the thing every other v7 feature must gate against. Nothing plugin- or marketplace-facing should start before this lands.
**Delivers:** `actions` domain skeleton (controller/service/repository/routes/types/dto) with a fixed `ActionKind` union and per-kind Zod schemas; `action_invocations`/`action_invocation_steps` migration; `CapabilityName` extended with `action.invoke`; a new per-plugin/per-action capability-grant table (`installed_action_grants` or similar) checked at execution time, not just install time; `workflows.service.ts::manualRun`'s inline notification call refactored into the first shared executor; `publishDurableEvent` refactored from a single `if` into a name-to-handler registry.
**Addresses:** Category 1 (Actions/Capability Enforcement) table stakes from FEATURES.md.
**Avoids:** Pitfall 1 (server-side plugin JS execution), Pitfall 2 (coarse capability enum), Pitfall 7 (dispatcher `if`-chain).

### Phase 36: Mini Program to Durable Action Wiring
**Rationale:** Validates the actions foundation against a real caller (mini programs) before persistence/marketplace is built on top of it. Also the phase where the reconciled descriptor pattern becomes concrete.
**Delivers:** Additive `durableAction` field on `PluginBlockManifest`; `runtime.tsx` calls `POST /actions/invoke` after the (unchanged) sandbox call returns; `action.workflow.run` executor proves the mini-program to real `workflow_run` path end to end; idempotency key scoped to the actual UI click/interaction (not per-workflow).
**Uses:** `event_outbox`/`workflows` spine (STACK.md); Pattern 1/2 from ARCHITECTURE.md.
**Implements:** the trusted-runtime-makes-the-call boundary (browser sandbox stays pure, unchanged).

### Phase 37: Backend Plugin Registry & Install
**Rationale:** Builds on Phase 35's capability model; has no dependency on the marketplace/review or AI-authoring phases, so it should land before either.
**Delivers:** `plugins` domain (NOT `marketplace` -- distinct route prefix from day one); migration adding `plugin_manifests`/`plugin_versions`/`plugin_installs` with immutable per-version rows and `(publisher_company_id, id, version)` identity; company-scoped install/uninstall with explicit version pin (no silent auto-update); frontend `pluginRegistry.hydrate()` + `usePlugins()` wiring.
**Addresses:** Category 2 (Plugin Persistence & Install) table stakes from FEATURES.md.
**Avoids:** Pitfall 3 (marketplace naming collision), Pitfall 12 (no plugin-id namespace).

### Phase 38: AI-Authored Draft Plugins
**Rationale:** Depends only on Phase 37's persistence; explicitly does not require the marketplace/review gate (Phase 39), since AI-authored plugins install company-local/unpublished by default -- can run in parallel with Phase 39 once Phase 37 exists.
**Delivers:** AI-draft endpoint reusing the existing `generator.ts` trust-boundary parser pattern; output piped through the same `validateManifest()` as human-authored manifests, no bypass; `origin: 'ai'` labeling everywhere the plugin appears; explicit admin capability-grant confirmation step before any AI-authored install can invoke a real action (this is not optional -- it is the fix for Pitfall 11).
**Addresses:** Category 4 (AI Authoring) table stakes from FEATURES.md.
**Avoids:** Pitfall 11 (AI-authored manifests skipping capability review).

### Phase 39: Marketplace Publish & Review Gate
**Rationale:** Cannot gate the publish of an artifact that doesn't yet have an immutable, versioned, installable representation -- depends on Phase 37. Deliberately the last plugin-side phase, matching the milestone's explicit framing of cross-company publishing as gated behind actions/capabilities being enforced first (Phase 35).
**Delivers:** `plugin_publish_requests`/review-state flow (draft -> submitted -> approved/rejected -> published) baked into a single centralized query/view for every cross-company read path; the new cross-tenant reviewer surface (resolve Open Question 2); tenant-isolation integration test proving the catalog is cross-company-visible but installs/reviews are not; explicit, tested `deploymentCapabilities`-gated on-prem marketplace behavior (resolve Open Question 3).
**Addresses:** Category 3 (Marketplace & Review) table stakes from FEATURES.md.
**Avoids:** Pitfall 4 (wrong-table copy of the no-`company_id`-filter precedent), Pitfall 5 (approval gate enforced only in service code), Pitfall 13 (marketplace assumes network reachability, breaks on-prem).

### Phase 40: Connector Registry Foundation
**Rationale:** Independent of Phases 35-39 aside from reusing the existing `integration.admin` capability; can be developed in parallel once Phase 35 lands. Fixing the two-mutually-unaware-credential-tables bug is explicitly flagged as a "fix now, don't add a third table" item.
**Delivers:** New migration: `connector_definitions`, rename/extend `integration_credentials` -> `connections` (folding the legacy `extensions.sql`-defined table into the numbered migration sequence), `connection_logs`; `connectors` domain skeleton; `key_id`/`key_version` field reserved in the secret envelope schema (even if only one key is active); row-level lock/guard on token refresh (mirroring `event_outbox`'s `locked_at`/`locked_by`); jittered, not fixed-interval, health-check scheduling.
**Addresses:** Category 5 (Connector Lifecycle) table stakes from FEATURES.md.
**Avoids:** Pitfall 8 (non-rotatable global encryption key), Pitfall 10 (token-refresh races/health-check stampedes).

### Phase 41: Outlook + Webhooks Migration
**Rationale:** Depends on Phase 40's generic schema existing. Framed by the milestone as migrating onto the new registry, not building it alongside a still-hardcoded path.
**Delivers:** `connectors/oauth2.ts` extracted from `outlook.service.ts` as the generic OAuth2 helper; `outlook` domain repointed at `connections`; `fleet/telematics.service.ts` repointed at the same table (closing the previously-documented two-table bug); webhook verification helpers moved under `connectors`; Samsara/Geotab secrets migrated from global env vars to per-connection encrypted secrets generated at connect time; `api_credentials` rows migrated in and the legacy table retired (not left mounted in parallel).
**Uses:** `secretBox` envelope, existing HMAC verification (STACK.md); Anti-Pattern 3/Key Flow 3 (ARCHITECTURE.md).
**Avoids:** Pitfall 9 (global, not per-connection, webhook secrets carried into the generalized lifecycle).

### Phase 42: One New Connector, End to End
**Rationale:** Depends on Phases 40-41 -- needs the generic OAuth helper proven by the Outlook migration first. This is the "proof the seam works" phase, not another one-off; sequencing it last ensures it's built against the finished generic lifecycle, not the still-hardcoded pattern.
**Delivers:** The connector chosen per Open Question 1 (Gmail recommended), built fully on the new lifecycle -- catalog entry, connect/OAuth or webhook flow, health check, enable/disable, logs -- exercising every piece of Phases 40-41's schema and helper code.
**Addresses:** Category 5 differentiator ("one generic connector lifecycle serving system and third-party connectors uniformly") from FEATURES.md, proven in practice.

### Phase Ordering Rationale

- Actions/capability enforcement is the universal dependency root -- every other category (plugin install grants, marketplace review, connector-declared capabilities) needs a capability model to gate against, confirmed independently by FEATURES.md's dependency graph, ARCHITECTURE.md's suggested build order, and PITFALLS.md's phase mapping.
- Plugin persistence must exist before either marketplace review (can't gate publishing an artifact that isn't yet installable/versioned) or AI authoring (needs the install/validate path) -- these two can then run in parallel workstreams.
- Connector lifecycle foundation is independent of the plugin-side phases (35-39) except for reusing the Phase 35 capability model, so it can be staffed as a genuinely parallel workstream once Phase 35 lands -- this matches `AGENT-WORKSTREAMS.md`'s existing multi-agent coordination model.
- Outlook migration must precede the new connector build, and the new connector must be built last among connector-lifecycle work, so it proves the finished seam rather than becoming another special-cased path.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 39 (Marketplace Publish & Review Gate):** the cross-tenant reviewer surface has no existing precedent in this codebase (no `is_platform_admin` concept today) and the on-prem participation question is unresolved -- both are genuine design decisions, not just implementation, and should get a `--research-phase` pass or at minimum explicit design sign-off before planning tasks.
- **Phase 42 (One New Connector):** whichever connector is chosen, its specific OAuth scope/API shape (Gmail's API differences from Outlook/Graph, or a webhook-only provider's payload format) is external-API-specific and not yet verified in this research pass beyond "Gmail is OAuth2-shaped and well-documented."

Phases with standard patterns (skip research-phase):
- **Phase 35 (Action & Capability Foundation):** direct extension of the already-proven `workflows`/`event_outbox` shape; the refactor scope (inline call -> shared executor) is explicitly characterized as ~15 lines, not a rewrite.
- **Phase 36 (Mini Program to Durable Action Wiring):** additive-only manifest field + one new API call from an unchanged sandbox; well-specified in ARCHITECTURE.md's Pattern 1/Key Flow 1.
- **Phase 37 (Backend Plugin Registry):** standard company-scoped CRUD + migration pattern, matching existing domain conventions closely.
- **Phase 40 (Connector Registry Foundation) / Phase 41 (Outlook + Webhooks Migration):** both have a fully-specified reference implementation already in the codebase (`outlook.service.ts`, `secretBox.ts`, `webhook.service.ts`) to generalize from.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Reuse recommendations verified by direct codebase inspection; the two genuinely new dependencies (`quickjs-emscripten`, `semver`) verified against npm registry publish metadata and Context7 docs. |
| Features | MEDIUM-HIGH | Cross-verified against multiple official external sources (VS Code, Slack, Zapier, Workato, GitHub Actions, Make.com docs); Vectra-specific dependency mapping is HIGH confidence since it's grounded directly in existing code. |
| Architecture | HIGH | All findings verified by direct code/migration reading (not training-data inference); builds explicitly on prior internal architecture research already committed to the repo (`docs/specs/modules/external-systems.md`, `oauth-connections.md`). |
| Pitfalls | HIGH (codebase-grounded) / MEDIUM (generic OAuth/marketplace industry practice not re-verified via fresh external search this pass) | Every pitfall anchored to specific existing code (`outbox.ts`, `capabilities/index.ts`, `secretBox.ts`, `marketplace.repository.ts`, `sandbox.ts`), not generic advice. |

**Overall confidence:** HIGH

### Gaps to Address

- **Marketplace reviewer model (Open Question 2):** requires a genuine product/security decision (env allow-list vs. new `is_platform_admin` role) before Phase 39 can be planned in task-level detail -- flag for requirements definition, not implementation-time default.
- **On-prem marketplace participation (Open Question 3):** unresolved design question with a documented history of this exact class of gap (cloud-first design, on-prem bolted on late) causing milestone-audit findings in prior work -- must be decided explicitly, not discovered during Phase 39 execution.
- **Connector choice for the "one new connector" proof (Open Question 1):** Gmail is the research-recommended default but not yet a committed decision; if a webhook-only connector is chosen instead, Phase 42's scope shifts from proving the OAuth2 half of the lifecycle to proving the webhook/HMAC half -- this changes what Phase 42 actually validates and should be settled before that phase is planned.
- **`quickjs-emscripten` scope creep:** explicitly flagged as a risk that the roadmapper should guard against -- no v7 phase should adopt this dependency; if a phase's design appears to need it, treat that as a signal the phase has drifted from the descriptor + fixed-action-vocabulary pattern, not a cue to add the sandbox.

## Sources

### Primary (HIGH confidence)
- Context7 `/justjake/quickjs-emscripten` -- sandbox API verification (memory/stack/interrupt limits).
- Direct repository inspection: `apps/api/src/core/events/outbox.ts`, `apps/api/src/core/capabilities/index.ts`, `apps/api/src/core/auth/{request-context,middleware}.ts`, `apps/api/src/core/crypto/secretBox.ts`, `apps/api/src/domains/{workflows,folders,integrations,outlook,marketplace}/*`, `apps/api/src/workers/eventOutbox.worker.ts`, `apps/workspaces/src/lib/miniProgram/{registry.tsx,runtime.tsx,generator.ts}`, `apps/workspaces/src/lib/miniProgram/plugins/{manifest,registry,sandbox}.ts`, `database/migrations/{026_event_outbox,027_workflows}.sql`, `database/extensions.sql`.
- `.planning/PROJECT.md`, `.planning/AGENT-WORKSTREAMS.md` -- v7.0 milestone scope, key decisions, "no parallel action systems" coordination rule.
- Prior internal architecture research already committed to the repo: `docs/specs/modules/external-systems.md`, `docs/specs/modules/oauth-connections.md`.
- npm registry (`npm view`) -- `quickjs-emscripten` 0.32.0, `semver` 7.8.5, `isolated-vm` engines history across 5.x/6.x/7.x lines.

### Secondary (MEDIUM confidence)
- Official docs: VS Code Extension API/Marketplace, Zapier integration publishing/review process, Slack App Directory review guide, Workato Connector SDK/Activity Audit Log, Make.com Scenario execution history, GitHub Actions versioning/SHA-pinning guidance, OpenAI ChatGPT Plugins -> GPTs/Actions transition.
- WebSearch cross-checked across multiple independent security vendors (Endor Labs, TheHackerNews, Qualys, SentinelOne, Snyk) -- `vm2` deprecation and 2026 CVE wave.
- WebSearch (endoflife.date, Node.js official EOL page) -- Node 18/22/24/26 lifecycle status.

### Tertiary (LOW confidence)
- General industry knowledge on OAuth refresh-token rotation races and webhook secret scoping (not re-verified via fresh web search this pass) -- treated as well-established enough to act on, per PITFALLS.md's own confidence caveat.

---
*Research completed: 2026-07-20*
*Ready for roadmap: yes*
