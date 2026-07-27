# Phase 40: Connector Registry Foundation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-27
**Phase:** 40-Connector Registry Foundation
**Areas discussed:** Proof connector strategy, UI home for connections, Health status & log visibility, Disable & re-auth UX

---

## Proof Connector Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| One dev-only test connector | Purpose-built 'Test Connector' exercising every CONN requirement including OAuth2 refresh, with zero risk of half-wiring a real provider | ✓ |
| Samsara + Geotab as real catalog entries | Promotes the two 'Coming Soon' telematics integrations into real cataloged connectors (API-key only, no OAuth2 proof) | |
| Both — test connector plus Samsara/Geotab | Test connector proves OAuth2; Samsara/Geotab cataloged as a bonus, telematics calls stay stubbed | |

**User's choice:** One dev-only test connector.
**Notes:** Follow-up decided the Test Connector is kept permanently (not deleted after Phase 41/42) as a dev/QA fixture, and simulates connect/refresh/health-check fully in-process with no real network calls — mirroring Outlook's existing demo-mode pattern.

| Follow-up: retire or keep? | Description | Selected |
|--------|-------------|----------|
| Keep permanently | Stays as a lightweight dev/QA fixture, useful for regression testing and demos | ✓ |
| Remove after Phase 42 | Treated as scaffolding, deleted via follow-up cleanup once a real connector proves the lifecycle | |

| Follow-up: simulated or real network? | Description | Selected |
|--------|-------------|----------|
| Fully simulated, no network | Mirrors Outlook's demo-mode pattern; deterministic, works offline/on-prem/CI | ✓ |
| Real network calls to a throwaway OAuth2 provider | Higher-fidelity but adds external dependency and CI flakiness risk | |

---

## UI Home for Connections

| Option | Description | Selected |
|--------|-------------|----------|
| Extend existing /integrations Hub page | Turn disabled 'Coming Soon' cards into real 'Configure' flows reusing OutlookCard.tsx pattern | ✓ |
| New dedicated Connections page | Fresh page/section separate from the marketing-style Hub | |

**User's choice:** Extend existing /integrations Hub page.

| Follow-up: static or dynamic Hub? | Description | Selected |
|--------|-------------|----------|
| Keep static list, wire only cataloged entries | TAB_CATEGORIES stays as-is; only cataloged connector(s) get a real Configure button | ✓ |
| Make the Hub fully catalog-driven now | Replace TAB_CATEGORIES with a live fetch from the connector catalog API | |

| Follow-up: OutlookCard treatment? | Description | Selected |
|--------|-------------|----------|
| Leave OutlookCard untouched | Outlook stays on its own hardcoded service/table; migration is Phase 41's job | ✓ |
| Fold Outlook into the generic connection list visually now | Restyle Outlook's card to match the new generic component ahead of the Phase 41 data migration | |

---

## Health Status & Log Visibility

| Option | Description | Selected |
|--------|-------------|----------|
| Inline on the card, mirroring OutlookCard + automations pattern | Status badge, test button, expandable latest-run section | ✓ |
| Separate detail/log page per connection | Full history paginated table on its own route | |

**User's choice:** Inline on the card.

| Follow-up: log depth? | Description | Selected |
|--------|-------------|----------|
| Last run only, plus a small 'view more' expander | Mirrors automations/page.tsx exactly; compact card | ✓ |
| Last 5-10 attempts always visible | Denser card, more history up front | |

---

## Disable & Re-auth UX

| Option | Description | Selected |
|--------|-------------|----------|
| Toggle/switch + pause health checks | Distinct from Disconnect; disabling also pauses the scheduled health check | ✓ |
| Toggle/switch, health checks keep running | Status stays fresh the moment it's re-enabled | |

**User's choice:** Toggle/switch + pause health checks.

| Follow-up: re-auth prompt UX? | Description | Selected |
|--------|-------------|----------|
| Status badge flips to 'Needs re-auth' + inline reconnect button | Mirrors OutlookCard's connected/disconnected button-swap pattern | ✓ |
| Status badge only, no dedicated reconnect action | Simpler to build, less guided | |

---

## Claude's Discretion

- Exact migration number and table/column names for `connector_definitions`, `connections`, `connection_logs`.
- Exact shape of the per-connection capability grant (array column vs. extending `installed_action_grants`).
- Exact health-check jitter/scheduling/lock mechanism (mirroring `dispatchDueEvents`'s claim-with-lock idiom).
- Exact `key_id`/`key_version` field shape added to the `secretBox` envelope.
- Exact Test Connector auth-type demo scope (OAuth2 only vs. also an API-key path).
- Exact route/DTO/controller/service/repository file layout for the new `connectors` domain.

## Deferred Ideas

None — discussion stayed within phase scope. Outlook migration, legacy table reconciliation, and the Gmail connector remain explicitly Phase 41/42 work, not deferred-but-considered items from this discussion.
