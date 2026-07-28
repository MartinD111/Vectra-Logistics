# Phase 41: Outlook + Webhooks Migration - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-28
**Phase:** 41-Outlook + Webhooks Migration
**Areas discussed:** Legacy open webhook catch-all, Outlook's card UI, Samsara/Geotab catalog entries, Existing Outlook connections at cutover

---

## Legacy Open Webhook Catch-All

| Option | Description | Selected |
|--------|-------------|----------|
| Delete it entirely | Dead/stub code with zero real verification; leaving it mounted undermines CMIG-02's own goal | ✓ |
| Leave it completely untouched | Treat as unrelated legacy surface outside CMIG-01/02/03's literal scope | |
| Migrate it onto the connector lifecycle too | Fold category-handler dispatch into per-connection secret model | |

**User's choice:** Delete it entirely.

| Option | Description | Selected |
|--------|-------------|----------|
| Delete the whole dead path | Route + controller + WebhookService class + integrationRegistry stubs all removed | ✓ |
| Delete only the route mount, keep the code | Unmount but leave files as unreferenced reference material | |

**User's choice:** Delete the whole dead path.
**Notes:** This is a second webhook surface (`/api/webhooks/:provider`) discovered during research, distinct from the Samsara/Geotab HMAC-verified path (`/api/integrations/webhooks/*`) that CMIG-02 names directly. Also distinct from `verifyTrustedPublicRequest` used by `yard/gate.controller.ts` — that stays untouched (unrelated concern, shares a file).

---

## Outlook's Card UI

| Option | Description | Selected |
|--------|-------------|----------|
| Keep OutlookCard.tsx as-is | Outlook-specific UI needs (mailbox display, calendar sync) don't fit the generic card | ✓ |
| Replace with generic ConnectorCard | Full unification on one card component | |

**User's choice:** Keep OutlookCard.tsx as-is.

| Option | Description | Selected |
|--------|-------------|----------|
| Keep outlookService as a thin wrapper | campaigns.service.ts/email.worker.ts keep calling outlookService; internals repoint at connections | ✓ |
| Repoint callers directly at connectors domain | outlookService shrinks to email-parsing logic only | |

**User's choice:** Keep outlookService as a thin wrapper.
**Notes:** Mirrors Phase 40's D-06 precedent of not touching working, feature-specific UI/callers without a concrete reason.

---

## Samsara/Geotab Catalog Entries

| Option | Description | Selected |
|--------|-------------|----------|
| Add catalog rows, no UI change | Insert connector_definitions rows so migrated api_credentials rows have a valid FK; Hub UI stays "coming-soon" | ✓ |
| Pure data move, no catalog entries | Relax/drop the FK constraint, migrate raw data only | |
| Skip entirely — no data to migrate | First confirm whether api_credentials has any real rows at all | |

**User's choice:** Add catalog rows, no UI change.

| Option | Description | Selected |
|--------|-------------|----------|
| Consolidate onto secretBox | Replace telematics.worker.ts's duplicate decryptApiKey() with secretBox.decryptSecret() | ✓ |
| Leave the duplicate as-is | Narrower change, defer crypto consolidation | |

**User's choice:** Consolidate onto secretBox.
**Notes:** `api_credentials` has no `CREATE TABLE` anywhere in migration history — only referenced in code (`integrations.repository.ts`, `telematics.worker.ts`). The reconciliation migration must infer its schema from `ApiCredentialRow` in `integrations.types.ts`.

---

## Existing Outlook Connections at Cutover

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-copy existing rows | Migration INSERTs a connections row per existing integration_credentials row — zero user action needed | ✓ |
| Force reconnect for everyone | Simpler migration but breaks already-working connections until reconnect | |

**User's choice:** Auto-copy existing rows.

| Option | Description | Selected |
|--------|-------------|----------|
| Generate secrets for all at migration time | Every existing Samsara/Geotab connection gets a fresh per-connection secret immediately | ✓ |
| Only new connections get per-connection secrets | Existing connections keep the global env-var secret until reconnect | |

**User's choice:** Generate secrets for all at migration time.
**Notes:** Matches PITFALLS.md's explicit instruction to "fix at migration time, not deferred" — closes the cross-tenant spoofing gap for all companies immediately rather than only prospectively.

---

## Claude's Discretion

- Exact shape/name of the CMIG-02 negative cross-tenant webhook test.
- Exact column mapping from `integration_credentials`/`api_credentials` into `connections` (status value mapping, timestamp fields).
- Whether the migration drops the legacy tables in the same file or a follow-up migration (both must be fully retired by phase end).
- Exact `connectors/oauth2.ts` helper API surface, including adding the row-level refresh lock Outlook currently lacks (Pitfall 10).
- Whether migrated Samsara/Geotab `connections` rows default `enabled=true` or map from `api_credentials.status`.

## Deferred Ideas

- Real Samsara/Geotab connect UI and actual third-party API calls — stays "coming-soon"/mocked this phase.
- Gmail connector (CMIG-04), full OIDC (DEF-07), `ENCRYPTION_KEY` rotation tooling (DEF-06) — already scoped elsewhere, confirmed out of scope here.
