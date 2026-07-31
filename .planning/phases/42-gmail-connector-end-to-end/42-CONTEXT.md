# Phase 42: Gmail Connector, End to End - Context

**Gathered:** 2026-07-31
**Status:** Ready for planning

<domain>
## Phase Boundary

A new Gmail connector is built entirely on the finished generic connector lifecycle (Phases 40-41), proving the seam works rather than becoming another special-cased path. In scope: catalog entry, real OAuth2 connect/refresh against Google, an on-demand + scheduled health check, enable/disable, and a visible run/attempt log (CMIG-04).

Out of scope (confirmed this discussion): any real Gmail business feature — no email reading/sync into CRM, no send-email action, no `action.connector.invoke` wiring. Research (`SUMMARY.md`) already frames Gmail as proving "the OAuth2 half" of the lifecycle only; CMIG-04's success criteria don't mention email content at all.

</domain>

<decisions>
## Implementation Decisions

### Functional Scope
- **D-01:** Gmail is a **pure connector-lifecycle proof** — connect/refresh/health-check/enable-disable/logs only. No `action.connector.invoke` wiring, no real Gmail API business call beyond the health-check probe (D-03), no email-sync/CRM feature. Matches CMIG-04's literal success criteria; keeps this phase's scope minimal and consistent with research's framing.

### Architecture Placement
- **D-02:** The real (non-demo) OAuth2 connect/refresh branch is added to the **generic `connectors` domain** (`connectors.service.ts`/`connectors.controller.ts`/`connectors.routes.ts`), not a dedicated `gmail.*` domain. This fulfills the `cfg.configured` branch `connectors.service.ts::connect()`'s own code comment already anticipates, and reuses `connectors/oauth2.ts` (`beginAuthorize`/`exchangeCode`/`ensureFreshToken`) directly. Deliberately different from Outlook's precedent (own domain) — Outlook needed its own domain because it has real business logic (email/calendar sync); Gmail, per D-01, doesn't, so there's no dedicated-domain seam left to justify.
- Because there's no dedicated `gmail.*` domain, Gmail's Google-specific pieces (authorize/token URLs, scopes, client id/secret/redirect env vars) live as a provider config passed into the shared `connectors/oauth2.ts` helper — not a copy-pasted OAuth implementation. Naming/wiring of that config (e.g. `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_REDIRECT_URI`, mirroring `MS_CLIENT_ID` etc.) is left to planning/research — see Claude's Discretion.

### Health-Check Probe
- **D-03:** The on-demand test-connection and scheduled health-check sweep call **`GET https://www.googleapis.com/gmail/v1/users/me/profile`** to prove a connection is genuinely healthy against Google's API — not just that the local token hasn't expired. Mirrors Outlook's `GET /me` best-effort lookup. Needs only a minimal read scope (e.g. `gmail.readonly` or `userinfo.email`) — no send/write scope required since D-01 rules out any send-email feature.
- Per D-01, this profile-fetch call is the **only** real Gmail API business call this phase makes anywhere in the code — it exists solely to make the health check meaningful, not as a first functional feature.

### Frontend Card
- **D-04:** Gmail's card in the Integrations Hub **reuses the fully generic `ConnectorCard.tsx`** (`<ConnectorCard connectorId="gmail" />`), the same component already used for the Test Connector. No bespoke `GmailCard.tsx`. Directly follows from D-01/D-02: with no mailbox-specific business feature and no dedicated domain, there's nothing for a bespoke card to show that the generic card doesn't already render (status badge, connect/disconnect, enable/disable toggle, test-connection button, run log). This deliberately does NOT repeat Phase 41's D-03 (`OutlookCard.tsx` stays bespoke) — that decision was driven by Outlook's real mailbox/calendar UI needs, which Gmail doesn't have.

### Claude's Discretion
- Exact Google OAuth2 endpoint URLs, scope string, and env var names (e.g. `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_REDIRECT_URI`) — confirm concrete API surface during research/planning, per the ROADMAP's existing research flag.
- Whether the demo-mode-when-unconfigured fallback (mirroring `MS_CLIENT_ID` unset → demo mode) applies identically to Gmail — left to planning, but should follow the same "always work without real credentials" pattern used everywhere else in this codebase unless research surfaces a reason not to.
- `connector_definitions` catalog row values (`name`, `description`, `demo_only=false`) for the `gmail` id — straightforward, no user input needed.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & Roadmap
- `.planning/ROADMAP.md` §"Phase 42: Gmail Connector, End to End" — goal, 3 success criteria, explicit research flag on Gmail's OAuth2 scope/API shape
- `.planning/REQUIREMENTS.md` §"Connector Migration & Gmail Connector (CMIG)" — CMIG-04 full requirement text

### Gmail-Specific Research (already committed to the repo)
- `docs/specs/modules/oauth-connections.md` §4 — the existing Gmail extraction recommendation: don't copy-paste `outlook.service.ts`, extract the generic OAuth2 shape (already done via `connectors/oauth2.ts` in Phase 41) and add Gmail as a thin provider-specific config. Also documents Google's OAuth2 endpoint URLs and candidate scopes referenced in D-03/discretion notes above.
- `.planning/research/SUMMARY.md` (~lines 89, 141, 155, 178) — Gmail chosen as the recommended proof connector; frames Phase 42 as proving only the OAuth2 half of the lifecycle
- `.planning/research/ARCHITECTURE.md` (~line 302) — Phase 42 build-order entry, depends on the generic OAuth helper Outlook already proved

### Prior Phase Precedent (Connector Lifecycle)
- `.planning/phases/40-connector-registry-foundation/40-CONTEXT.md` — D-01–D-10, the Test Connector's fully-simulated proof pattern (`connectors.service.ts`'s `simulateCredentials`/demo_only gating) that Gmail's real branch sits alongside
- `.planning/phases/41-outlook-webhooks-migration/41-CONTEXT.md` — D-03 (`OutlookCard.tsx` kept bespoke — the precedent D-04 above deliberately does NOT repeat), D-04 (`outlookService` stable interface pattern), D-05 (Samsara/Geotab catalog-row-only precedent for "coming soon" connectors — not applicable here since Gmail is fully real)

### Code — Shared Connector Lifecycle (reuse, do not duplicate)
- `apps/api/src/domains/connectors/oauth2.ts` — shared `beginAuthorize`/`exchangeCode`/`ensureFreshToken`, lock-guarded via `connectorsRepository.claimConnectionForRefresh`; Gmail's real OAuth2 branch must call into this, not hand-roll token exchange
- `apps/api/src/domains/connectors/connectors.service.ts` — `connect()` (lines ~52-85, already has a code comment anticipating this exact real-connector branch), `testConnection()`/`ensureFreshToken()`/`healthCheckOne()` (all currently gate on `demo_only` and explicitly no-op for real connectors — Gmail's branch must handle its own probe per D-03)
- `apps/api/src/domains/connectors/connectors.types.ts` — `ConnectionCredentials`, `ConnectorDefinitionRow`, `ConnectionRow` shapes to reuse as-is
- `database/migrations/033_connector_registry.sql`, `database/migrations/034_connector_reconciliation.sql` — `connector_definitions`/`connections`/`connection_logs` schema and existing catalog seed pattern (`INSERT INTO connector_definitions ... ON CONFLICT (id) DO NOTHING`) to follow for the new `gmail` migration row

### Code — Outlook Reference Implementation (pattern to study, not copy)
- `apps/api/src/domains/outlook/outlook.service.ts` — the "always work without real credentials" demo-mode gate pattern (`MS_CLIENT_ID`/`MS_CLIENT_SECRET`/`MS_REDIRECT_URI` unset → demo), for Discretion note on Gmail's equivalent env-var gate

### Code — Frontend
- `apps/workspaces/src/components/integrations/ConnectorCard.tsx` — the generic card Gmail reuses per D-04 (status badge, connect/disconnect, enable/disable toggle, test-connection button, run/log display)
- `apps/workspaces/src/app/integrations/page.tsx` (lines ~348-349) — where `<OutlookCard />` and `<ConnectorCard connectorId="test-connector" />` are currently rendered; Gmail's `<ConnectorCard connectorId="gmail" />` slots in alongside these

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `connectors/oauth2.ts`'s `OAuth2ProviderConfig`/`beginAuthorize`/`exchangeCode`/`ensureFreshToken` — designed to be parameterized per-provider; Gmail supplies its own config object, no new token-exchange code needed
- `ConnectorCard.tsx` — fully generic, driven entirely off `connector_definitions`/`connections` catalog data; needs zero changes to support Gmail
- `connectorsRepository` — all CRUD (catalog reads, connection upsert, log insert, claim-for-refresh lock) is already connector-agnostic

### Established Patterns
- Real connectors (as opposed to the Test Connector) are gated by a `demo_only` check at each of `connect()`/`testConnection()`/`healthCheckOne()` — every one of these currently either 404s or no-ops for non-`demo_only` connectors, so Gmail's real branch must be added at all three call sites, not just `connect()`
- `credentials_json` is always the encrypted `secretBox` envelope of a JSON blob shaped like `ConnectionCredentials`; no new storage mechanism should be introduced

### Integration Points
- `database/migrations/` — next-numbered migration file adds the `gmail` `connector_definitions` catalog row (`auth_type='oauth2'`, `demo_only=false`)
- `apps/workspaces/src/app/integrations/page.tsx` — add `<ConnectorCard connectorId="gmail" />` alongside the existing Test Connector card

</code_context>

<specifics>
## Specific Ideas

No specific UI/wording requests beyond reusing the existing generic card as-is. The user confirmed the "recommended" option at every decision point in this discussion — no deviation from the pattern already established by the Test Connector (Phase 40) and the generic-connectors precedent this phase intentionally leans into (as opposed to repeating Outlook's dedicated-domain shape).

</specifics>

<deferred>
## Deferred Ideas

None beyond what REQUIREMENTS.md/ROADMAP.md already scope out of this phase (real email-sync/CRM feature, `action.connector.invoke` wiring, full OIDC, `ENCRYPTION_KEY` rotation tooling) — discussion stayed within phase scope; no new scope-creep ideas surfaced.

### Reviewed Todos (not folded)
None — no todos matched Phase 42 (`gsd-sdk query todo.match-phase 42` returned 0 matches).

</deferred>

---

*Phase: 42-Gmail Connector, End to End*
*Context gathered: 2026-07-31*
