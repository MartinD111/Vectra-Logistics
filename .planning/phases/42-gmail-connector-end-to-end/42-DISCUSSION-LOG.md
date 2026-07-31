# Phase 42: Gmail Connector, End to End - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-31
**Phase:** 42-Gmail Connector, End to End
**Areas discussed:** Functional scope, Architecture placement, Health-check probe, Frontend card

---

## Functional Scope

| Option | Description | Selected |
|--------|-------------|----------|
| Pure lifecycle proof (recommended) | Only connect/refresh/health/enable-disable/logs touch the real Gmail API. No `action.connector.invoke` wiring, no email-sync/CRM feature. Matches CMIG-04's literal success criteria and research's framing of Gmail as proving "the OAuth2 half" only. | ✓ |
| Add one real action | Also wire `action.connector.invoke` to a real Gmail call (e.g. fetch profile), proving CONN-06 against a real provider instead of only the Test Connector's simulation. | |
| You decide | Let Claude/planner pick based on what's cheapest to implement cleanly during planning. | |

**User's choice:** Pure lifecycle proof (recommended)
**Notes:** No follow-up questions — user confirmed and moved to next area.

---

## Architecture Placement

| Option | Description | Selected |
|--------|-------------|----------|
| Extend generic connectors domain (recommended) | Add a real (`cfg.configured`) branch to `connectors.service.ts::connect()`/`testConnection()`, reusing `connectors/oauth2.ts` directly — fulfilling the `connect()` method's own code comment. No new `gmail.*` domain at all. | ✓ |
| Dedicated gmail domain | `gmail.service.ts`/`gmail.controller.ts`/`gmail.routes.ts` mirroring `outlook.service.ts`'s shape, reusing `connectors/oauth2.ts` + `connectorsRepository` internally — the precedent Phase 41 established for Outlook. | |
| You decide | Let the planner weigh effort vs. fit during planning. | |

**User's choice:** Extend generic connectors domain (recommended)
**Notes:** No follow-up questions — user confirmed and moved to next area.

---

## Health-Check Probe

| Option | Description | Selected |
|--------|-------------|----------|
| GET /gmail/v1/users/me/profile (recommended) | Mirrors Outlook's `GET /me` best-effort lookup — lightweight, read-only, minimal scope, directly proves the access token works against Google's API. | ✓ |
| Token introspection only | Treat the connection as healthy whenever `ensureFreshToken` succeeds, without an extra live Gmail API call. Cheaper, avoids needing any Gmail scope, but never proves the token works against Gmail's API. | |
| You decide | Let the planner/researcher pick the minimal-scope real endpoint during planning. | |

**User's choice:** GET /gmail/v1/users/me/profile (recommended)
**Notes:** No follow-up questions — user confirmed and moved to next area.

---

## Frontend Card

| Option | Description | Selected |
|--------|-------------|----------|
| Reuse generic ConnectorCard.tsx (recommended) | Consistent with the pure-lifecycle + generic-architecture decisions: Gmail has no mailbox/calendar-specific UI to show, so `<ConnectorCard connectorId="gmail" />` is the direct proof of "no Gmail-specific hardcoded path" — same component Test Connector already uses. | ✓ |
| Bespoke GmailCard.tsx | Mirror `OutlookCard.tsx`'s D-03 precedent even without a business-logic reason — e.g. to show the connected Gmail address like Outlook shows its mailbox. | |
| You decide | Let the planner pick based on what the OAuth connect button/redirect flow ends up needing from the UI. | |

**User's choice:** Reuse generic ConnectorCard.tsx (recommended)
**Notes:** All four areas confirmed the recommended option consistently; user then confirmed readiness to write context rather than exploring further gray areas.

---

## Claude's Discretion

- Exact Google OAuth2 endpoint URLs, scope string, and env var names (e.g. `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_REDIRECT_URI`) — deferred to research/planning per the ROADMAP's existing research flag.
- Whether the demo-mode-when-unconfigured fallback applies identically to Gmail — left to planning, expected to follow the same "always work without real credentials" pattern used elsewhere.
- `connector_definitions` catalog row values (`name`, `description`) for the `gmail` id.

## Deferred Ideas

None — discussion stayed within phase scope. No scope-creep ideas surfaced (user consistently picked the narrowest/most literal option at each decision point).
