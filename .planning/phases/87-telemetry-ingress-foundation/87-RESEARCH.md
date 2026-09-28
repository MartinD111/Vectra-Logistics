# Phase 87: Telemetry Ingress & Foundation - Research

## Teltonika Codec 8 / Codec 8 Extended
- **Codec 8**: Identifier byte `0x08`. I/O IDs are 1 byte (1-255). I/O lengths are predefined up to 8 bytes.
- **Codec 8 Extended**: Identifier byte `0x8E`. Required for advanced features. I/O IDs are 2 bytes (1-65535). Variable length elements, lengths specified in 2 bytes.
- Parsing logic MUST branch based on the identifier byte to ensure correct offsets for the Data Field Length and CRC-16 checks.
- Common I/O parameters to map:
  - Ignition (ID 239)
  - Engine RPM (ID 83)
  - Fuel Level % (ID 84)
  - Total Odometer (ID 87)
  - Fuel Consumption Rate (ID 89)
  - Coolant Temp (ID 115)
  - DTC (ID 241)

## Ruptela Pro5/HCV5
- Standardized binary packet protocol consisting of: Packet Length, IMEI, Command ID, Payload Data, CRC-16.
- Similar AVL record mapping needed for:
  - RPM (IO 30)
  - Fuel Level % (IO 31)
  - Total Odometer (IO 32)
  - Fuel Consumption Rate (IO 33)
  - Coolant Temp (IO 36)

## Implementation Architecture
1. **Database Schema**: 
   - A new migration `081_vehicle_telemetry_ingress.sql` in `database/migrations/`.
   - Table `vehicle_telemetry_readings`: `(id, company_id, vehicle_id, device_imei, timestamp, lat, lng, speed_kmh, rpm, fuel_pct, fuel_rate_lh, odometer_km, engine_hours, coolant_temp_c, is_idling, dtc_codes, raw_payload, created_at)`.
   - Table `unmapped_telematics_devices`: `(id, company_id, device_imei, last_seen_at, last_payload, created_at)`.
   - Index on `(company_id, vehicle_id, timestamp DESC)`.
2. **Codecs**:
   - `apps/api/src/domains/connectors/codecs/teltonikaCodec.ts`
   - `apps/api/src/domains/connectors/codecs/ruptelaCodec.ts`
   - These modules export standard parsing interfaces `(buffer: Buffer) => TelemetryRecord[]`.
3. **Ingress Endpoint & Routing**:
   - Webhook ingress at `POST /api/v1/telematics/ingress/:provider`. Added to `apps/api/src/domains/fleet/telematics-ingress.routes.ts`.
   - Tenant secret check via `x-telematics-secret` header.
4. **Resolution and Storage**:
   - Lookup IMEI -> vehicle mapping. If no mapping, insert into pending `unmapped_telematics_devices`.
   - Insert records into PostgreSQL.
   - Update Redis cache `telemetry:vitals:{companyId}:{vehicleId}`.
5. **Real-time Event**:
   - Dispatch `telematics.ping.received` via Socket.io (`apps/api/src/core/realtime/bus.ts`).
6. **Diagnostics**:
   - `GET /api/v1/telematics/ingress/health` to expose packet loss, active vs offline device stats, and throughput.

## Schema Discovery
The backend uses plain PostgreSQL queries in repositories (`telematics.repository.ts` / `fleet.repository.ts`).

## Conclusion
The architectural constraints match standard high-throughput ingress patterns, heavily leaning on efficient Buffer slicing for codec parsing and tiered storage (Redis for hot-path vitals + PG for immutable logs).
