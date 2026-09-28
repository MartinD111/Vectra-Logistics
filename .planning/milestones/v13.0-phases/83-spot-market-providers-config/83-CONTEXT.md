# Phase 83: Spot Market Providers & Config - Context

**Gathered:** 2026-09-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Implement multi-tenant encrypted storage, domain services, REST API, health checking, and management UI for external freight exchange providers (Timocom, Transporeon) per workspace (SPOT-01). Provides the foundational credential and provider registry for Phase 84 (Rate Intelligence) and Phase 85 (Waterfall Auto-Publishing).

</domain>

<decisions>
## Implementation Decisions

### Data Persistence & Schema (D-01)
- Dedicated `spot_market_configs` table in PostgreSQL with tenant isolation (`company_id`).
- Unique per `(company_id, provider)` with supported providers: `'timocom'` and `'transporeon'`.
- Columns:
  - `id`: UUID PRIMARY KEY DEFAULT `gen_random_uuid()`
  - `company_id`: UUID NOT NULL REFERENCES `companies(id)` ON DELETE CASCADE
  - `provider`: TEXT NOT NULL CHECK (`provider IN ('timocom', 'transporeon')`)
  - `environment`: TEXT NOT NULL DEFAULT 'mock' CHECK (`environment IN ('mock', 'sandbox', 'production')`)
  - `credentials_enc`: TEXT (encrypted JSON envelope using `secretBox`)
  - `settings_json`: JSONB NOT NULL DEFAULT '{}'::jsonb (stores provider metadata such as account/client IDs, default equipment preferences, etc.)
  - `is_enabled`: BOOLEAN NOT NULL DEFAULT true
  - `status`: TEXT NOT NULL DEFAULT 'unconfigured' CHECK (`status IN ('unconfigured', 'connected', 'error')`)
  - `last_health_check_at`: TIMESTAMPTZ
  - `last_error`: TEXT
  - `created_at`, `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()

### Cryptographic Security (D-02)
- Plaintext credentials (e.g. client secrets, API tokens, account passwords) are encrypted using Vectra's established `secretBox.ts` (AES-256-GCM self-describing envelope with IV and authentication tag).
- Credentials never cross the API boundary to the browser in plaintext; GET responses return sanitized/masked metadata (`is_configured: boolean`, `masked_client_id: string`, `environment`, `status`, etc.).

### Provider Connectivity & Emulation (D-03)
- First-class `mock` / simulation mode alongside `sandbox` and `production`.
- Allows workspaces without active commercial API contracts with Timocom/Transporeon to develop, test, and demo spot market functionality seamlessly.
- Mock mode returns deterministic successful handshakes and valid mock auth states.

### Frontend Management UI (D-04)
- Integrations hub (`/integrations`): Add interactive configuration cards for Timocom and Transporeon under a dedicated "Spot Market Exchanges" category or within "Transport Management".
- Card displays provider status badge (`Connected`, `Error`, `Unconfigured`), active environment (`Simulation`, `Sandbox`, `Production`), and timestamp of last health check.
- Credential modal/drawer allows updating credentials, selecting environment, and toggling active status.
- Direct shortcut/link placed in Dispatch / Control Tower settings to quickly jump to exchange configuration.

### Credential Testing & Health Check (D-05)
- Dedicated test endpoint: `POST /api/v1/spot-market/configs/:provider/test`.
- Decrypts credentials in backend, performs an authentication handshake (or mock handshake if in simulation mode), records outcome in `spot_market_configs`, and returns connection status.
- UI features an on-demand "Test Connection" button with loading spinner and feedback toast/badge.

### The Agent's Discretion
- Idempotent migration numbered `083_spot_market_providers.sql`.
- Modular provider adapter structure (`TimocomProvider`, `TransporeonProvider`) in a new backend domain (`apps/api/src/domains/spot/` or `apps/api/src/domains/tendering/spot/`).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Architecture & Rules
- `.planning/PROJECT.md` — Project context, active milestone v13.0, and architectural boundaries.
- `.planning/REQUIREMENTS.md` — Requirement SPOT-01 definition and milestone scope.
- `.planning/ROADMAP.md` — Phase 83-86 breakdown.

### Security & Crypto
- `apps/api/src/core/crypto/secretBox.ts` — AES-256-GCM symmetric encryption/decryption functions (`encryptSecret`, `decryptSecret`).

### Backend Conventions
- `apps/api/src/domains/tendering/` — Tendering and dispatch architecture (Phase 81 waterfall state machine, carrier ranking, margin engine).
- `apps/api/src/domains/connectors/` — Reference pattern for connector credentials and health checks.
- `database/migrations/082_waterfall_tendering_state_machine.sql` — Preceding migration pattern.

### Frontend Conventions
- `apps/workspaces/src/app/integrations/page.tsx` — Integrations catalog page structure and category tabs.
- `apps/workspaces/src/components/integrations/ConnectorCard.tsx` — Connection card UI pattern with status badges and test buttons.

</canonical_refs>

<code_context>
## Existing Code Insights

### Established Patterns
- AES-256-GCM storage via `secretBox.ts` requiring 64-char hex key in `ENCRYPTION_KEY`.
- Multi-tenancy via `company_id` foreign keys and strict tenant scoping in queries.
- DDD domain organization: router, controller, service, repository, and zod DTOs.
- React Query hooks (`useQuery`, `useMutation`) with typed API fetchers in `apps/workspaces/src/lib/api/`.

</code_context>

<specifics>
## Specific Ideas

- Supported providers: Timocom (`timocom`) and Transporeon (`transporeon`).
- Environment switcher: `mock` (default for development/demo), `sandbox`, `production`.
- In mock mode, authentication tests always succeed with simulated latency (100-300ms) to verify UI feedback.

</specifics>

<deferred>
## Deferred Ideas

- **SPOT-05**: Bid collection and reverse auction auto-booking deferred to v14.0+.
- Dynamic rate retrieval (SPOT-02) deferred to Phase 84.
- Automated load dispatch upon waterfall exhaustion (SPOT-03) deferred to Phase 85.

</deferred>

---

*Phase: 83-spot-market-providers-config*
*Context gathered: 2026-09-28*
