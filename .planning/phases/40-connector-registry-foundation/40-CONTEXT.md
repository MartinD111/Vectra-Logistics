# Phase 40: Connector Registry Foundation - Context

**Gathered:** 2026-07-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Builds a generic, tenant-scoped connector catalog and connection lifecycle: per-tenant connections with `secretBox`-encrypted credentials (reserved `key_id`/`key_version`), enable/disable without losing credentials, a jittered lock-safe scheduled health check plus on-demand "test connection," a per-connection run/attempt log reusing the `workflow_run`/step-log shape, transparent OAuth2 token refresh guarded against races, and a connector-declared action set using the same capability model plugin installs use (Phase 35/37). Requirements: CONN-01 through CONN-06.

Since Outlook migration (Phase 41) and the new Gmail connector (Phase 42) don't land until later phases, this phase proves the full lifecycle — including OAuth2 refresh — against a purpose-built dev/QA "Test Connector," not a real provider.

Out of scope (build on top of this phase, not in it): migrating Outlook/webhooks onto this lifecycle (Phase 41 — CMIG-01/02/03); reconciling the legacy `integration_credentials`/`api_credentials` tables (Phase 41); building any real third-party connector like Gmail (Phase 42); any connector-specific business logic (Samsara/Geotab telematics calls stay stubbed in `integrations.service.ts`/`telematics.worker.ts` exactly as they are today).

</domain>

<decisions>
## Implementation Decisions

### Proof Connector
- **D-01:** The catalog is proven end-to-end by a single purpose-built **dev/QA "Test Connector"** — not Samsara, Geotab, or any real provider. This is the only way to exercise CONN-05 (OAuth2 refresh) in this phase, since every real candidate connector is either API-key-only (Samsara/Geotab) or not built until later phases (Outlook/Gmail).
- **D-02:** The Test Connector is **kept permanently** as a dev/QA fixture (not deleted after Phase 41/42 ship real connectors) — cheap to keep, useful for regression testing and demos of the lifecycle without needing real provider credentials.
- **D-03:** The Test Connector's connect/refresh/health-check flow is **fully simulated in-process, no real network calls** — mirrors Outlook's existing `msConfig().configured` demo-mode pattern (fake token issuance, fake refresh, fake health responses). Deterministic, works offline/on-prem/CI, no external dependency to keep alive or that could flake CI.

### UI Home
- **D-04:** Connection management **extends the existing `/integrations` Hub page** (`apps/workspaces/src/app/integrations/page.tsx`), reusing the `OutlookCard.tsx` visual pattern (status badge, connect/disconnect button, demo flag) for the Test Connector's card — not a new dedicated Connections page.
- **D-05:** The Hub's static `TAB_CATEGORIES` list **stays as-is** (still the source of marketing copy/icons/tabs for not-yet-built connectors like Samsara, Transporeon, etc.). Only the connector(s) actually present in the new DB-backed catalog (i.e. the Test Connector) get a real "Configure" button instead of the disabled placeholder. The Hub does **not** become fully catalog-API-driven in this phase — that's unnecessary work until more real connectors exist.
- **D-06:** `OutlookCard.tsx` and its backend (`outlook.service.ts`, the dedicated Outlook connection table) **stay completely untouched** in this phase — migrating Outlook onto the generic lifecycle/UI is explicitly Phase 41's job (CMIG-01). Touching it now would be scope creep.

### Health Status & Log Visibility
- **D-07:** Status/health is shown **inline on the connection's card**, mirroring `OutlookCard`'s badge pattern (e.g. Connected / Error / Needs re-auth pill) plus a "Test connection" button — no separate detail/log page per connection.
- **D-08:** The run/attempt log shows **only the latest run inline by default, with a small "view more" expander** for recent history — mirrors `automations/page.tsx`'s existing "Latest Manual Run + steps" inline block exactly (same shape, same level of density). Keeps the card compact; full history is opt-in via the expander, not a database-heavy full-table view.

### Disable & Re-auth UX
- **D-09:** Disable is a **toggle/switch distinct from "Disconnect"** — disconnect drops credentials (not what CONN-02 wants), the toggle does not. Toggling off **also pauses the jittered background health check** for that connection — no value in polling a connection the company deliberately turned off, and it avoids unnecessary provider API calls (real providers, once wired in later phases).
- **D-10:** When a background token refresh **itself fails** (not just "token expired, refresh due"), the status badge flips to a distinct **"Needs re-auth"** state and the card's action button swaps to a "Reconnect" call-to-action — mirrors `OutlookCard`'s existing connected/disconnected button-swap pattern, giving the user a guided path back rather than just a generic warning.

### Claude's Discretion
- Exact migration number (next after `032_plugin_marketplace_review.sql`) and table/column names for `connector_definitions`, `connections`, `connection_logs` (per `research/SUMMARY.md`'s Phase 40 delivery list).
- Exact shape of the per-connection capability grant (a `granted_action_kinds` array column on the connection row, mirroring Phase 37's `plugin_installs.granted_action_kinds`, vs. extending `installed_action_grants`) — follow whichever keeps `action.connector.invoke` (already reserved in `actions.types.ts`'s `ACTION_KINDS`) enforcement consistent with the plugin-install model.
- Exact health-check jitter/scheduling mechanism — mirror `dispatchDueEvents`'s claim-with-lock idiom (`locked_at`/`locked_by` columns, `SELECT ... FOR UPDATE SKIP LOCKED`) per Pitfall 10, not a bespoke lock.
- Exact `key_id`/`key_version` field shape added to the `secretBox` envelope (Pitfall 8) — reserved now, rotation tooling itself stays deferred (DEF-06).
- Exact Test Connector auth-type demo: whether it simulates OAuth2 only, or also an API-key path, to prove both CONN-01 credential shapes are handled generically.
- Exact route/DTO/controller/service/repository file layout for the new `connectors` domain, following the existing `[domain].controller.ts → .service.ts → .repository.ts → .types.ts → .routes.ts` convention.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone & Requirements
- `.planning/PROJECT.md` — v7.0 milestone goal, Five Engines framing (Integration Engine)
- `.planning/REQUIREMENTS.md` §"Connector Lifecycle (CONN)" — CONN-01 through CONN-06 full requirement text; also v2/Out-of-Scope table (`ENCRYPTION_KEY` rotation tooling deferred as DEF-06, full OIDC deferred as DEF-07, no new server-side sandbox)
- `.planning/ROADMAP.md` §"Phase 40: Connector Registry Foundation" — goal, dependency on Phase 35, and the 6 success criteria this phase must satisfy
- `.planning/research/SUMMARY.md` §"Phase 40: Connector Registry Foundation" (~line 127-131) — delivery list (`connector_definitions`, `connections`, `connection_logs` migration; `connectors` domain skeleton; `key_id`/`key_version` reservation; row-level lock on refresh; jittered health-check scheduling) and rationale ("fully-specified reference implementation already in the codebase to generalize from" — `outlook.service.ts`, `secretBox.ts`)
- `.planning/research/PITFALLS.md` — **Pitfall 8** (non-rotatable global `ENCRYPTION_KEY`, no `key_id` — reserve the field now), **Pitfall 9** (webhook/connector secrets must be per-connection, not global env vars — directly informs D-01 not reusing Samsara/Geotab's current global-secret pattern as-is), **Pitfall 10** (token-refresh races + health-check stampedes — row-level lock mirroring `event_outbox`'s `locked_at`/`locked_by`, jittered per-connection scheduling not fixed-interval cron)
- `.planning/STATE.md` — Phase 40 flagged as matching standard/existing patterns, can skip a dedicated research-phase pass (reference implementation already fully specified)

### Phase 35 (capability/deployment foundation this phase reuses)
- `.planning/phases/35-action-capability-foundation/35-CONTEXT.md` — capability grant model origin
- `apps/api/src/domains/actions/actions.types.ts` — `ACTION_KINDS` already reserves `'action.connector.invoke'` (line 7) as a fixed vocabulary entry; `InstalledActionGrantRow` shape (`tenant_id`, `action_kind`) is the company-wide precedent Phase 37 narrowed per-install
- `apps/api/src/domains/actions/actions.repository.ts` — idempotent invocation pattern (`ON CONFLICT (tenant_id, action_kind, idempotency_key) DO NOTHING`), the shape connector-triggered action invocations should follow

### Phase 37 (per-install capability grant — the model CONN-06 must reuse, not parallel)
- `.planning/phases/37-backend-plugin-registry-install/37-CONTEXT.md` — D-03 (per-install scoped grants), D-04 (explicit confirmation + re-confirmation on changed action set)
- `apps/api/src/domains/plugins/plugins.types.ts` — `granted_action_kinds: string[]` per-install grant column (line 44) — the concrete precedent for a connector's per-connection declared/granted action set

### Existing code to generalize from (per research's "fully-specified reference implementation" note)
- `apps/api/src/core/crypto/secretBox.ts` — `encryptSecret`/`decryptSecret`, `EncryptedEnvelope` (currently `{iv, tag, ciphertext}` with no `key_id`) — CONN-01's credential storage extends this envelope with a reserved `key_id`/`key_version` field
- `apps/api/src/domains/outlook/outlook.service.ts` — `msConfig()`'s configured/demo-mode branching (lines 21-30), OAuth2 authorize/token-exchange flow (lines 53-114+), the pattern D-03's simulated Test Connector demo mode mirrors
- `apps/api/src/domains/integrations/integrations.service.ts` + `apps/api/src/workers/telematics.worker.ts` — current Samsara/Geotab API-key credential flow via `api_credentials` table; explicitly NOT touched by this phase (stays stubbed, migrates in Phase 41)
- `apps/api/src/core/events` (`dispatchDueEvents`, outbox claim-with-lock idiom) — the exact locking pattern CONN-03's jittered/lock-safe health-check scheduler and CONN-05's refresh-race guard must mirror (per Pitfall 10)
- `apps/api/src/domains/workflows/workflows.types.ts` — `WorkflowRunRow`/`WorkflowRunStepRow` shape CONN-04's `connection_logs` must reuse rather than inventing a new logging shape
- `apps/api/src/workers/eventOutbox.worker.ts` / `telematics.worker.ts` — BullMQ repeatable-job scheduling pattern (`queue.add(..., { repeat: { every }, jobId, removeOnComplete, removeOnFail })`) the health-check scheduler extends, adding per-connection jitter

### UI patterns to reuse
- `apps/workspaces/src/app/integrations/page.tsx` — existing static "Integrations Hub" (`TAB_CATEGORIES`, `IntegrationCard`, `AuthBadge`, `StatusBadge`) — D-04/D-05's extension point
- `apps/workspaces/src/components/integrations/OutlookCard.tsx` — connect/disconnect button pattern, status badge, demo flag — the exact visual/interaction pattern D-04/D-07/D-10 reuse for the new generic connection card
- `apps/workspaces/src/app/automations/page.tsx` (lines ~110-123) — "Latest Manual Run + steps" inline block — the exact pattern D-08's run/attempt log reuses

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/core/crypto/secretBox.ts` — encryption primitive every connector credential uses; extend the envelope, don't replace it.
- `apps/api/src/domains/outlook/outlook.service.ts`'s demo-mode pattern — direct precedent for the Test Connector's fully-simulated flow (D-03).
- `apps/api/src/core/events` outbox claim-with-lock idiom — direct precedent for CONN-03's jittered, lock-safe health-check claim.
- `apps/api/src/domains/workflows/workflows.types.ts` run/step-log shape — direct precedent for `connection_logs` (CONN-04).
- `apps/workspaces/src/components/integrations/OutlookCard.tsx` — direct visual/interaction precedent for the new connection card.
- `apps/workspaces/src/app/automations/page.tsx`'s inline run summary — direct precedent for D-08.

### Established Patterns
- Domain layering: `[domain].controller.ts → .service.ts → .repository.ts → .types.ts → .routes.ts`, DTOs in `dto/` with Zod — the new `connectors` domain follows this exactly.
- BullMQ repeatable-job scheduling (`telematics.worker.ts`/`eventOutbox.worker.ts`) — health-check scheduler extends this, adding per-connection jitter instead of a single fixed-interval sweep.
- Fixed `ActionKind` vocabulary (`actions.types.ts`) already reserves `action.connector.invoke` — CONN-06 wires connector-declared actions into this existing enum, not a new parallel vocabulary.

### Integration Points
- Backend: new `connectors` domain + migration (`connector_definitions`, `connections`, `connection_logs`); `secretBox`'s `EncryptedEnvelope` gains `key_id`/`key_version`; a new BullMQ worker/scheduler for jittered health checks mirroring `telematics.worker.ts`'s shape but claim-with-lock per Pitfall 10.
- Frontend: `apps/workspaces/src/app/integrations/page.tsx` gains one real "Configure" card (Test Connector) reusing `OutlookCard.tsx`'s pattern; a new `connectors.api.ts` client module following the existing `outlook.api.ts`-style thin-wrapper convention.

</code_context>

<specifics>
## Specific Ideas

No visual mockups referenced. The user's shaping concerns were entirely about reuse and proof-of-concept scoping: (1) prove the lifecycle — especially OAuth2 refresh — against a permanent, fully-simulated dev Test Connector rather than half-wiring a real provider prematurely; (2) reuse the existing Integrations Hub page and OutlookCard visual pattern instead of building new UI surfaces; (3) keep the run/attempt log as compact as the existing automations page's inline "latest run" block; (4) disable is a toggle that pauses health checks, distinct from disconnect; (5) failed refresh gets its own "Needs re-auth" state with a guided reconnect action, mirroring Outlook's existing button-swap pattern.

</specifics>

<deferred>
## Deferred Ideas

None beyond what REQUIREMENTS.md already places in Phase 41/42 (Outlook/webhook migration, legacy table reconciliation, Gmail connector) and v2/Out-of-Scope (`ENCRYPTION_KEY` rotation tooling, full OIDC) — discussion stayed within phase scope.

### Reviewed Todos (not folded)
None — no todos matched Phase 40 (`gsd-sdk query todo.match-phase 40` returned 0 matches).

</deferred>

---

*Phase: 40-Connector Registry Foundation*
*Context gathered: 2026-07-27*
