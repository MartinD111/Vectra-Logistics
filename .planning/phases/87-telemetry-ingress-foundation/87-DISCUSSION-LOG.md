# Phase 87: Telemetry Ingress & Foundation - Discussion Log

**Date:** 2026-09-28  
**Phase:** 87 - Telemetry Ingress & Foundation  

## Ingress Protocol & Payload Format

| Option | Description | Selected |
|--------|-------------|----------|
| Dual Ingress | Accept both normalized JSON payloads (from IoT forwarders/gateways) and raw Hex/Binary AVL packets (Teltonika Codec 8/8 Ext, Ruptela) via HTTP POST, plus an optional MQTT topic subscriber | ✓ |
| JSON Webhook Only | Require all hardware to send JSON or use a standard IoT forwarder/proxy | |
| Raw Codec Parser Only | Focus strictly on parsing Teltonika Codec 8 and Ruptela binary packets sent directly over HTTP/TCP | |

**User's choice:** Dual Ingress — Accept both normalized JSON payloads (from IoT forwarders/gateways) and raw Hex/Binary AVL packets (Teltonika Codec 8/8 Ext, Ruptela) via HTTP POST, plus an optional MQTT topic subscriber  
**Notes:** Provides maximum flexibility for carriers, supporting modern IoT forwarders and direct raw hardware streams from Teltonika and Ruptela units.

---

## Device Authentication & Vehicle Mapping

| Option | Description | Selected |
|--------|-------------|----------|
| Tenant Secret + Vehicle IMEI Registry | Require a tenant webhook token (header or URL query param) to verify company ownership, then map payload IMEI/device_id to vehicle records (with auto-registration of unknown IMEIs for dispatcher review) | ✓ |
| Global Unique IMEI Lookup | Allow devices to report directly with only their IMEI; look up the matching vehicle and company globally in the database | |
| Pre-configured Static Device-to-Vehicle Mapping | Devices authenticate with a provider-wide API key; device IMEI must be strictly pre-registered | |

**User's choice:** Tenant Secret + Vehicle IMEI Registry — Require a tenant webhook token (header or URL query param) to verify company ownership, then map payload IMEI/device_id to vehicle records (with auto-registration of unknown IMEIs for dispatcher review)  
**Notes:** Guarantees strict multi-tenant isolation and prevents IMEI spoofing while maintaining high usability by collecting unmapped device IMEIs for quick dispatcher assignment.

---

## Storage Architecture & Data Retention

| Option | Description | Selected |
|--------|-------------|----------|
| Tiered Hybrid | Store high-resolution readings in a dedicated Postgres table with raw payload archive, and cache the latest vitals snapshot in Redis for real-time dispatch queries | ✓ |
| PostgreSQL Only | Store all normalized readings and raw payloads in a dedicated PostgreSQL table without an extra Redis cache layer | |
| Snapshot + In-Memory Buffer | Cache live vitals in Redis ring-buffers for real-time streaming, and only persist milestone events into Postgres | |

**User's choice:** Tiered Hybrid — Store high-resolution readings in a dedicated Postgres table with raw payload archive, and cache the latest vitals snapshot in Redis for real-time dispatch queries  
**Notes:** Separates persistent compliance/historical audit storage from low-latency dispatch map queries, ensuring the API responds in sub-milliseconds without heavy DB scans.

---

## Ingress Health Monitoring & Metrics

| Option | Description | Selected |
|--------|-------------|----------|
| Comprehensive Ingress Diagnostics | Monitor CRC16 checksum integrity, sequence gap / packet loss rates, pings/sec throughput, and online/stale status per device via a dedicated health endpoint | ✓ |
| Simple Connectivity & Heartbeat Check | Endpoint reports ingestion status (OK/DEGRADED), total pings received, and timestamp of the latest ping per registered vehicle | |
| Error & Discard Counters Only | Focus health checks on failed parse count, unrecognized IMEI warnings, and database ingestion errors | |

**User's choice:** Comprehensive Ingress Diagnostics — Monitor CRC16 checksum integrity, sequence gap / packet loss rates, pings/sec throughput, and online/stale status per device via a dedicated health endpoint  
**Notes:** Fulfills success criterion 3 with complete visibility into telemetry ingress reliability, packet integrity, and hardware connectivity status.

---

## the agent's Discretion

- Choice of migration number: `081_vehicle_telemetry_ingress.sql`.
- Binary parsing buffer slice logic for Teltonika Codec 8 vs Codec 8 Extended.
- Redis key naming and TTL structure (`telemetry:vitals:{companyId}:{vehicleId}`).

## Deferred Ideas

- Visualizing real-time fuel, RPM, and idle states on the active Leaflet dispatch map — Phase 88.
- Automatic stop arrival/departure geofencing transitions — Phase 89.
- Driver safety scorecards and DTC fault code alerts — Phase 90.
- Tachograph driver card missing alerts and dynamic ETA updates — Phase 91.
- Mini Program Data Source and CAN-bus trigger blocks — Phase 92.
