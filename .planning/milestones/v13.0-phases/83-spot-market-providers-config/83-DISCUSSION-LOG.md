# Phase 83: Spot Market Providers & Config - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-28
**Phase:** 83-Spot Market Providers & Config
**Areas discussed:** Data Architecture & Persistence, Provider Connectivity & Emulation, UI Configuration Surface, Credential Verification & Health Check

---

## Data Architecture & Persistence

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) Dedicated `spot_market_configs` table in PostgreSQL with tenant isolation (`company_id`), storing provider (`timocom`, `transporeon`), encrypted credentials (`secretBox`), environment mode (`mock`, `sandbox`, `production`), and provider-specific metadata. | ✓ |
| 2 | Leverage the existing generic `connector_definitions` and `connections` tables by registering `timocom` and `transporeon` as standard connectors. | |

**User's choice:** (Recommended) Dedicated `spot_market_configs` table in PostgreSQL with tenant isolation (`company_id`), storing provider (`timocom`, `transporeon`), encrypted credentials (`secretBox`), environment mode (`mock`, `sandbox`, `production`), and provider-specific metadata.
**Notes:** Provides clean domain separation, explicit types, and direct integration with downstream rate intelligence (Phase 84) and waterfall auto-publishing (Phase 85).

---

## Provider Connectivity & Emulation

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) Built-in Simulation / Mock mode alongside real API keys: Allow workspaces to toggle between Simulation, Sandbox, and Production so testing Phase 84 rate intelligence and Phase 85 auto-publishing works immediately without external enterprise exchange contracts. | ✓ |
| 2 | Strict real API credentials only: Only accept actual API keys/secrets and validate strictly against external sandbox/production endpoints. | |

**User's choice:** (Recommended) Built-in Simulation / Mock mode alongside real API keys: Allow workspaces to toggle between Simulation, Sandbox, and Production so testing Phase 84 rate intelligence and Phase 85 auto-publishing works immediately without external enterprise exchange contracts.
**Notes:** Crucial for CI, staging, and live demo environments without enterprise Timocom/Transporeon contracts.

---

## UI Configuration Surface

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) In the `/integrations` hub under Transport Management / Spot Exchanges with interactive config dialogs, plus a direct shortcut link from Control Tower / Dispatch settings. | ✓ |
| 2 | Exclusively in the `/integrations` hub page. | |
| 3 | Exclusively in a dedicated settings drawer within the Dispatch / Control Tower dashboard. | |

**User's choice:** (Recommended) In the `/integrations` hub under Transport Management / Spot Exchanges with interactive config dialogs, plus a direct shortcut link from Control Tower / Dispatch settings.
**Notes:** Centralized in integrations for IT/admin configuration, with high-visibility link directly in operational dispatch workflow.

---

## Credential Verification & Health Check

| Option | Description | Selected |
|--------|-------------|----------|
| 1 | (Recommended) Save with on-demand "Test Connection" button: Validate format on save and allow dispatchers to trigger a ping/auth test anytime to verify credentials and update health status. | ✓ |
| 2 | Synchronous test-on-save: Require an immediate successful ping against the exchange API before allowing the credentials to be saved. | |

**User's choice:** (Recommended) Save with on-demand "Test Connection" button: Validate format on save and allow dispatchers to trigger a ping/auth test anytime to verify credentials and update health status.
**Notes:** Avoids blocking configuration if external vendor APIs have temporary hiccups or network latency during save.

---

## The Agent's Discretion

None

## Deferred Ideas

- Bid collection and reverse auction auto-booking (SPOT-05) deferred to v14.0+.
