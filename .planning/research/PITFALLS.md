# Pitfalls Research

**Domain:** Mini Program v3 (durable plugin actions, persisted registry, cross-tenant marketplace + review gate, AI-authored manifests) & generic Connector Lifecycle (OAuth secrets, health checks, token refresh) — added to an existing mature, multi-tenant, durable-execution platform (Vectra v7.0)
**Researched:** 2026-07-20
**Confidence:** HIGH (codebase-grounded — based on direct inspection of `event_outbox`, `workflows`, capability, sandbox, `secretBox`, `marketplace`, `integrations`, and `outlook` source) with MEDIUM confidence on generic OAuth/plugin-marketplace industry practice not re-verified against fresh external sources this pass.

This research reads the actual v5/v6 code these features build on: `apps/api/src/core/events/outbox.ts`, `apps/api/src/core/capabilities/index.ts`, `apps/api/src/core/auth/request-context.ts`, `apps/api/src/core/crypto/secretBox.ts`, `apps/api/src/domains/workflows/*`, `apps/api/src/domains/integrations/*`, `apps/api/src/domains/outlook/outlook.service.ts`, `apps/api/src/domains/marketplace/*`, and `apps/workspaces/src/lib/miniProgram/plugins/{sandbox,manifest,registry}.ts`. Every pitfall below is anchored to a specific existing pattern, not generic advice.

## Critical Pitfalls

### Pitfall 1: Treating the browser Worker sandbox as a template for server-side execution

**What goes wrong:**
The existing plugin sandbox (`apps/workspaces/src/lib/miniProgram/plugins/sandbox.ts`) is a real, audited trust boundary — but it is a **browser Web Worker** with `fetch`/`XMLHttpRequest`/`Worker`/storage APIs surgically nuked. v7 needs plugin "action" logic to cause *durable server-side* side effects. The natural-looking shortcut is to port the same idea to the server — e.g. run plugin `logic.source` in Node's `vm` module or `worker_threads` and just also strip globals there.

**Why it happens:**
The client sandbox already "worked" and the manifest already has a `logic: { kind: 'action', source: string }` field, so it looks reusable. Developers under-estimate that Node's `vm` module is explicitly documented as **not a security boundary** (a `vm` context can still reach the host process, `require`, and the filesystem via prototype-pollution/`this.constructor.constructor` escapes) — unlike a browser Worker, which is a real OS/browser-enforced sandbox.

**How to avoid:**
Durable server-side actions must **never execute plugin-authored JS**. Define a fixed, versioned "action vocabulary" (the same shape `workflows.service.ts` already uses — `action.notification.create` is currently the *only* action kind the MVP graph accepts). A plugin manifest declares which vocabulary actions it wants to invoke and with what static parameter bindings; the server only ever calls its own trusted TypeScript handler for that action name. `logic.source` remains client-only (transform/UI logic in the Worker); it is never the thing durably executed on the write path.

**Warning signs:**
- Any new dependency on `vm`, `vm2`, `isolated-vm`, or `child_process` fork-per-plugin appearing in `apps/api`.
- A durable action handler that does `new Function(...)` or `eval` on data read from a `plugin_manifests`/`plugin_versions` table.
- Action execution code that takes a manifest-supplied string and interprets it as executable logic rather than as a lookup key into a fixed switch/registry.

**Phase to address:**
The action/capability foundation phase (the prerequisite phase called out in `PROJECT.md`) — the action vocabulary and "no code execution server-side" invariant must be an explicit architectural decision recorded before any plugin-triggered durable action work starts.

---

### Pitfall 2: The capability model is a hardcoded, coarse enum — it cannot express per-plugin/per-action grants

**What goes wrong:**
`apps/api/src/core/capabilities/index.ts` has a fixed `CapabilityName` union (`program.run`, `program.build`, `workflow.run`, `integration.admin`, …) and every non-admin capability collapses to the same check: `hasAuthenticatedCompany(ctx)` — i.e. "any authenticated user in a company can run any program/workflow." There is no per-plugin, per-connector, or per-action grant. If v7 wires plugin-triggered durable actions straight onto `assertCapability(ctx, 'program.run')`, then *any* authenticated user who can open a mini program can trigger *any* durable action any installed plugin declares — including third-party/marketplace plugins — with no distinction between "harmless UI transform" and "send email / call webhook / mutate records."

**Why it happens:**
Reusing an existing, working capability check is the path of least resistance, and the enum-based switch statement makes it look like capabilities are already a solved, generic system. They are not — they are five hardcoded cases.

**How to avoid:**
Introduce a genuinely data-driven capability layer as part of the actions domain: an `installed_action_grants` (or similar) table scoped by `(company_id, plugin_id, action_name)`, populated at install time from the manifest's *declared* capabilities, and checked at execution time — not just at build time. Keep `CapabilityName` for platform-level gates (who can install/publish/admin) and add a second, dynamic layer for "which specific action may this specific installed plugin invoke, for this company." Never let a coarse `program.run`/`workflow.run` check stand in for per-action authorization.

**Warning signs:**
- Durable action dispatch code that only calls `assertCapability(ctx, 'program.run')` and nothing plugin/action-specific.
- Manifest `declaredCapabilities` field that is stored but never read again after install (write-only audit trail, not an enforced allowlist).
- No test that installs two plugins with different declared actions and asserts one cannot invoke the other's action.

**Phase to address:**
Action/capability enforcement phase (prerequisite). Should ship a per-installation grant table and an `assertPluginAction(ctx, pluginId, actionName)` check *before* the durable-action-execution phase is built on top of it.

---

### Pitfall 3: Domain-name collision with the existing `marketplace` domain

**What goes wrong:**
`apps/api/src/domains/marketplace/` **already exists** and is the logistics load/capacity marketplace (`Shipment`, `Capacity`, `assignShipmentToVehicle`, `archiveShipment` — see `marketplace.repository.ts`/`marketplace.types.ts`). The new "plugin marketplace" (cross-company publish/review/install of mini-program plugins) is a completely different concept. Reusing the folder, route prefix (`/api/v1/marketplace`), or even just the word "marketplace" in code review/PR titles risks a developer bolting plugin-publish routes onto the shipment marketplace router, or conflating the two domains' tenant-scoping rules (shipments are *intentionally* globally visible with no `company_id` filter — see Pitfall 4).

**Why it happens:**
"Marketplace" is the obvious English word for both concepts, and the existing domain is a working, familiar precedent — a shortcut-minded implementer greps for `marketplace` and finds routes to extend.

**How to avoid:**
Name the new domain distinctly from the start — e.g. `packages`, `plugin-registry`, or `program-store` — and mount it at a different route prefix (`/api/v1/packages` or `/api/v1/plugins`). Add a one-line comment at the top of `marketplace.routes.ts` clarifying it is the *logistics load marketplace*, not the plugin marketplace, to pre-empt confusion during roadmap/phase naming.

**Warning signs:**
- Roadmap phase or PR titled simply "Marketplace" without qualifying which one.
- New plugin-publish endpoints appearing under `apps/api/src/domains/marketplace/`.

**Phase to address:**
Naming decision belongs in the roadmap-drafting step itself (before Phase 35+ numbering is assigned) — cheap to fix now, expensive after routes/migrations exist.

---

### Pitfall 4: Copying the existing cross-tenant precedent's "no `company_id` filter" pattern onto the wrong table

**What goes wrong:**
The codebase's only existing deliberate cross-tenant read path is `marketplaceRepository.findActiveShipments()` / `findActiveCapacities()` — both run `SELECT * FROM shipments WHERE status IN (...)` with **no** `company_id` filter at all, by design (any company can browse any open shipment). This is a good precedent for "published plugin catalog is globally readable" — but it is the *only* place in the codebase where the otherwise-universal `WHERE company_id = $1` convention is deliberately absent. Given the platform's default idiom is "always scope by company," there's real risk in both directions:
1. A developer instinctively adds `WHERE company_id = $1` to the *published plugin catalog* query, silently breaking cross-company discovery (the entire point of the marketplace).
2. A developer copies the "no company filter" habit from the catalog query onto a table that must stay tenant-scoped — install records, review/approval queue, usage/audit logs, or connector health-check results — creating a genuine cross-tenant data leak.

**Why it happens:**
This is the first feature in the platform with *two* legitimately different scoping rules living in adjacent tables (`plugin_manifests` global-read vs. `plugin_installs`/`plugin_reviews` company-scoped), and the codebase has no existing convention marker (comment, naming, lint rule) that distinguishes "this table is intentionally cross-tenant" from "this table follows the universal rule."

**How to avoid:**
Explicitly document, in code comments at the top of the new repository file (matching the existing `marketplaceRepository.assignShipmentToVehicle` comment style: *"scoped through users.company_id so a dispatcher cannot assign another company's shipment by guessing a UUID"*), which queries are intentionally global and which are tenant-scoped. Add a tenant-isolation integration test (mirroring `folders.integration.test.ts`) that specifically asserts: (a) the published catalog is visible cross-company, and (b) install records, review status, and any per-company plugin config are NOT visible cross-company.

**Warning signs:**
- A `plugin_installs` or `plugin_reviews` query without a `company_id`/`tenant_id` WHERE clause.
- A catalog-browse query that *does* have a company filter (marketplace shows zero or only-own-company results).
- No integration test asserting tenant isolation exists for the new domain before the phase is marked done.

**Phase to address:**
Marketplace publish/review-gate phase — write the cross-tenant integration test in the same phase the schema is introduced, not deferred to a later QA pass.

---

### Pitfall 5: Approval-gate state enforced only in the UI/service layer, not at the query layer

**What goes wrong:**
Unlike the shipment marketplace (which has no approval concept — anything created is instantly listed), the plugin marketplace requires a genuinely new invariant: a manifest must be `approved`/`published` before it is visible to other companies. If "is this published" is checked only in a controller/service `if (status === 'approved')` branch, any future query added elsewhere (a search endpoint, an admin dashboard, a `SELECT *` debug helper) can trivially leak unapproved/rejected manifests — including AI-authored ones that were never meant to leave the authoring company — to the whole platform.

**Why it happens:**
Every other status-gated query in this codebase (e.g. `WHERE status IN ('open','booked',...)` in shipments) is a *domain* status filter baked into the one query that matters; the marketplace review gate is a *security* boundary and needs the same discipline enforced at every entry point, which is easy to miss on a feature with several read paths (catalog list, catalog detail, search/filter, install-by-id).

**How to avoid:**
Bake `status = 'approved' AND published_at IS NOT NULL` into a single repository method (or DB view) that is the *only* code path any cross-company read is allowed to use; company-scoped reads of a company's own manifests (draft/pending/rejected) go through a separate, explicitly-authenticated method. Never let a generic "get manifest by id" method serve both same-company and cross-company callers.

**Warning signs:**
- A single `findManifestById()` used by both the "my plugins" screen and the public catalog install flow.
- Install-by-id succeeding for a manifest that has never been through review.

**Phase to address:**
Marketplace publish/review-gate phase, same phase as Pitfall 4 — model the state machine (draft → submitted → approved/rejected → published) as a DB column checked in the query, and write the "unapproved manifest is not installable cross-company" test alongside the tenant-isolation test.

---

### Pitfall 6: Durable plugin actions bypass `event_outbox`/`workflows` and become best-effort or double-executing

**What goes wrong:**
`event_outbox` (`apps/api/src/core/events/outbox.ts`) and `workflow_runs` (`workflows.repository.ts`) already give this platform a correct durable-execution primitive: insert-inside-transaction, `FOR UPDATE SKIP LOCKED` claiming, bounded retry with backoff, and `UNIQUE (tenant_id, workflow_id, idempotency_key)` for exactly-once semantics on manual runs. The risk in v7 is implementing plugin-triggered actions as a *third*, parallel execution path — e.g. a controller that directly calls the target side effect (send email, call webhook, write a record) synchronously in the request handler "because it's simpler than wiring into the outbox" — instead of routing through the existing spine. That reintroduces exactly the best-effort, non-retried, non-idempotent behavior v5 was built to eliminate, and it's also explicitly called out in `.planning/AGENT-WORKSTREAMS.md`: *"Event/outbox, workflow, and integration work must share one capability and idempotency model; no parallel action systems."*

**Why it happens:**
Plugin actions are triggered by a UI button click inside a mini program (`{ node: 'button', label, action }` in the manifest's `uiSchema`), which feels like a synchronous, request/response interaction — the natural implementation is "handle the click, do the thing, return the result," not "enqueue a durable event and poll/subscribe for completion."

**How to avoid:**
Model every plugin-triggered durable action as: (1) validate capability + input against the action's declared schema, (2) insert a durable event via `createDurableEventEnvelope`/`insertDurableEvent` inside the same transaction as any local state change, using a caller-supplied or click-derived idempotency key (mirroring `manualRun`'s `idempotency_key ?? randomUUID()` + `ON CONFLICT ... DO NOTHING` pattern), (3) let the existing dispatcher (`dispatchDueEvents`) or a new action-runner extend the same claim/retry loop. The button click returns quickly with a run/event id; the mini program UI polls or subscribes for completion the same way workflow runs do.

**Warning signs:**
- A plugin "action" button handler that calls an external API or writes durable state directly in the Express request handler, with no `event_outbox` row and no run id returned.
- No idempotency key on the request from the button click (a double-click or client retry would double-execute).
- A new queue/worker introduced for plugin actions instead of extending `dispatchDueEvents`.

**Phase to address:**
Durable actions/workflow-integration phase (the "mini programs invoke real durable actions" bullet) — should explicitly design plugin action dispatch as a thin adapter on top of the existing outbox/workflow primitives, not a new subsystem.

---

### Pitfall 7: Generalizing `publishDurableEvent`'s hardcoded `if` into an unbounded chain instead of a registry

**What goes wrong:**
`publishDurableEvent` in `outbox.ts` currently has exactly one special case inline: `if (event.event_name === 'records.collection.created') { await projectActivityEvent(...) }`. Once plugin/connector/workflow actions all need dispatcher-side handling, the tempting shortcut is to keep adding `if (event.event_name === '...')` branches to this same function. That makes the dispatcher an ever-growing, untested, capability-blind switch statement — and worse, because this function runs with no `RequestContext`, it's easy to forget to re-check the *current* installed/enabled state of the plugin or connector at dispatch time (an action could fire minutes/hours after being enqueued, after the plugin was uninstalled or the company's capability was revoked).

**Why it happens:**
The function already "works" this way for one case, and adding one more `if` is always the smallest visible diff — nobody wants to refactor a tested file mid-feature.

**How to avoid:**
Before adding a second event-name branch, refactor `publishDurableEvent` into a name → handler lookup (a small registry, consistent with the existing `PAGE_BLOCK_REGISTRY`/plugin-registry idiom already used elsewhere in this codebase), where each handler independently re-validates that the acting plugin/connector/workflow is still installed, enabled, and capability-granted for that tenant *at dispatch time*, not just at enqueue time.

**Warning signs:**
- More than one `if (event.event_name === ...)` branch appearing in `publishDurableEvent` without an accompanying refactor.
- A dispatched action executing successfully for a plugin that was uninstalled/disabled between enqueue and dispatch.

**Phase to address:**
Durable actions phase — refactor the dispatcher to a handler registry as a prerequisite step before wiring the first plugin action handler in, so every subsequent connector/action handler follows the same shape.

---

### Pitfall 8: OAuth/connector secrets inherit a single global, non-rotatable encryption key

**What goes wrong:**
`secretBox.ts` uses one process-wide `ENCRYPTION_KEY` (64-char hex) with **no key id/version stored in the envelope** — `EncryptedEnvelope` is just `{ iv, tag, ciphertext }`. This already backs Outlook tokens and integration API keys; v7's connector lifecycle will multiply the number of encrypted secrets across many more providers (and per-company connections). Two related risks: (1) key rotation is effectively impossible without a bulk decrypt/re-encrypt migration of every secret in one operation — there is no way to run old and new keys side by side; (2) a single compromised `ENCRYPTION_KEY` (e.g. leaked from an on-prem `.env`) decrypts every secret for every provider for every company, not just one connector.

**Why it happens:**
The existing pattern is simple and already shipped, so it looks like a solved problem to copy forward without revisiting — but the *scale* of secrets stored (many connectors × many companies) changes the blast radius calculus significantly versus the current handful of integration rows.

**How to avoid:**
Before generalizing to many connectors, add a `key_id`/`key_version` field to the envelope (even if only one key exists today) so rotation is possible later without a flag-day migration. At minimum, document and test a rotation runbook. Do not block v7 on full per-tenant key envelopes, but do not make the blast radius worse by, e.g., embedding secrets in log payloads during connector health-check debugging.

**Warning signs:**
- New connector code that logs the decrypted token "just for debugging" (`console.log` of any `access_token`/`refresh_token`/`api_key` value — the CLAUDE.md logging convention already requires these never appear in logs).
- No documented key-rotation procedure by the time multiple connector types exist.

**Phase to address:**
Connector lifecycle core phase — add `key_id` to the envelope schema at the same time the generic `connector_connections`/secrets table is created, even before rotation tooling itself is built.

---

### Pitfall 9: Webhook/connector secrets are currently global env vars, not per-company — must not carry that pattern into the generic connector lifecycle

**What goes wrong:**
Today's webhook verification (`webhook.service.ts`) uses **one shared secret per provider for the entire platform** — `SAMSARA_WEBHOOK_SECRET`, `GEOTAB_WEBHOOK_SECRET` — not one per company/connection. That was tolerable when there were two hardcoded providers wired by the platform operator. The generic connector lifecycle explicitly aims to let each company install/configure its own connector instance; if the migration keeps "one secret per provider type" instead of "one secret per company-connector-instance," any company's webhook traffic can be spoofed using a secret meant for a different company's connection, and disabling one company's connector can't rotate/revoke just that company's webhook trust without affecting everyone.

**Why it happens:**
Migrating Outlook/webhooks onto the new lifecycle is framed as "retire the parallel hardcoded paths," which reads as a refactor of code structure — it's easy to preserve the *global-secret* data model unintentionally while moving the code around, since the global env vars technically "still work."

**How to avoid:**
When migrating Samsara/Geotab (or whichever becomes "the one new connector built end-to-end") onto the generic lifecycle, make the webhook secret a per-connection value stored (encrypted) in the new connector-connection table, generated at connect time, not a shared platform env var. Verify this explicitly as part of the migration's acceptance criteria, not left as "works the same as before."

**Warning signs:**
- New connector-connection schema that still reads `process.env.<PROVIDER>_WEBHOOK_SECRET` instead of a per-row encrypted secret.
- No per-company webhook URL/path (all companies posting to the same provider-level endpoint) after migration.

**Phase to address:**
Outlook/webhook migration phase (retiring the hardcoded paths) — the acceptance test for that phase should include "company A's webhook secret cannot authenticate company B's webhook events."

---

### Pitfall 10: Token refresh races and health-check stampedes across many companies' connectors

**What goes wrong:**
`outlook.service.ts`'s `refreshAccessToken` (line ~311) checks `expires_at` and refreshes in place with no locking: `if (!creds.expires_at || creds.expires_at > Date.now() + 60_000) return creds;`. This works acceptably for one connector type used by a modest number of companies triggered on-demand. A generic connector lifecycle with scheduled health checks across *all* companies' *all* connector types risks two failure modes: (a) two concurrent requests for the same company/connector both see an expired token and both call the provider's refresh endpoint simultaneously — many OAuth providers invalidate the *previous* refresh token on each use, so the loser of the race can end up with a dead token and the connection silently breaks; (b) a naive cron that health-checks every company's every connector on the same fixed interval creates a thundering-herd burst against provider APIs at the top of every hour/minute, risking rate-limit errors that look like "provider down" alerts platform-wide.

**Why it happens:**
The existing single-provider, on-demand refresh pattern never needed a lock because concurrent refresh for the same row was rare in practice; generalizing to "periodic health check for every connector, every company" multiplies both the concurrency and the synchronization pressure without anyone deciding to add one.

**How to avoid:**
Add a DB-level lock/guard on refresh (e.g. `SELECT ... FOR UPDATE SKIP LOCKED` on the connector-connection row, or a `refreshing_since` timestamp column checked before starting a refresh, mirroring the `locked_at`/`locked_by` pattern already used in `event_outbox`). Stagger health-check scheduling (jittered per-connection, not a single global cron tick) and apply the same bounded-retry/backoff shape the outbox already has, rather than a bespoke retry loop per connector type.

**Warning signs:**
- Two simultaneous requests both calling the provider's token endpoint for the same connection.
- Health-check job runtime scaling linearly with "connections due right now" all landing in the same second.
- Provider-side 429s appearing in bursts aligned to round clock times.

**Phase to address:**
Connector lifecycle core phase (health checks / token refresh) — reuse the outbox's claim-with-lock idiom explicitly rather than inventing a new one per connector.

---

### Pitfall 11: AI-authored manifests pass structural validation but get no semantic/security review, and can quietly widen declared capabilities

**What goes wrong:**
`validateManifest()` in `manifest.ts` checks *shape* only (required fields, enum membership, UI-node nesting depth) — it has no opinion on *what* `logic.source` does or *which* real-world capabilities a manifest declares needing. Today that's fine because `logic.source` only ever runs inside the fully-hardened client sandbox. Once manifests can also declare durable server-side actions (Pitfall 1/2), an AI-authoring flow that free-generates manifests from a natural-language prompt could produce a manifest that declares a broader action/capability list than the user intended (prompt injection from source data, or the model simply over-declaring "just in case"), and — because AI-authored plugins are "installed company-local/unpublished by default" — this could slip through with less scrutiny than a marketplace-reviewed plugin, since it never goes through the review gate.

**Why it happens:**
"Installed company-local/unpublished by default" is designed to reduce friction for AI authoring, but friction reduction and security review are in tension: the review gate is the only place capability requests get human eyes, and AI-authored plugins are explicitly designed to skip it.

**How to avoid:**
Company-local AI-authored installs should still go through the *same* declared-capability grant mechanism as marketplace installs (Pitfall 2) — the company admin (not just any authenticated user) must explicitly approve which real actions the AI-authored manifest may invoke, even though it never needs marketplace curator approval. Treat "AI-authored" and "no review needed" as orthogonal: skip the cross-company curation step, but never skip the capability-grant step.

**Warning signs:**
- AI-authored manifest install flow that auto-grants every action the manifest declares with no admin confirmation step.
- No diff/summary shown to the installing admin of what the AI-generated manifest is asking to be able to do.

**Phase to address:**
AI-authored plugin phase — reuse the action/capability-grant UI from the marketplace install flow (Pitfall 2) rather than building a separate, lower-friction install path for AI output.

---

### Pitfall 12: No plugin-id namespace — collisions between companies, or shadowing of trusted/builtin plugins

**What goes wrong:**
`PluginBlockManifest.id` (e.g. `"com.acme.dedupe"`) is a free-form string with no enforced namespace tied to the publishing company and no global-uniqueness check in `registry.ts` (`this.plugins.set(m.id, m)` simply overwrites). Once the registry becomes backend-persisted and cross-company, two different companies could publish manifests with the same `id`, or a malicious/careless publisher could pick an `id` that collides with a `builtin`-origin plugin, silently shadowing trusted built-in behavior for any company that installs it (`origin: 'builtin' | 'company' | 'ai' | 'marketplace'` exists as a label today but nothing enforces that a non-`builtin` manifest can't claim a `builtin`-looking id).

**Why it happens:**
The in-memory registry was built for a single-process, single-tenant-at-a-time context where "last write wins" on `id` was harmless; the persisted, cross-company version inherits that assumption by default.

**How to avoid:**
When persisting the registry, make plugin identity `(publisher_company_id, id, version)` at the storage layer, and reserve the `builtin` origin/namespace so only platform-owned migrations can register it — never accept a `builtin`-origin manifest via any install/publish API. Marketplace publish should require a namespaced or platform-issued unique key (e.g. prefixed by publisher slug) rather than trusting the author's self-chosen `id` string verbatim for cross-company uniqueness.

**Warning signs:**
- Two rows in the persisted plugin table with the same `id` and different `company_id`, both installable.
- Any API path that lets a request body set `origin: 'builtin'`.

**Phase to address:**
Backend-persisted plugin registry phase (replacing in-memory `registry.ts`) — get the identity/namespace model right in the schema before the marketplace publish phase builds cross-company visibility on top of it.

---

### Pitfall 13: Marketplace/publish flow assumes network reachability, breaking on-prem/air-gapped installs

**What goes wrong:**
The platform explicitly supports `DEPLOYMENT_MODE=on-prem`, including air-gapped installs (`allowsLocalAiProxy`, `allowsExplicitFallbacks` in `buildDeploymentCapabilities`). A cross-company marketplace implies *some* central catalog concept. If publish/browse/install code assumes it can always reach a central service (even just "the platform's own marketplace API," if that's hosted centrally rather than per-install), an on-prem/air-gapped deployment will either hard-fail or, worse, silently behave as if the catalog is empty with no clear operator-facing explanation.

**Why it happens:**
Cross-company marketplace is a fundamentally cloud-shaped feature (it needs a shared catalog across tenants), and it's easy to design it cloud-first and bolt on-prem behavior on as an afterthought, the same class of gap the project's `RETROSPECTIVE`/`MILESTONES` history already flags as a recurring failure mode (wiring gaps caught only at milestone audit).

**How to avoid:**
Decide explicitly, as part of this milestone's design (not discovered late): does on-prem participate in the cross-company marketplace at all, and if not, what does an on-prem admin see instead (e.g., "company-local plugin management only, marketplace requires cloud" — consistent with the existing `explicitFallback` pattern used elsewhere for unavailable capabilities)? Gate the marketplace UI/API behind `ctx.deploymentCapabilities` the same way other cloud/on-prem-divergent features already are, rather than letting it silently 404/timeout.

**Warning signs:**
- Marketplace browse/publish endpoints with no on-prem-specific behavior or feature flag.
- No `deploymentCapabilities`-driven fallback label for marketplace UI (comparable to the existing `explicitFallback: { kind: 'demo', label }` pattern).

**Phase to address:**
Marketplace publish/review-gate phase — decide and document on-prem behavior as an explicit design line item, verified in that phase's VERIFICATION.md rather than assumed.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|-----------------|------------------|
| Keep `CapabilityName` as a closed enum and gate plugin actions on the nearest existing value (`program.run`) | Faster to ship first durable action | Any installed plugin can invoke any declared action any authenticated company user can trigger — no per-action authorization | Never for the first durable-action release; acceptable only as a very short-lived stepping stone with an explicit follow-up ticket |
| Store connector secrets with the existing single global `ENCRYPTION_KEY`, no `key_id` | Reuses working `secretBox` code unchanged | Impossible to rotate keys without a flag-day re-encryption of every secret across every connector/company | Acceptable for v7 ship as long as `key_id` field is reserved in the schema now, even if unused |
| Ship the marketplace review gate as a boolean `approved` flag checked ad hoc in controllers | Simple, fast MVP | Any new read path that forgets the check leaks unapproved manifests cross-tenant | Never — always centralize behind one query/view, even in MVP |
| Reuse the client Worker sandbox's `logic.source` string as the input to a server "action" for v1 of durable actions, with a size/timeout limit as the only safeguard | Looks like less new code | `vm`/`worker_threads` sandboxing of untrusted JS is not a real security boundary; this is a critical-severity shortcut, not a debt trade-off | Never |
| Keep webhook secrets as shared platform-wide env vars during the Outlook/webhook migration, planning to make them per-connection "later" | Migration ships faster | Cross-company webhook spoofing risk persists into the "generic connector" era, undermining the entire point of the migration | Never — fix at migration time, not deferred |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|-----------------|-------------------|
| Outlook OAuth (existing) | Assuming `refreshAccessToken`'s no-lock refresh generalizes safely to many concurrent connectors | Add row-level locking (mirror `event_outbox`'s `locked_at`/`locked_by`) before scaling refresh to many connector types/companies |
| Samsara/Geotab webhooks (existing) | Migrating code structure onto the connector lifecycle while leaving `process.env.<PROVIDER>_WEBHOOK_SECRET` as a shared global secret | Generate and store a per-company-connection webhook secret (encrypted) at connect time; verify cross-company secret isolation in the migration's acceptance test |
| event_outbox / workflows (existing) | Adding a new "plugin action" execution path that writes side effects directly instead of enqueueing a durable event | Route every durable plugin action through `createDurableEventEnvelope`/`insertDurableEvent` + the dispatcher, exactly like `workflowsService.manualRun` does |
| New third connector (the "one new connector built end-to-end") | Building it against the still-hardcoded Outlook/webhook pattern rather than the new generic lifecycle, because the generic lifecycle isn't finished yet | Sequence the roadmap so the generic connector schema/lifecycle exists before the new connector is built — it should be the proof the seam works, not another one-off |
| AI plugin authoring (new) | Trusting AI-declared manifest capabilities as pre-approved because the install is "company-local, no review needed" | Require an explicit admin capability-grant step for AI-authored installs, decoupled from (but not skipping) the marketplace curation step |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|-----------------|
| Fixed-interval health-check cron across all companies' connectors | Provider API 429s clustering at the top of every interval; health dashboard shows correlated flapping | Jittered per-connection scheduling; treat health-check dispatch like `dispatchDueEvents`'s claim-with-limit pattern, not a single blocking loop | Once there are more than a handful of companies × connector types on the same cron tick |
| `publishDurableEvent`'s inline `if` chain growing per event/action type | Dispatcher latency grows, one slow/broken handler can block unrelated events sharing the same claim batch | Refactor to a name→handler registry with per-handler timeout/isolation before adding a second branch | As soon as a second event-name branch is added |
| Plugin action idempotency keyed too coarsely (e.g. per-workflow instead of per-invocation) | Legitimate repeat button clicks silently no-op instead of running again | Scope idempotency keys to the specific UI interaction/click (client-generated key per click), not just per workflow/plugin | As soon as a plugin action is meant to be re-triggerable by design (e.g. "resend email") |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Coarse `program.run`/`workflow.run` capability standing in for per-action authorization | Any authenticated company user can trigger any installed plugin's durable action, including third-party marketplace plugins | Data-driven per-plugin/per-action grant table checked at execution time (Pitfall 2) |
| Running plugin/manifest `logic.source` server-side via `vm`/`worker_threads` for "durable actions" | Full sandbox escape — RCE on the API process, the worst possible outcome for a multi-tenant platform | Never execute plugin-authored code server-side; use a fixed action vocabulary the server itself implements (Pitfall 1) |
| Global webhook/API secrets shared across all companies for a given provider | One company's leaked/rotated secret affects every company; cross-company webhook spoofing | Per-connection encrypted secrets generated at connect time (Pitfall 9) |
| No `key_id`/versioning in the encrypted-secret envelope | Key rotation requires a synchronous, all-secrets-at-once re-encryption; a single leaked key compromises every connector's secrets platform-wide | Reserve a `key_id` field now even before rotation tooling exists (Pitfall 8) |
| Marketplace approval state checked only in service/controller code, not enforced in the query itself | Unapproved/rejected manifests leak to other companies via any future read path that misses the check | Centralize the approved-and-published filter in one repository method/view (Pitfall 5) |
| AI-authored manifests skipping the review gate entirely, including capability review | Prompt-injected or over-eager AI output could request broad action capabilities with no human check | Require explicit admin capability-grant confirmation for AI-authored installs, independent of marketplace curation (Pitfall 11) |
| Free-form plugin `id` with no publisher namespace | Cross-company id collision, or shadowing of trusted `builtin` plugins | Enforce `(publisher_company_id, id, version)` identity server-side; reserve `builtin` origin for platform-only migrations (Pitfall 12) |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-------------------|
| Plugin action button appears to "hang" while a durable event is enqueued and dispatched asynchronously, with no run/status indicator | Users double-click, causing duplicate-looking requests (masked by idempotency, but confusing) | Return a run id immediately on click and show inline pending/succeeded/failed state, mirroring the existing workflow-run detail UX |
| Marketplace install flow shows no summary of what actions/capabilities a plugin (especially AI-authored) is requesting | Users install "for the UI" without realizing it can, e.g., send external HTTP calls | Show a capability-grant confirmation screen (like an OAuth consent screen) before install completes |
| On-prem admin sees a marketplace tab that silently returns empty/errors because there's no central catalog reachable | Looks broken; support tickets about "marketplace not loading" | Use `deploymentCapabilities`-driven fallback messaging (matches the existing pattern for AI/on-prem features) rather than a blank or erroring screen |

## "Looks Done But Isn't" Checklist

- [ ] **Durable plugin actions:** Often missing an idempotency key scoped to the actual UI interaction — verify a double-click or client retry does not double-execute an external side effect (e.g. sending an email twice).
- [ ] **Capability enforcement:** Often missing execution-time re-check — verify that revoking a company's grant or uninstalling a plugin *after* an action is enqueued but *before* it's dispatched actually blocks execution, not just future enqueues.
- [ ] **Marketplace review gate:** Often missing enforcement at every read path — verify by grepping every new query against the plugin-catalog table for the approved/published filter, not just the primary listing endpoint.
- [ ] **Connector secrets:** Often missing per-connection scoping — verify company A's connector secret literally cannot authenticate company B's webhook/health-check traffic (write the negative test, don't just eyeball the code).
- [ ] **Outlook/webhook migration:** Often "migrated" in name only — verify the old hardcoded routes/tables are actually retired (removed or hard-blocked), not left mounted in parallel per the project's own "no parallel action systems" rule.
- [ ] **AI-authored manifest install:** Often missing an explicit capability-grant confirmation — verify installing an AI-authored plugin cannot silently acquire an action capability the admin never saw listed.
- [ ] **On-prem behavior:** Often undesigned rather than broken — verify there is an explicit, tested answer for what marketplace/publish does when `DEPLOYMENT_MODE=on-prem` and the catalog is unreachable.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|----------------|-----------------|
| Server-side execution of plugin JS shipped and later found to be a sandbox-escape risk | HIGH | Disable the durable-action execution path immediately (feature-flag off), audit `event_outbox`/action-run logs for any evidence of exploitation, rebuild execution on a fixed action-vocabulary model, re-issue any credentials that may have been reachable from the process |
| Cross-tenant plugin catalog leak (unapproved or wrong-company manifest visible) | MEDIUM–HIGH | Immediately tighten the query to the centralized approved-filter method, audit access logs for which companies viewed/installed the leaked manifest, notify affected companies per incident policy |
| Global webhook secret shipped instead of per-connection | MEDIUM | Rotate the global secret, backfill per-connection secrets for all existing connections, force webhook re-registration with providers using the new per-connection secret |
| `ENCRYPTION_KEY` rotation needed after connector secret volume has grown | HIGH (without `key_id`) / LOW (with `key_id` reserved) | Without `key_id`: write a one-time migration that decrypts every secret with the old key and re-encrypts with the new key in a single transaction window, with a rollback plan. With `key_id` reserved from the start: roll new key in as `key_id=2`, decrypt-on-read falls back by id, re-encrypt lazily |
| Coarse capability check found to over-permission plugin actions post-ship | MEDIUM | Introduce the per-action grant table, backfill grants from each manifest's *declared* capabilities (treat undeclared actions as denied by default going forward), re-run existing installed plugins through the new check before re-enabling execution |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|-------------------|---------------|
| Server-side execution of plugin JS (Pitfall 1) | Action/capability foundation phase (prerequisite) | Architecture decision recorded: fixed action vocabulary only, no `vm`/`worker_threads` execution of manifest source server-side |
| Coarse capability enum can't express per-action grants (Pitfall 2) | Action/capability foundation phase (prerequisite) | Per-plugin/per-action grant table exists; test that two installed plugins cannot invoke each other's actions |
| `marketplace` domain-name collision (Pitfall 3) | Roadmap/phase-naming decision, before phase numbering assigned | New plugin domain mounted under a distinct route prefix, not `apps/api/src/domains/marketplace` |
| Wrong-table copy of the "no company_id filter" precedent (Pitfall 4) | Marketplace publish/review-gate phase | Tenant-isolation integration test proves catalog is cross-company but installs/reviews are not |
| Approval gate enforced only in UI/service, not query layer (Pitfall 5) | Marketplace publish/review-gate phase | Single centralized approved+published query/view used by every cross-company read path |
| Plugin actions bypass event_outbox/workflows (Pitfall 6) | Durable actions/workflow-integration phase | Every plugin action produces an `event_outbox` row with an idempotency key before any side effect occurs |
| Dispatcher `if` chain instead of registry (Pitfall 7) | Durable actions/workflow-integration phase | `publishDurableEvent` refactored to a name→handler registry before the second event-name branch is added |
| Non-rotatable global encryption key for connector secrets (Pitfall 8) | Connector lifecycle core phase | `key_id`/`key_version` field present in the secret envelope schema, even if only one key is active |
| Global (not per-connection) webhook secrets (Pitfall 9) | Outlook/webhook migration phase | Negative test: company A's secret cannot authenticate company B's webhook traffic |
| Token refresh races / health-check stampedes (Pitfall 10) | Connector lifecycle core phase | Row-level lock on refresh (mirroring outbox `locked_at`/`locked_by`); jittered health-check scheduling |
| AI-authored manifests skip capability review (Pitfall 11) | AI-authored plugin phase | Admin capability-grant confirmation required for AI-authored installs, independent of marketplace curation |
| No plugin-id namespace (Pitfall 12) | Backend-persisted plugin registry phase | Identity enforced as `(publisher_company_id, id, version)`; `builtin` origin unreachable via any install/publish API |
| Marketplace assumes network reachability, breaks on-prem (Pitfall 13) | Marketplace publish/review-gate phase | Explicit `deploymentCapabilities`-gated behavior for on-prem/air-gapped marketplace access, tested under `DEPLOYMENT_MODE=on-prem` |

## Sources

- Direct source inspection (HIGH confidence, this codebase): `apps/api/src/core/events/outbox.ts`, `apps/api/src/core/capabilities/index.ts`, `apps/api/src/core/auth/request-context.ts`, `apps/api/src/core/crypto/secretBox.ts`, `apps/api/src/domains/workflows/{workflows.service.ts,workflows.repository.ts}`, `database/migrations/027_workflows.sql`, `apps/api/src/domains/integrations/{integrations.service.ts,webhook.service.ts}`, `apps/api/src/domains/outlook/outlook.service.ts`, `apps/api/src/domains/marketplace/{marketplace.repository.ts,marketplace.types.ts}`, `apps/workspaces/src/lib/miniProgram/plugins/{sandbox.ts,manifest.ts,registry.ts}`.
- `.planning/PROJECT.md` (v7.0 milestone scope, key decisions, out-of-scope list).
- `.planning/AGENT-WORKSTREAMS.md` ("no parallel action systems," "App Store/package work remains blocked until the action/capability boundary is enforced").
- General industry knowledge (MEDIUM confidence, not re-verified via web search this pass): Node.js `vm` module is documented as not a security mechanism for untrusted code; OAuth refresh-token rotation races and webhook secret scoping are well-known integration pitfalls.

---
*Pitfalls research for: Mini Program v3 & Connector Lifecycle (Vectra Platform v7.0)*
*Researched: 2026-07-20*
