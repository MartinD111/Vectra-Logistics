# Phase 41: Outlook + Webhooks Migration - Context

**Gathered:** 2026-07-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Retires the two hardcoded integration paths — Outlook and inbound webhooks — onto the generic connector lifecycle Phase 40 built (`connectors` domain: `connector_definitions`, `connections`, `connection_logs`), with no parallel path left mounted. Covers CMIG-01 (Outlook OAuth2 extracted into a shared `connectors/oauth2.ts` helper, domain repointed at `connections`), CMIG-02 (per-connection encrypted webhook secrets replacing the global `SAMSARA_WEBHOOK_SECRET`/`GEOTAB_WEBHOOK_SECRET` env vars, with a negative cross-tenant test), and CMIG-03 (the legacy `integration_credentials` and `api_credentials` tables reconciled into `connections` via a numbered migration — next number is `034_...sql` — and retired, with `fleet/telematics.worker.ts` repointed at the reconciled table).

Out of scope (build on top of this phase, not in it): the new Gmail connector (Phase 42 — CMIG-04); any real Samsara/Geotab connect UI or actual third-party API calls (both stay "coming-soon" placeholders / mocked position sweeps); full OIDC beyond plain OAuth2 (DEF-07); `ENCRYPTION_KEY` rotation tooling (DEF-06, `key_id`/`key_version` stays reserved-but-inert).

</domain>

<decisions>
## Implementation Decisions

### Legacy Open Webhook Catch-All (found during research, not in original requirement text)
- **D-01:** Research surfaced a *second*, entirely unauthenticated inbound webhook surface beyond the one CMIG-02 names: `POST /api/webhooks/:provider` (`routes/webhookRoutes.ts` → `integrationsController.receiveWebhook` → `services/webhookService.ts`'s `WebhookService` class → `integrationRegistry` stub adapters for `FLEET_TELEMATICS`/`TMS`/etc., all TODO stubs, zero signature/secret verification). **Delete this entire dead path** — route, controller handler, `WebhookService` class, and `integrationRegistry` stub adapters — rather than leaving it mounted in parallel or folding it into the new lifecycle. Nothing real depends on it, and leaving an even-less-guarded open endpoint standing while closing the Samsara/Geotab spoofing gap would undermine CMIG-02's own goal and violate the project's "no parallel path" rule.
- **D-02:** This is distinct from `verifyTrustedPublicRequest` in `domains/integrations/webhook.service.ts` (JWT-based, used by `yard/gate.controller.ts` for ANPR/OCR gate webhooks) — that one is NOT part of this deletion, it's an unrelated concern sharing a file name.

### Outlook's Card UI & API Surface
- **D-03:** `OutlookCard.tsx` **keeps its bespoke look** — do not replace it with the generic `ConnectorCard.tsx` (built in Phase 40 for the Test Connector). Outlook has Outlook-specific UI needs (mailbox email display, calendar-sync button, Graph-specific status) that the generic card doesn't model. Repoint its data fetching at the new `connections`-backed API; keep the component. Mirrors Phase 40's D-06 precedent of not touching working, feature-specific UI without a concrete reason.
- **D-04:** `outlookService`/`outlookRepository` **stays as the stable interface** for `campaigns.service.ts` (`getFreshAccessToken`) and `email.worker.ts` (`listConnectedMailboxes`, `syncEmails`) — those callers do not change. Internally, `outlookService` delegates token storage/refresh to the `connectors` domain (`connections` table + the new `connectors/oauth2.ts` helper) instead of `integration_credentials`. No caller-side changes needed outside the `outlook` domain itself.

### Samsara/Geotab Catalog Entries & Telematics Consolidation
- **D-05:** Samsara/Geotab are currently "coming-soon" static placeholders in the Integrations Hub with no real connect UI — only `api_credentials` rows (if any) feed `telematics.worker.ts`'s mocked position sweep. Phase 41 **adds real `connector_definitions` catalog rows** for both (`auth_type='api_key'`) so migrated `api_credentials` rows land on a valid `connector_id` foreign key. **No UI change** — the Hub keeps showing them as "coming-soon"; this is the minimum needed to make the reconciliation migration referentially correct, not a scope-creep into a real Samsara/Geotab integration.
- **D-06:** `telematics.worker.ts`'s hand-rolled `decryptApiKey()` (a second, independent copy of AES-256-GCM logic distinct from `secretBox.ts`) is **consolidated onto `secretBox.decryptSecret()`** as part of repointing the worker at `connections` — one encryption implementation for the whole platform, avoiding crypto-path drift (e.g. `key_id`/`key_version` awareness landing in only one of two copies).

### Cutover Strategy for Existing Data
- **D-07:** The reconciliation migration **auto-copies existing rows** — every `integration_credentials` row (Outlook, including demo-mode ones) becomes a `connections` row; no company needs to reconnect Outlook post-migration. Consistent with the project's pattern of fixing forward without needless breakage (mirrors the v6.0 folder-move fix applied inline rather than deferred).
- **D-08:** Every existing Samsara/Geotab connection **gets a freshly-generated per-connection encrypted webhook secret at migration time** (not only new connections going forward) — this closes the cross-tenant webhook-spoofing gap for all companies immediately, matching `PITFALLS.md`'s explicit instruction to "fix at migration time, not deferred," rather than leaving already-connected companies on the old global env-var secret until they happen to reconnect.

### Claude's Discretion
- Exact shape/name of the negative cross-tenant webhook test (CMIG-02) — follow existing test conventions in the repo for the `connectors`/`integrations` domains.
- Exact column mapping from `integration_credentials`/`api_credentials` rows into `connections` (status value mapping, `connected_at` vs `created_at`, etc.) — infer from both tables' actual columns (see Code Context below) since `api_credentials` has no authoritative `CREATE TABLE` to diff against; the migration must define its schema from the code-inferred shape (`company_id, provider, credentials_json, status, id, updated_at` per `integrations.types.ts`'s `ApiCredentialRow`).
- Whether the migration also drops `integration_credentials`/`api_credentials` in the same migration file or a follow-up one — as long as both are fully retired with no parallel read/write path by the end of this phase (CMIG-03's explicit requirement).
- Exact `connectors/oauth2.ts` helper API surface extracted from `outlook.service.ts`'s `beginConnect`/`handleCallback`/`ensureFreshToken` — must add the row-level locking `ensureFreshToken()` currently lacks (Pitfall 10: no locking today, "loser of the race can end up with a dead token"), mirroring the Test Connector's `claimConnectionForRefresh` atomic-UPDATE pattern already built in Phase 40's `connectors.repository.ts`.
- Whether Samsara/Geotab's newly-created `connections` rows (D-05) get `enabled=true` matching their inferred prior state, or default to whatever `api_credentials.status` maps to.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone & Requirements
- `.planning/PROJECT.md` — v7.0 milestone goal, Five Engines framing (Integration Engine)
- `.planning/REQUIREMENTS.md` §"Connector Migration & Gmail Connector (CMIG)" — CMIG-01/02/03 full requirement text
- `.planning/ROADMAP.md` §"Phase 41: Outlook + Webhooks Migration" — goal, dependency on Phase 40, and the 3 success criteria this phase must satisfy
- `.planning/research/SUMMARY.md` (~lines 26, 65, 75, 133-137) — the shared `connectors/oauth2.ts` extraction plan, Outlook as "the reference/first connector migrated," Pitfall 9 (global webhook secrets), and the explicit Phase 41 delivery list ("`api_credentials` rows migrated in and the legacy table retired, not left mounted in parallel")
- `.planning/research/PITFALLS.md` — **Pitfall 8** (no `key_id`/`key_version` in `secretBox` envelope — reserved field stays inert this phase), **Pitfall 9** (lines 177-193, global not per-connection webhook secrets — the core driver of D-02/D-08 and the CMIG-02 negative test), **Pitfall 10** (line 200, `outlook.service.ts`'s unlocked `ensureFreshToken`/`refreshAccessToken` refresh race — must be fixed when extracting `connectors/oauth2.ts`), anti-pattern table (line 286, "never leave old webhook path mounted in parallel"), verification checklist (lines 331-332, 358 — explicit negative test requirement)

### Phase 40 (the lifecycle this phase migrates onto)
- `.planning/phases/40-connector-registry-foundation/40-CONTEXT.md` — D-01–D-10, especially D-06 ("`OutlookCard.tsx` stays completely untouched in Phase 40 — migrating Outlook is explicitly Phase 41's job") and the Claude's Discretion notes on `granted_action_kinds`/health-check locking this phase inherits
- `apps/api/src/domains/connectors/connectors.types.ts`, `.service.ts`, `.repository.ts`, `.controller.ts`, `.routes.ts` — the full lifecycle (`connect`, `ensureFreshToken`, `testConnection`, `runHealthCheckSweep`, `claimConnectionForRefresh`, `claimDueConnectionsForHealthCheck`) that Outlook/Samsara/Geotab must plug into
- `database/migrations/033_connector_registry.sql` — `connector_definitions`/`connections`/`connection_logs` schema (lines 16-82); `connections` has no separate `key_id`/`key_version` columns — those live inside `credentials_json`'s envelope

### Existing code being migrated/retired
- `apps/api/src/domains/outlook/outlook.service.ts` — `msConfig()` demo-mode gate (21-30), `beginConnect`/`handleCallback` OAuth2 flow (53-145), unlocked `ensureFreshToken` (311-342, the Pitfall 10 refresh race), `syncEmails` (238-309)
- `apps/api/src/domains/outlook/outlook.repository.ts` — current `integration_credentials WHERE provider_id='outlook'` reads/writes
- `database/extensions.sql` (lines 68-80) — `integration_credentials` table definition (no numbered migration — base/extension schema)
- `apps/api/src/domains/integrations/integrations.repository.ts` (lines 8-46) and `integrations.types.ts` (`ApiCredentialRow`, lines 6-17) — the only code-level definition of `api_credentials`' shape (no `CREATE TABLE` exists anywhere in migration history)
- `apps/api/src/workers/telematics.worker.ts` — `fetchActiveIntegrations()` (117-124, reads `api_credentials`), local `decryptApiKey()` (42-53, the duplicate crypto D-06 retires), mocked `fetchSamsaraPositions`/`fetchGeotabPositions` (69-113)
- `apps/api/src/domains/integrations/webhook.service.ts` — `verifySamsaraSignature`/`verifyGeotabSignature` (16-79), the real HMAC verification logic to generalize into per-connection secrets; also hosts `verifyTrustedPublicRequest` (unrelated, used by `yard/gate.controller.ts` — not touched, see D-02)
- `routes/webhookRoutes.ts`, `controllers/integrationsController.ts` (`receiveWebhook`, 210-241), `services/webhookService.ts` (`WebhookService` class + `integrationRegistry`) — the dead path deleted per D-01
- `apps/api/src/core/crypto/secretBox.ts` — `encryptSecret`/`decryptSecret`, the single encryption implementation D-06 consolidates onto
- `apps/api/src/domains/campaigns/campaigns.service.ts` (line 5, 47) and `apps/api/src/workers/email.worker.ts` (lines 16, 24) — Outlook callers preserved per D-04

### UI
- `apps/workspaces/src/components/integrations/OutlookCard.tsx` — kept as-is per D-03
- `apps/workspaces/src/components/integrations/ConnectorCard.tsx` — the generic card NOT used for Outlook (contrast case)
- `apps/workspaces/src/app/integrations/page.tsx` — `TAB_CATEGORIES` static Samsara/Geotab "coming-soon" entries (lines 51-86), unchanged per D-05

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/connectors/connectors.repository.ts`'s `claimConnectionForRefresh` (atomic single-UPDATE lock, ~lines 239-250) — the exact pattern to fix Outlook's currently-unlocked refresh race when extracting `connectors/oauth2.ts`.
- `apps/api/src/core/crypto/secretBox.ts` — the one encryption primitive every migrated credential (Outlook, Samsara, Geotab) now goes through.
- `apps/api/src/domains/connectors/connectors.service.ts`'s `ensureFreshToken`/`testConnection`/health-check sweep — direct precedent for how Outlook's OAuth2 refresh should be restructured once extracted.

### Established Patterns
- Domain layering: `[domain].controller.ts → .service.ts → .repository.ts → .types.ts → .routes.ts`, DTOs in `dto/` with Zod.
- Migration numbering: sequential, dense, no gaps through `033_connector_registry.sql` — Phase 41's migration is `034_....sql`.
- "No parallel path" is an established project rule (invoked repeatedly in PITFALLS.md and STATE.md's Key Decisions) — applies to both the legacy webhook catch-all (D-01) and the legacy credential tables (CMIG-03).

### Integration Points
- Backend: new `connectors/oauth2.ts` helper extracted from `outlook.service.ts`; `outlook.repository.ts` repointed at `connections`; `telematics.worker.ts` repointed at `connections` + `secretBox`; `integrations/webhook.service.ts`'s signature verification generalized to read per-connection secrets from `connections.credentials_json` instead of `process.env.SAMSARA_WEBHOOK_SECRET`/`GEOTAB_WEBHOOK_SECRET`; migration `034_....sql` reconciles + retires `integration_credentials`/`api_credentials`.
- Frontend: no new UI surfaces — `OutlookCard.tsx` repointed at new API responses; Samsara/Geotab Hub tiles unchanged.

</code_context>

<specifics>
## Specific Ideas

No visual mockups. The user's shaping concerns were: (1) don't leave any dead/parallel path standing — including a second, worse-guarded webhook surface found during research that wasn't in the original requirement text; (2) don't touch working feature-specific UI (OutlookCard) without a concrete reason, matching Phase 40's own precedent; (3) close the cross-tenant webhook-spoofing gap for *every* company immediately at migration time, not just new connections going forward, per PITFALLS.md's explicit instruction; (4) consolidate duplicate crypto code while touching telematics anyway, rather than leaving two independent AES-256-GCM implementations to drift.

</specifics>

<deferred>
## Deferred Ideas

- Real Samsara/Geotab connect UI and actual third-party API calls — stays "coming-soon"/mocked; only the catalog-row + data-reconciliation groundwork lands this phase, per D-05.
- Replacing `OutlookCard.tsx` with a fully generic `ConnectorCard.tsx` — explicitly rejected (D-03), not merely deferred.
- Folding the legacy webhook catch-all's category-handler dispatch into the new lifecycle — explicitly rejected in favor of deletion (D-01), not deferred.
- Gmail connector (CMIG-04), full OIDC (DEF-07), `ENCRYPTION_KEY` rotation tooling (DEF-06) — already scoped to later phases/v2 per REQUIREMENTS.md, confirmed still out of scope here.

### Reviewed Todos (not folded)
None — no todos matched Phase 41 (`gsd-sdk query todo.match-phase 41` returned 0 matches).

</deferred>

---

*Phase: 41-Outlook + Webhooks Migration*
*Context gathered: 2026-07-28*
