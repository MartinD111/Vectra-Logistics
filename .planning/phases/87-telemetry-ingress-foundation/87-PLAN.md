---
name: Telemetry Ingress Foundation
description: Setup telemetry parsers, postgres/redis storage, and ingestion endpoints
depends_on: []
wave: 1
files_modified:
  - database/migrations/081_vehicle_telemetry_ingress.sql
  - apps/api/src/domains/connectors/codecs/teltonikaCodec.ts
  - apps/api/src/domains/connectors/codecs/ruptelaCodec.ts
  - apps/api/src/domains/fleet/telematics.types.ts
  - apps/api/src/domains/fleet/telematics-ingress.repository.ts
  - apps/api/src/domains/fleet/telematics-ingress.service.ts
  - apps/api/src/domains/fleet/telematics-ingress.controller.ts
  - apps/api/src/domains/fleet/telematics-ingress.routes.ts
  - apps/api/src/domains/index.ts
---

# Phase 87: Telemetry Ingress Foundation

## Task 1: Database Migration (Storage Architecture)
<read_first>
- `apps/api/src/core/db/index.ts`
</read_first>
<action>
Create `database/migrations/081_vehicle_telemetry_ingress.sql`.
Write idempotent SQL:
`CREATE TABLE IF NOT EXISTS vehicle_telemetry_readings (id SERIAL PRIMARY KEY, company_id UUID NOT NULL, vehicle_id UUID, device_imei VARCHAR(255), timestamp TIMESTAMPTZ, lat NUMERIC, lng NUMERIC, speed_kmh INT, rpm INT, fuel_pct INT, fuel_rate_lh NUMERIC, odometer_km BIGINT, engine_hours NUMERIC, coolant_temp_c INT, is_idling BOOLEAN, dtc_codes JSONB, raw_payload TEXT, created_at TIMESTAMPTZ DEFAULT NOW());`
Add an explicit index: `CREATE INDEX IF NOT EXISTS idx_telemetry_company_vehicle_time ON vehicle_telemetry_readings (company_id, vehicle_id, timestamp DESC);`
`CREATE TABLE IF NOT EXISTS unmapped_telematics_devices (id SERIAL PRIMARY KEY, company_id UUID NOT NULL, device_imei VARCHAR(255) NOT NULL, last_seen_at TIMESTAMPTZ, last_payload TEXT, created_at TIMESTAMPTZ DEFAULT NOW());`
</action>
<acceptance_criteria>
- `grep -q "CREATE TABLE IF NOT EXISTS vehicle_telemetry_readings" database/migrations/081_vehicle_telemetry_ingress.sql`
- `grep -q "idx_telemetry_company_vehicle_time" database/migrations/081_vehicle_telemetry_ingress.sql`
</acceptance_criteria>

## Task 2: Binary Protocol Decoders
<read_first>
- `apps/api/src/domains/connectors/webhooks/samsara.ts`
</read_first>
<action>
Create `apps/api/src/domains/connectors/codecs/teltonikaCodec.ts` and `apps/api/src/domains/connectors/codecs/ruptelaCodec.ts`.
In `teltonikaCodec.ts`: export `function parseTeltonika(buffer: Buffer)`. Check identifier byte: if `0x08`, process as Codec 8; if `0x8E`, process as Codec 8 Extended. Map Engine RPM (ID 83), Fuel Level % (ID 84), Fuel Consumption Rate (ID 89), Total Odometer (ID 87), Coolant Temp (ID 115), and DTC (ID 241). Validate CRC-16.
In `ruptelaCodec.ts`: export `function parseRuptela(buffer: Buffer)`. Decode packet length, IMEI, Command ID, payload variables, and CRC. Map RPM (IO 30), Fuel Level % (IO 31), Total Odometer (IO 32), Fuel Consumption Rate (IO 33), and Coolant Temp (IO 36).
</action>
<acceptance_criteria>
- `grep -q "parseTeltonika" apps/api/src/domains/connectors/codecs/teltonikaCodec.ts`
- `grep -q "parseRuptela" apps/api/src/domains/connectors/codecs/ruptelaCodec.ts`
</acceptance_criteria>

## Task 3: Ingress Repository and Types
<read_first>
- `apps/api/src/domains/fleet/telematics.service.ts`
</read_first>
<action>
Create or update `apps/api/src/domains/fleet/telematics.types.ts` to include interfaces `TelemetryRecord` and `UnmappedDevice`.
Create `apps/api/src/domains/fleet/telematics-ingress.repository.ts`.
Export async functions `insertTelemetryReadings(companyId: string, records: TelemetryRecord[])` and `upsertUnmappedDevice(companyId: string, imei: string, payload: any)`.
Export async function `resolveImeiToVehicle(companyId: string, imei: string)`.
</action>
<acceptance_criteria>
- `grep -q "insertTelemetryReadings" apps/api/src/domains/fleet/telematics-ingress.repository.ts`
- `grep -q "resolveImeiToVehicle" apps/api/src/domains/fleet/telematics-ingress.repository.ts`
</acceptance_criteria>

## Task 4: Ingress Service & Real-time Event Emission
<read_first>
- `apps/api/src/core/realtime/bus.ts`
- `apps/api/src/core/redis/index.ts`
</read_first>
<action>
Create `apps/api/src/domains/fleet/telematics-ingress.service.ts`.
Implement `handleIngress(companyId: string, provider: string, rawPayload: Buffer | any)`. 
1. Use codecs to parse the rawPayload based on provider (teltonika, ruptela, or generic json). 
2. Call `resolveImeiToVehicle`. 
3. If mapped, call `insertTelemetryReadings`, update Redis cache at `telemetry:vitals:{companyId}:{vehicleId}` with 24-hour TTL, and `emitToRoom(\`company:\${companyId}\`, 'telematics.ping.received', { vehicleId, data })`. 
4. If unmapped, call `upsertUnmappedDevice`.
Implement `getIngressHealth(companyId: string)` calculating ingestion throughput, packet loss, and offline/online roster.
</action>
<acceptance_criteria>
- `grep -q "handleIngress" apps/api/src/domains/fleet/telematics-ingress.service.ts`
- `grep -q "emitToRoom" apps/api/src/domains/fleet/telematics-ingress.service.ts`
</acceptance_criteria>

## Task 5: Ingress Routing and Controllers
<read_first>
- `apps/api/src/domains/fleet/telematics.routes.ts`
- `apps/api/src/domains/index.ts`
</read_first>
<action>
Create `apps/api/src/domains/fleet/telematics-ingress.controller.ts`. Add `receiveWebhook` handler that reads `req.headers['x-telematics-secret']` or `req.query.token` to resolve company ID. Pass `req.body` to `telematics-ingress.service.ts`.
Add `healthCheck` handler for `/api/v1/telematics/ingress/health`.
Create `apps/api/src/domains/fleet/telematics-ingress.routes.ts`. Mount `POST /:provider` (no JWT auth, only secret auth) and `GET /health` (requires standard JWT auth).
Import and mount the ingress router in `apps/api/src/domains/fleet/telematics.routes.ts` or `apps/api/src/domains/index.ts`.
</action>
<acceptance_criteria>
- `grep -q "/:provider" apps/api/src/domains/fleet/telematics-ingress.routes.ts`
- `grep -q "x-telematics-secret" apps/api/src/domains/fleet/telematics-ingress.controller.ts`
</acceptance_criteria>
