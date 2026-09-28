# Phase 87: Telemetry Ingress & Foundation - Context

**Gathered:** 2026-09-28  
**Status:** Ready for planning  

<domain>
## Phase Boundary

Setting up a robust, secure telematics ingress pipeline for European telematics hardware (Teltonika and Ruptela), capable of ingesting raw CAN-bus payloads via HTTP webhooks and MQTT, decoding AVL/IO data into a normalized schema, persisting historical readings in PostgreSQL, caching live vitals in Redis, and providing active ingestion health diagnostics with packet loss tracking (ING-01).

Subsequent phases build on this foundation:
- Phase 88: Live dispatch map vitals and idle alert streaming (TELE-01, TELE-02, TELE-03, ETA-02)
- Phase 89: Geofencing stop arrival/departure automation (GEO-01 to GEO-04)
- Phase 90: Driver safety scorecard and DTC engine diagnostics (SAFE-01 to SAFE-03, DIAG-01 to DIAG-03)
- Phase 91: Compliance alerts and dynamic ETA recalculation (ING-02, ING-03, ETA-01)
- Phase 92: Mini Program builder data source & trigger integration (TELE-04, PROG-01 to PROG-03)
</domain>

<decisions>
## Implementation Decisions

### 1. Ingress Protocol & Payload Format (ING-01)
- **D-01:** **Dual Ingress Endpoint**: Expose `POST /api/v1/telematics/ingress/:provider` (supporting `teltonika`, `ruptela`, and generic `json`) accepting:
  - Normalized JSON payloads (from IoT gateways, Traccar, or Flespi forwarders).
  - Raw Hex / Binary AVL packets (Teltonika Codec 8 / Codec 8 Extended and Ruptela Pro5/HCV5 binary protocol).
- **D-02:** **Native Codec Parsers**: Implement standalone parsing modules (`teltonikaCodec.ts` and `ruptelaCodec.ts`) capable of:
  - Validating packet preamble, data length, and CRC16 checksums.
  - Parsing AVL IO elements: Engine RPM (Teltonika ID 83 / Ruptela IO 30), Fuel Level % (ID 84 / IO 31), Fuel Consumption Rate (ID 89 / IO 33), Total Odometer (ID 87 / IO 32), Coolant Temperature (ID 115 / IO 36), Ignition state, and active DTC fault codes (ID 241).
- **D-03:** **MQTT Ingestion Worker**: Provide an MQTT ingestion subscriber service for environments where hardware devices or IoT brokers stream directly via MQTT topics (`telematics/{companyId}/{imei}/data`), channeling packets through the exact same normalization pipeline.

### 2. Device Authentication & Vehicle Mapping
- **D-04:** **Tenant Secret Verification**: Every incoming webhook or MQTT stream must supply a tenant-scoped webhook token (via `x-telematics-secret` header or URL parameter `?token=...`) to ensure strict company isolation and prevent spoofing.
- **D-05:** **IMEI-to-Vehicle Resolution**: Extract device IMEI/hardware ID from packet header, resolving it to a vehicle record in PostgreSQL (`vehicles.device_imei` or vehicle metadata).
- **D-06:** **Unmapped Device Queue**: If a valid tenant secret is provided but the IMEI is not yet registered to any vehicle, store the reading in a pending/unmapped registry (`unmapped_telematics_devices`) so dispatchers can claim or link the device with one click from the UI.

### 3. Storage Architecture & Data Retention
- **D-07:** **Tiered Storage Model**:
  - **PostgreSQL Table (`vehicle_telemetry_readings`)**: Immutable time-series log storing normalized records: `id`, `company_id`, `vehicle_id`, `device_imei`, `timestamp`, `lat`, `lng`, `speed_kmh`, `rpm`, `fuel_pct`, `fuel_rate_lh`, `odometer_km`, `engine_hours`, `coolant_temp_c`, `is_idling`, `dtc_codes` (JSONB), `raw_payload` (text/jsonb), and `created_at`. Indexed on `(company_id, vehicle_id, timestamp DESC)`.
  - **Redis Cache**: Latest vehicle vitals snapshot stored at key `telemetry:vitals:{companyId}:{vehicleId}` for instant sub-millisecond dispatch map and API lookups.
- **D-08:** **Retention & Cleanup**: High-frequency telemetry log retained for 90 days; raw binary payloads archived for 14 days for forensic and decoding validation.

### 4. Ingress Health Monitoring & Metrics
- **D-09:** **Ingress Health Diagnostics Endpoint**: Expose `GET /api/v1/telematics/ingress/health` returning:
  - Ingestion throughput: pings received, decoded, and stored per minute/hour.
  - Packet integrity & CRC16 validation failure rate.
  - Sequence gap / packet loss detection based on device packet sequence numbers and timestamp continuity.
  - Device connectivity roster: count of devices active (< 5 min), delayed (5–30 min), and offline (> 30 min).
- **D-10:** **Real-time Event Emission**: Emit `telematics.ping.received` events over Socket.io to room `company:${companyId}` when live fixes arrive.

### the agent's Discretion
- Exact database migration naming (`081_vehicle_telemetry_ingress.sql`).
- Binary buffer slice offset logic for Teltonika Codec 8 vs Codec 8 Extended.
- Redis key TTL configuration (e.g., 24 hours with auto-refresh on each ping).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing:**

### Project & Requirements
- `.planning/PROJECT.md` — Core value and target features for v14.0.
- `.planning/REQUIREMENTS.md` — ING-01 requirement specification.
- `.planning/ROADMAP.md` — Phase 87 goals and success criteria.

### Prior Telematics Context
- `.planning/milestones/v10.0-phases/66-direct-telematics-tachograph-engine/66-CONTEXT.md` — Initial dual-mode telematics architecture and AETR calculations.
- `apps/api/src/domains/fleet/telematics.service.ts` — Existing telematics service and vehicle snapshot structures.
- `apps/api/src/domains/connectors/webhooks/index.ts` — Webhook handler and room broadcasting.
- `apps/api/src/domains/connectors/webhooks/samsara.ts` — Samsara parser example.
- `apps/api/src/domains/connectors/webhooks/geotab.ts` — Geotab parser example.

### Database & Core Infrastructure
- `apps/api/src/core/db/index.ts` — PostgreSQL database connection pool.
- `apps/api/src/core/redis/index.ts` or redis client — Redis client for caching latest vitals.
- `apps/api/src/core/realtime/bus.ts` — Real-time event broadcasting (`emitToRoom`).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `emitToRoom` in `apps/api/src/core/realtime/bus.ts`: Socket.io event broadcasting to `company:${companyId}`.
- `recordsRepository`: Collection records persistence for vehicles and fleets.
- Existing webhook router in `apps/api/src/domains/connectors/webhooks/index.ts`.

### Established Patterns
- Express route definitions with validation and tenant context (`req.companyId` or token extraction).
- Pure TypeScript decoding functions with unit test coverage for binary/hex payloads.
- Structured SQL migrations using sequential numbers (`database/migrations/NNN_description.sql`).

### Integration Points
- Routes: `apps/api/src/domains/fleet/telematics.routes.ts` or dedicated `telematics-ingress.routes.ts`.
- Worker: optional MQTT ingestion client in `apps/api/src/workers/telematics-mqtt.worker.ts`.
- Database: New migration adding `vehicle_telemetry_readings` and device mapping columns.

</code_context>

<specifics>
## Specific Ideas

- The Teltonika parser must gracefully handle both regular Codec 8 and Codec 8 Extended (which uses 2-byte IO IDs and variable-length values for heavy CAN bus parameters).
- Ruptela protocol parser should unpack record structures with timestamp, coordinates, altitude, angle, satellites, speed, and IO parameters.
- If a device is reporting rapidly (e.g. every 5 seconds), updating Redis on every ping while batching or writing PostgreSQL records ensures the database is not overwhelmed while dispatch remains real-time.

</specifics>

<deferred>
## Deferred Ideas

- Visualizing real-time fuel, RPM, and idle states on the active Leaflet dispatch map — Phase 88 (TELE-01, TELE-02, TELE-03, ETA-02).
- Automatic stop arrival/departure geofencing transitions — Phase 89 (GEO-01 to GEO-04).
- Driver safety scorecards and DTC fault code alerts — Phase 90 (SAFE-01 to SAFE-03, DIAG-01 to DIAG-03).
- Tachograph driver card missing alerts and dynamic ETA updates — Phase 91 (ING-02, ING-03, ETA-01).
- Mini Program Data Source and CAN-bus trigger blocks — Phase 92 (PROG-01 to PROG-03).

</deferred>

---

*Phase: 87-telemetry-ingress-foundation*  
*Context gathered: 2026-09-28*
