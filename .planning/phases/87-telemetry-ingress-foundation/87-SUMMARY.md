# Phase 87 Summary: Telemetry Ingress & Foundation

Implemented the telematics ingress foundation for Milestone v14.0 (Direct Fleet IoT & CAN-bus Telematics). The pipeline receives high-frequency CAN-bus payloads via HTTP webhooks, parses binary frames from Teltonika and Ruptela hardware, persists time-series readings to PostgreSQL, caches live vitals in Redis, emits real-time events over Socket.io, and exposes an ingress health diagnostics suite (ING-01).

## Delivered Components

1. **Database Migration (`database/migrations/081_vehicle_telemetry_ingress.sql`)**:
   - `vehicle_telemetry_readings`: Time-series log storing normalized telemetry (`lat`, `lng`, `speed_kmh`, `rpm`, `fuel_pct`, `fuel_rate_lh`, `odometer_km`, `engine_hours`, `coolant_temp_c`, `is_idling`, `dtc_codes`, `raw_payload`).
   - Indexes on `(company_id, vehicle_id, timestamp DESC)` and `(company_id, device_imei, timestamp DESC)`.
   - `unmapped_telematics_devices`: Registry for unregistered hardware pings pending one-click claim.
   - Column `device_imei` and index added to `vehicles` table.

2. **Binary Protocol Decoders (`apps/api/src/domains/connectors/codecs/`)**:
   - `teltonikaCodec.ts`: Decodes Teltonika Codec 8 (`0x08`) and Codec 8 Extended (`0x8E`), validates CRC-16/IBM, unpacks GPS fixes and IO elements (RPM, Fuel %, Odometer, Fuel rate, Coolant temp, DTC fault codes, and Idling state). Supports raw binary and hex formats.
   - `ruptelaCodec.ts`: Decodes Ruptela Pro5/HCV5 binary protocol, extracts 8-byte IMEI, validates CRC-16, and maps CAN IO elements (RPM IO 30, Fuel % IO 31, Odometer IO 32, Fuel rate IO 33, Coolant temp IO 36).

3. **Domain Types & Ingress Repository (`apps/api/src/domains/fleet/`)**:
   - `telematics.types.ts`: Defined `TelemetryRecord`, `UnmappedDevice`, and `IngressHealthDiagnostics` interfaces.
   - `telematics-ingress.repository.ts`: Implemented `insertTelemetryReadings` (batch insert), `resolveImeiToVehicle`, `upsertUnmappedDevice`, `updateVehicleLiveState`, and `fetchIngressDiagnosticsData`.

4. **Ingress Service & Real-time Integration (`telematics-ingress.service.ts`)**:
   - Normalizes raw payloads by provider (`teltonika`, `ruptela`, or generic `json`).
   - Groups pings by IMEI, associates with vehicles, and logs unmapped devices.
   - Caches latest vitals snapshot in Redis at `telemetry:vitals:{companyId}:{vehicleId}` (24-hour TTL).
   - Emits `telematics.ping.received` and `telematics.device.unmapped` over Socket.io to room `company:${companyId}`.
   - Computes throughput (1h/24h pings, pings/min), packet integrity (CRC checks, health ratio), and device roster (active/delayed/offline).

5. **Controllers & Endpoints (`telematics-ingress.controller.ts`, `telematics-ingress.routes.ts`)**:
   - Mounted `POST /api/v1/telematics/ingress/:provider`: Authenticates tenant via `x-telematics-secret` header or `?token=` parameter; parses binary/hex/JSON payloads.
   - Mounted `GET /api/v1/telematics/ingress/health`: Authenticated via JWT; returns throughput and connectivity diagnostics.
   - Registered under `/api/v1/telematics/ingress` in `apps/api/src/domains/index.ts`.

6. **Automated Test Suites**:
   - `teltonikaCodec.test.ts`: Verifies Codec 8, Codec 8 Extended, Hex parsing, and error handling.
   - `ruptelaCodec.test.ts`: Verifies Ruptela binary decoding, IMEI parsing, and CRC checks.
   - `telematics-ingress.service.test.ts`: Tests ingestion flow, device resolution, unmapped queue, and health calculations.
   - `telematics-ingress.routes.test.ts`: Tests HTTP auth gates (401 without secret/JWT, 200 with valid credentials).

## Verification Results

```bash
node --require ts-node/register --test \
  src/domains/connectors/codecs/teltonikaCodec.test.ts \
  src/domains/connectors/codecs/ruptelaCodec.test.ts \
  src/domains/fleet/telematics-ingress.service.test.ts \
  src/domains/fleet/telematics-ingress.routes.test.ts \
  src/domains/fleet/telematics.service.test.ts
```
Output:
- 26 tests passing across 12 suites (0 failing)
- TypeScript compilation (`npx tsc --noEmit`): 0 errors
