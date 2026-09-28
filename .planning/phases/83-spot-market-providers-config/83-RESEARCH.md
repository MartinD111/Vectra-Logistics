# Phase 83: Spot Market Providers & Config - Research

## 1. Requirement & Architecture Context
- **Requirement SPOT-01**: Workspaces can securely configure and store their own API credentials for external freight exchanges (Timocom, Transporeon).
- **Core Value**: Multi-tenant isolation, cryptographic safety at rest, and zero secret leakage across the API boundary, with seamless simulation/mock support for development and end-to-end integration testing.

## 2. Database Schema (`spot_market_configs`)
- **Table**: `spot_market_configs`
- **Columns**:
  - `id` (UUID, PRIMARY KEY DEFAULT `gen_random_uuid()`)
  - `company_id` (UUID, NOT NULL REFERENCES `companies(id)` ON DELETE CASCADE)
  - `provider` (TEXT, NOT NULL CHECK (`provider IN ('timocom', 'transporeon')`))
  - `environment` (TEXT, NOT NULL DEFAULT 'mock' CHECK (`environment IN ('mock', 'sandbox', 'production')`))
  - `credentials_enc` (TEXT, encrypted AES-256-GCM envelope via `secretBox.ts`)
  - `settings_json` (JSONB, NOT NULL DEFAULT `'{}'::jsonb`)
  - `is_enabled` (BOOLEAN, NOT NULL DEFAULT TRUE)
  - `status` (TEXT, NOT NULL DEFAULT 'unconfigured' CHECK (`status IN ('unconfigured', 'connected', 'error')`))
  - `last_health_check_at` (TIMESTAMPTZ, nullable)
  - `last_error` (TEXT, nullable)
  - `created_at` (TIMESTAMPTZ, DEFAULT `NOW()`)
  - `updated_at` (TIMESTAMPTZ, DEFAULT `NOW()`)
- **Constraints & Indexes**:
  - `CONSTRAINT uq_spot_market_configs_company_provider UNIQUE (company_id, provider)`
  - Indexes on `(company_id)`, `(provider)`, and `(company_id, status)`
- **Migration**: `database/migrations/083_spot_market_providers.sql`

## 3. Cryptographic Security & Masking
- In `apps/api/src/core/crypto/secretBox.ts`:
  - `encryptSecret(plaintext: string): string` returns self-describing JSON with IV, tag, and ciphertext.
  - `decryptSecret(envelopeJson: string): string` verifies GCM tag and returns plaintext.
- **Rules**:
  - Raw credentials (`api_key`, `client_secret`, password) are JSON stringified and encrypted before persistence.
  - Raw credentials are NEVER returned in GET responses.
  - Masking strategy:
    - Return `is_configured: boolean`.
    - Return non-sensitive metadata (`client_id` with middle characters masked e.g. `tim-***123`, `account_id`, `environment`, `status`, `last_health_check_at`).
    - If user updates settings without providing a new secret, preserve existing `credentials_enc`.

## 4. Provider Adapters & Emulation
- **Timocom Adapter**:
  - Authenticates via Smart Logistics System API / TC API key, Client ID, Client Secret, and Account ID.
  - Mock mode simulates auth latency (100-200ms) and returns verified status without hitting external networks.
  - Sandbox/production mode attempts token issuance / endpoint ping.
- **Transporeon Adapter**:
  - Authenticates via Ticontract / Shipper & Carrier OAuth2 client credentials (`client_id`, `client_secret`, `group_id`).
  - Mock mode simulates OAuth2 token exchange with deterministic token response.
  - Sandbox/production mode executes OAuth2 client_credentials grant against Transporeon auth servers.
- **Health Check / Test Connection Flow**:
  - `POST /api/v1/spot-market/configs/:provider/test`
  - Loads config row for `company_id`.
  - Decrypts credentials.
  - Dispatches to provider adapter `testConnection(credentials, environment)`.
  - Updates `last_health_check_at`, `status`, and `last_error`.
  - Returns result with latency and status to caller.

## 5. Frontend UI & Experience
- **Integrations Hub (`/integrations`)**:
  - Cards for Timocom and Transporeon displaying:
    - Exchange branding and badges.
    - Connection status (`Connected`, `Error`, `Unconfigured`).
    - Active environment (`Simulation`, `Sandbox`, `Production`).
    - Health check timestamp and error tooltip if in error state.
    - "Configure" button to open modal.
    - "Test Connection" button with inline loader.
  - Modal (`SpotExchangeModal.tsx`):
    - Environment toggle (Simulation / Mock, Sandbox / Staging, Production).
    - Provider-specific credential inputs with mask/unmask eye icon.
    - Direct "Test Connection" button inside modal to test before or after saving.
    - Enabled/disabled toggle.
- **Control Tower & Dispatch Integration**:
  - In `ControlTowerView.tsx`: Add a shortcut button in the header action bar ("Spot Exchanges" with Globe icon) linking to the configuration modal or tab.

## 6. Testing Strategy
- Unit tests for `secretBox` encryption/decryption in spot market repository.
- Unit tests for `TimocomAdapter` and `TransporeonAdapter` in mock and live error modes.
- Service tests for `saveConfig`, `getConfig`, `testConnection`, and credential masking.
- Controller and route tests verifying tenant scoping (cannot access other company's credentials) and 403 on missing auth.
