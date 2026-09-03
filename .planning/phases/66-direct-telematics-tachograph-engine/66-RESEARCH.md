# Phase 66: Direct Telematics & Tachograph Engine - Research

## Context and Goal
The goal of Phase 66 is to build the direct telematics ingestion and tachograph compliance engine for Vectra. It fulfills requirements `TELEM-01`, `TELEM-02`, and `TELEM-03`:
1. **TELEM-01**: Ingest live telematics feeds from Samsara and Geotab via low-latency push webhooks with periodic polling fallback, retaining deterministic zero-config demo telemetry when no integration credentials exist.
2. **TELEM-02**: Automatically detect geofence entries and exits to transition assigned load stop statuses (`arrived`, `departed`, `delivered`) and record actual timestamps, while strictly respecting manual dispatcher overrides.
3. **TELEM-03**: Calculate real-time driver tachograph compliance according to EU Regulation EC 561-2006 (continuous driving, daily limits, weekly limits, remaining times, warning thresholds, and violation states) and surface these indicators to dispatchers.

## Existing Code & Architecture Analysis

### 1. Webhook Ingestion & Provider Parsing
- **`apps/api/src/domains/connectors/webhooks/index.ts`**:
  - Exposes `POST /api/v1/connectors/webhooks/:provider`.
  - Dispatches to `validateAndParseSamsara` and `validateAndParseGeotab`.
  - Currently handles `manual_override` checks and emits `load.location.updated` via `emitToRoom('company:' + companyId)`.
  - **Enhancement needed**:
    - When a webhook arrives with `vehicleId` or `driverId`, locate active assigned loads and stops in `collection_records`.
    - If geofence is entered, transition stop status from `pending` to `arrived` (unless `manual_override: true`) and record `actual_arrival`.
    - If geofence is exited, transition stop status to `departed` (or `delivered` if destination stop) and record `actual_departure`.
    - Emit both `stop.status.updated` and `load.location.updated` events.

### 2. Polling Fallback Worker
- **`apps/api/src/workers/telematics.worker.ts`**:
  - Runs a BullMQ worker querying active integrations from `connections` where `connector_id IN ('samsara', 'geotab')`.
  - Decrypts credentials with `extractApiKey(credentialsJson)`.
  - Has placeholder adapters (`fetchSamsaraPositions` and `fetchGeotabPositions`).
  - **Enhancement needed**:
    - Support live polling sweep that matches fetched location fixes to active loads and triggers geofence calculations (proximity within 200m or stop coordinates) for tenants without webhook endpoints configured.

### 3. AETR / EC 561-2006 Tachograph Compliance Engine
- **`apps/api/src/domains/fleet/telematics.service.ts`**:
  - Implements:
    - Continuous driving limit: 270 min (4.5 h) -> 45 min mandatory break.
    - Daily driving limit: 540 min (9 h).
    - Weekly driving limit: 3360 min (56 h).
    - Warning window: 30 min buffer.
    - `aetrFor(continuous, daily, weekly)` helper producing `AetrStatus` (`'ok'` | `'warning'` | `'violation'`).
  - Serves `getSnapshot(companyId)` with vehicles, routes, ETAs, and AETR calculations.
  - **Enhancement needed**:
    - Expose driver-level AETR calculation helper so dispatch assignment flows (`LoadBuilderDrawer`) can query driver hours prior to dispatch.
    - Add endpoint `GET /api/v1/fleet/telematics/drivers/:id/compliance` or integrate driver AETR directly into fleet/assignment queries.

### 4. Dispatch Workspace UI Integration
- **`apps/workspaces/src/components/projectPage/FleetTelematicsBlock.tsx`**:
  - Already displays vehicle cards with route, progress bar, ETA, and AETR badge.
  - Enhance styling to cleanly distinguish OK (`emerald`), Warning (`amber`), and Violation (`rose`).
- **`apps/workspaces/src/components/dispatch/LoadBuilderDrawer.tsx`**:
  - Add driver tachograph hours and status pill to the driver selector / assignment section so dispatchers know immediately if a driver is near their driving limit before assigning.

## Threat Modeling & Security (ASVS L1)
- **Threat (T-66-01): Webhook Forgery & Unauthorized Status Mutation**:
  - *Risk:* An attacker sends forged webhook calls to artificially mark stops as arrived/delivered or manipulate telemetry.
  - *Mitigation:* Webhook endpoints validate provider signatures (`x-samsara-signature` / `x-geotab-signature`) against encrypted tenant secrets.
- **Threat (T-66-02): Telematics Credential Exposure**:
  - *Risk:* Samsara or Geotab API keys are logged or leaked during background sweeps.
  - *Mitigation:* Decryption via `secretBox` happens only in memory within the worker; credentials are never written to logs or emitted over WebSockets.
- **Threat (T-66-03): Dispatcher Manual Override Tampering**:
  - *Risk:* Flaky GPS or stale telematics pings revert a dispatcher's manual stop status change.
  - *Mitigation:* Explicit check for `props.manual_override === true` on the stop collection record; automated updates are rejected if manually overridden.
- **Threat (T-66-04): Tenant Boundary Isolation**:
  - *Risk:* Webhook or telematics poll matches vehicles or loads from another company.
  - *Mitigation:* Queries to `collection_records` always scope by `company_id`.

## Validation Architecture
- **Automated Unit & Integration Tests**:
  - `apps/api/src/domains/connectors/webhooks/telematics.webhooks.test.ts`:
    - Webhook parsing for entry and exit events.
    - Geofence arrival triggering stop update to `arrived` with `actual_arrival`.
    - Geofence departure triggering stop update to `departed` with `actual_departure`.
    - Manual override precedence (status remains unchanged when `manual_override === true`).
  - `apps/api/src/domains/fleet/telematics.service.test.ts`:
    - AETR compliance calculation unit tests:
      - Continuous driving: 200m -> OK; 250m -> Warning; 271m -> Violation.
      - Daily driving: 500m -> OK; 520m -> Warning; 541m -> Violation.
      - Weekly driving: 3300m -> OK; 3365m -> Violation.
      - Correct selection of `next_rest` (`break_45min` vs `daily_rest`).
  - `apps/api/src/workers/telematics.worker.test.ts`:
    - Active integration querying from `connections`.
    - Safe credential decryption.
- **Type Checking**:
  - Run `npx tsc --noEmit` in `apps/api` and `apps/workspaces`.
