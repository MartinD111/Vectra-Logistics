import type { PoolClient } from 'pg';
import { parseTeltonika } from '../connectors/codecs/teltonikaCodec';
import { parseRuptela } from '../connectors/codecs/ruptelaCodec';
import {
  insertTelemetryReadings,
  resolveImeiToVehicle,
  upsertUnmappedDevice,
  updateVehicleLiveState,
  updateVehicleTripStatus,
  fetchIngressDiagnosticsData,
} from './telematics-ingress.repository';
import { TelemetryRecord, IngressHealthDiagnostics } from './telematics.types';
import { redisClient } from '../../core/db/redis';
import { emitToRoom } from '../../core/realtime/bus';
import { exceptionsService } from './exceptions.service';
import {
  distanceToLineSegmentMeters,
  calculateDistanceMeters,
  isInsideGeofence,
  isOutsideCorridor,
} from './geo.utils';
import { DEMO_CORRIDORS } from './telematics.service';
import { db } from '../../core/db';
import { recordsRepository } from '../records/records.repository';
import { withTransaction } from '../../core/db/transaction';
import { AppError } from '../../core/errors/AppError';
import {
  claimProviderEventReceipt,
  insertProviderEventIntent,
  VerifiedProviderConnection,
} from '../integrations/webhook.service';

// In-memory telemetry ingestion telemetry counters
interface HealthStats {
  validPackets: number;
  crcFailures: number;
  sequenceGaps: number;
}

const companyStatsMap = new Map<string, HealthStats>();

function getOrCreateStats(companyId: string): HealthStats {
  let stats = companyStatsMap.get(companyId);
  if (!stats) {
    stats = { validPackets: 0, crcFailures: 0, sequenceGaps: 0 };
    companyStatsMap.set(companyId, stats);
  }
  return stats;
}

export class TelematicsIngressService {
  /**
   * Authenticated ingress persists packet receipts, telemetry, live vehicle
   * state, and durable event intent on one transaction client. The checked-in
   * Teltonika and Ruptela codec records expose no stable packet or record
   * sequence, so binary writes fail closed. Generic JSON adapters must supply
   * an explicit eventId/id/sequence per record.
   */
  async handleVerifiedIngress(
    identity: VerifiedProviderConnection,
    provider: 'teltonika' | 'ruptela' | 'generic' | 'telematics',
    rawPayload: unknown,
    rawBody: Buffer,
  ): Promise<{
    success: boolean;
    recordsProcessed: number;
    mappedVehicles: string[];
  }> {
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
      throw new AppError(401, 'Invalid webhook authentication');
    }

    const decodedPayload = Buffer.isBuffer(rawPayload) ? rawPayload : rawPayload;
    let records: TelemetryRecord[];
    let jsonEventIds: string[] = [];
    if (provider === 'teltonika') {
      const payload = (decodedPayload as { data?: unknown; payload?: unknown } | null)?.data ??
        (decodedPayload as { payload?: unknown } | null)?.payload ?? decodedPayload;
      if (!Buffer.isBuffer(payload) && typeof payload !== 'string') {
        throw new AppError(400, 'Invalid Teltonika packet');
      }
      records = parseTeltonika(payload);
    } else if (provider === 'ruptela') {
      const payload = (decodedPayload as { data?: unknown; payload?: unknown } | null)?.data ??
        (decodedPayload as { payload?: unknown } | null)?.payload ?? decodedPayload;
      if (!Buffer.isBuffer(payload) && typeof payload !== 'string') {
        throw new AppError(400, 'Invalid Ruptela packet');
      }
      records = parseRuptela(payload);
    } else {
      let jsonPayload = decodedPayload;
      if (Buffer.isBuffer(jsonPayload)) {
        try {
          jsonPayload = JSON.parse(jsonPayload.toString('utf8')) as unknown;
        } catch {
          throw new AppError(400, 'Invalid telematics JSON payload');
        }
      }
      const sourceItems = Array.isArray(jsonPayload)
        ? jsonPayload
        : Array.isArray((jsonPayload as { records?: unknown[] } | null)?.records)
          ? (jsonPayload as { records: unknown[] }).records
          : [jsonPayload];
      if (sourceItems.length === 0) throw new AppError(400, 'Telematics records are required');
      jsonEventIds = sourceItems.map((item) => {
        const row = item as { eventId?: unknown; id?: unknown; sequence?: unknown } | null;
        const value = row?.eventId ?? row?.id ?? row?.sequence;
        if (typeof value !== 'string' && typeof value !== 'number') return '';
        return String(value).trim();
      });
      if (jsonEventIds.some((eventId) => !eventId)) {
        throw new AppError(401, 'Provider event identity is required');
      }
      if (sourceItems.some((item) => {
        const row = item as { device_imei?: unknown; imei?: unknown } | null;
        return typeof (row?.device_imei ?? row?.imei) !== 'string' ||
          String(row?.device_imei ?? row?.imei).trim().length === 0;
      })) {
        throw new AppError(403, 'Provider device is not bound to a vehicle in this company');
      }
      records = this.normalizeJsonPayload(jsonPayload);
    }

    if (records.length === 0) throw new AppError(400, 'No telemetry records were decoded');
    if (records.some((record) => !record.device_imei || record.device_imei === 'GENERIC-JSON')) {
      throw new AppError(403, 'Provider device is not bound to a vehicle in this company');
    }

    const eventIds = jsonEventIds;
    if (eventIds.some((eventId) => !eventId)) {
      throw new AppError(401, 'Provider event identity is required');
    }

    const persisted = await withTransaction(async (client) => {
      const mapped = [] as Array<{
        record: TelemetryRecord;
        vehicle: { id: string; license_plate: string | null; device_imei: string | null };
        providerEventId: string;
      }>;

      // Resolve and lock every device before the first receipt or business write.
      for (const [index, record] of records.entries()) {
        const vehicle = await resolveImeiToVehicle(
          identity.tenantId,
          record.device_imei,
          client,
          true,
        );
        if (!vehicle) {
          throw new AppError(403, 'Provider device is not bound to a vehicle in this company');
        }
        mapped.push({ record, vehicle, providerEventId: eventIds[index] });
      }

      // The current binary decoders have no provider packet/record sequence.
      // A raw-body digest only recognizes byte-identical retries and is not a
      // provider event identity, so never accept a binary write on that basis.
      if (provider === 'teltonika' || provider === 'ruptela') {
        throw new AppError(401, 'Stable provider event identity is required');
      }

      for (const item of mapped) {
        await claimProviderEventReceipt(client, identity, item.providerEventId);
      }

      const results = [] as Array<{
        record: TelemetryRecord;
        vehicle: { id: string; license_plate: string | null; device_imei: string | null };
        providerEventId: string;
      }>;
      for (const item of mapped) {
        const enriched: TelemetryRecord = {
          ...item.record,
          company_id: identity.tenantId,
          vehicle_id: item.vehicle.id,
          source_provenance: 'verified_live',
        };
        const inserted = await insertTelemetryReadings(identity.tenantId, [enriched], client);
        await updateVehicleLiveState(item.vehicle.id, identity.tenantId, enriched, undefined, client);
        await insertProviderEventIntent(
          client,
          identity,
          item.providerEventId,
          'vehicle',
          item.vehicle.id,
          {
            deviceImei: item.record.device_imei,
            telemetryReadingId: inserted[0]?.id ?? null,
            timestamp: enriched.timestamp instanceof Date
              ? enriched.timestamp.toISOString()
              : enriched.timestamp,
          },
        );
        results.push({ ...item, record: enriched });
      }
      return results;
    });

    const stats = getOrCreateStats(identity.tenantId);
    stats.validPackets += persisted.length;
    for (const item of persisted) {
      const idleDurationMin = await this.processIdleState(
        identity.tenantId,
        item.vehicle.id,
        item.vehicle.license_plate,
        Boolean(item.record.is_idling),
      );
      const reading = { ...item.record, idle_duration_min: idleDurationMin };
      await this.cacheLatestVitals(identity.tenantId, item.vehicle.id, reading);
      emitToRoom(`company:${identity.tenantId}`, 'telematics.ping.received', {
        vehicleId: item.vehicle.id,
        licensePlate: item.vehicle.license_plate,
        data: reading,
      });
      await this.processCorridorDeviation(identity.tenantId, item.vehicle, reading);
      await this.processGeofenceProgression(identity.tenantId, item.vehicle, reading);
      await this.processDriverCardCompliance(identity.tenantId, item.vehicle, reading);
      await this.processRestPeriodCompliance(identity.tenantId, item.vehicle, reading);
      await this.processDynamicEta(identity.tenantId, item.vehicle, reading);
    }

    return {
      success: true,
      recordsProcessed: persisted.length,
      mappedVehicles: [...new Set(persisted.map((item) => item.vehicle.id))],
    };
  }

  /**
   * Normalizes incoming raw payload (Teltonika, Ruptela, or JSON),
   * maps IMEI to vehicle, persists time-series readings, caches vitals in Redis,
   * and emits real-time events.
   */
  async handleIngress(
    companyId: string,
    provider: string,
    rawPayload: Buffer | any,
    fallbackImei?: string
  ): Promise<{
    success: boolean;
    recordsProcessed: number;
    mappedVehicles: string[];
    unmappedDevices: string[];
  }> {
    const stats = getOrCreateStats(companyId);
    let records: TelemetryRecord[] = [];
    const prov = (provider || '').toLowerCase().trim();

    try {
      if (prov === 'teltonika') {
        const payloadToParse =
          rawPayload?.data || rawPayload?.payload || rawPayload;
        records = parseTeltonika(payloadToParse, fallbackImei);
      } else if (prov === 'ruptela') {
        const payloadToParse =
          rawPayload?.data || rawPayload?.payload || rawPayload;
        records = parseRuptela(payloadToParse, fallbackImei);
      } else {
        // Generic JSON payload
        records = this.normalizeJsonPayload(rawPayload, fallbackImei);
      }

      if (records.length === 0) {
        stats.crcFailures += 1;
        return {
          success: false,
          recordsProcessed: 0,
          mappedVehicles: [],
          unmappedDevices: [],
        };
      }

      stats.validPackets += records.length;
    } catch (parseErr) {
      stats.crcFailures += 1;
      console.error('[TelematicsIngressService] Parse failure:', parseErr);
      return {
        success: false,
        recordsProcessed: 0,
        mappedVehicles: [],
        unmappedDevices: [],
      };
    }

    // Group records by IMEI
    const recordsByImei = new Map<string, TelemetryRecord[]>();
    for (const rec of records) {
      const imei = rec.device_imei || fallbackImei || 'UNKNOWN';
      const list = recordsByImei.get(imei) || [];
      list.push(rec);
      recordsByImei.set(imei, list);
    }

    const mappedVehicles: string[] = [];
    const unmappedDevices: string[] = [];

    for (const [imei, deviceRecords] of recordsByImei.entries()) {
      const vehicle = await resolveImeiToVehicle(companyId, imei);

      if (vehicle) {
        // Device is mapped to a vehicle
        mappedVehicles.push(vehicle.id);
        const enrichedRecords = deviceRecords.map((r) => ({
          ...r,
          company_id: companyId,
          vehicle_id: vehicle.id,
        }));

        await insertTelemetryReadings(companyId, enrichedRecords);

        // Update live vehicle state with latest reading
        const latestRecord = enrichedRecords[enrichedRecords.length - 1];
        const isIdling = Boolean(latestRecord.is_idling);
        const idleDurationMin = await this.processIdleState(
          companyId,
          vehicle.id,
          vehicle.license_plate,
          isIdling
        );

        const enrichedLatestRecord: TelemetryRecord = {
          ...latestRecord,
          idle_duration_min: idleDurationMin,
        };

        await updateVehicleLiveState(vehicle.id, companyId, enrichedLatestRecord);

        // Update Redis vitals cache (TTL 24 hours = 86400s)
        await this.cacheLatestVitals(companyId, vehicle.id, enrichedLatestRecord);

        // Real-time event emission to dispatcher room
        emitToRoom(`company:${companyId}`, 'telematics.ping.received', {
          vehicleId: vehicle.id,
          licensePlate: vehicle.license_plate,
          data: enrichedLatestRecord,
        });

        // Evaluate corridor deviation (Plan 1 / GEO-02)
        await this.processCorridorDeviation(companyId, vehicle, enrichedLatestRecord);

        // Evaluate geofence & autonomous stop progression (Plan 2 / GEO-01, GEO-03, GEO-04)
        await this.processGeofenceProgression(companyId, vehicle, enrichedLatestRecord);

        // Evaluate compliance and ETA (Phase 91)
        await this.processDriverCardCompliance(companyId, vehicle, enrichedLatestRecord);
        await this.processRestPeriodCompliance(companyId, vehicle, enrichedLatestRecord);
        await this.processDynamicEta(companyId, vehicle, enrichedLatestRecord);
      } else {
        // Unmapped device: register for one-click claim
        unmappedDevices.push(imei);
        const lastPayload = deviceRecords[deviceRecords.length - 1]?.raw_payload || rawPayload;
        await upsertUnmappedDevice(companyId, imei, lastPayload);

        emitToRoom(`company:${companyId}`, 'telematics.device.unmapped', {
          deviceImei: imei,
          timestamp: new Date().toISOString(),
        });
      }
    }

    return {
      success: true,
      recordsProcessed: records.length,
      mappedVehicles,
      unmappedDevices,
    };
  }

  /**
   * Tracks continuous idle state in Redis, determines elapsed idle duration,
   * emits alerts and creates operational exceptions when the threshold (15m) is exceeded.
   */
  async processIdleState(
    companyId: string,
    vehicleId: string,
    licensePlate: string | null,
    isIdling: boolean,
    nowMs: number = Date.now()
  ): Promise<number> {
    const idleKey = `telemetry:idle:${companyId}:${vehicleId}`;
    const alertedKey = `telemetry:idle_alerted:${companyId}:${vehicleId}`;
    const plateStr = licensePlate || vehicleId;

    if (!isIdling) {
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.del(idleKey);
          await redisClient.del(alertedKey);
        }
      } catch (err) {
        console.warn('[TelematicsIngressService] Error clearing idle keys in Redis:', err);
      }
      return 0;
    }

    let idleStartMs = nowMs;
    let alreadyAlerted = false;

    try {
      if (redisClient && redisClient.isOpen) {
        const storedStart = await redisClient.get(idleKey);
        if (storedStart) {
          idleStartMs = Number(storedStart);
        } else {
          await redisClient.set(idleKey, String(nowMs));
        }

        const alertedVal = await redisClient.get(alertedKey);
        if (alertedVal) {
          alreadyAlerted = true;
        }
      }
    } catch (err) {
      console.warn('[TelematicsIngressService] Redis idle check error:', err);
    }

    const idleDurationMs = Math.max(0, nowMs - idleStartMs);
    const idleDurationMin = Math.floor(idleDurationMs / 60000);

    // If idling >= 15 min and not yet alerted
    if (idleDurationMin >= 15 && !alreadyAlerted) {
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.setEx(alertedKey, 3600, 'true'); // 1 hour cool-off
        }
      } catch (err) {
        console.warn('[TelematicsIngressService] Redis set alertedKey error:', err);
      }

      // Emit real-time idle alert to company room
      emitToRoom(`company:${companyId}`, 'telematics.idle.alert', {
        vehicleId,
        licensePlate: plateStr,
        idleDurationMin,
        timestamp: new Date(nowMs).toISOString(),
      });

      this.evaluateMiniProgramTriggers(companyId, 'telematics.idle.alert', {
        vehicleId,
        licensePlate: plateStr,
        idleDurationMin,
        timestamp: new Date(nowMs).toISOString(),
      }).catch(() => {});

      // Create fleet exception in dispatcher radar
      try {
        await exceptionsService.create(companyId, {
          kind: 'engine_fault',
          severity: 'warning',
          title: `Excessive idling detected: ${plateStr} (${idleDurationMin} min)`,
          detail: {
            vehicle_id: vehicleId,
            plate: plateStr,
            idle_minutes: idleDurationMin,
            source: 'telematics',
          },
        });
      } catch (excErr) {
        console.warn('[TelematicsIngressService] Exception creation error:', excErr);
      }
    }

    return idleDurationMin;
  }

  /**
   * Caches latest vehicle vitals snapshot in Redis with 24-hour expiration.
   */
  private async cacheLatestVitals(
    companyId: string,
    vehicleId: string,
    reading: TelemetryRecord
  ): Promise<void> {
    const key = `telemetry:vitals:${companyId}:${vehicleId}`;
    try {
      if (redisClient && redisClient.isOpen) {
        await redisClient.setEx(key, 86400, JSON.stringify(reading));
      }
    } catch (err) {
      // Redis is opportunistic cache; do not fail ingress if Redis is unreachable
      console.warn('[TelematicsIngressService] Redis vitals caching error:', err);
    }
  }

  /**
   * Normalizes arbitrary JSON telematics payloads into standard TelemetryRecord structure.
   */
  private normalizeJsonPayload(payload: any, fallbackImei?: string): TelemetryRecord[] {
    if (!payload) return [];

    const items = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.records)
      ? payload.records
      : [payload];

    return items.map((item: any) => {
      const imei =
        item.device_imei ||
        item.imei ||
        item.deviceId ||
        item.vehicle_id ||
        fallbackImei ||
        'GENERIC-JSON';

      const speed = Number(item.speed_kmh ?? item.speed ?? 0);
      const rpm = item.rpm !== undefined ? Number(item.rpm) : null;
      const ignition = item.ignition === true || item.ignition === 1;
      const isIdling =
        item.is_idling !== undefined
          ? Boolean(item.is_idling)
          : speed === 0 && (ignition || (rpm !== null && rpm > 400));

      return {
        device_imei: imei,
        timestamp: item.timestamp ? new Date(item.timestamp) : new Date(),
        lat: item.lat !== undefined ? Number(item.lat) : item.latitude !== undefined ? Number(item.latitude) : null,
        lng: item.lng !== undefined ? Number(item.lng) : item.longitude !== undefined ? Number(item.longitude) : null,
        speed_kmh: speed,
        rpm,
        fuel_pct: item.fuel_pct !== undefined ? Number(item.fuel_pct) : item.fuelLevel !== undefined ? Number(item.fuelLevel) : null,
        fuel_rate_lh: item.fuel_rate_lh !== undefined ? Number(item.fuel_rate_lh) : null,
        odometer_km: item.odometer_km !== undefined ? Number(item.odometer_km) : item.odometer !== undefined ? Number(item.odometer) : null,
        engine_hours: item.engine_hours !== undefined ? Number(item.engine_hours) : null,
        coolant_temp_c: item.coolant_temp_c !== undefined ? Number(item.coolant_temp_c) : null,
        is_idling: isIdling,
        dtc_codes: item.dtc_codes || (item.dtc ? [item.dtc] : null),
        raw_payload: typeof item === 'string' ? item : JSON.stringify(item),
      };
    });
  }

  /**
   * Computes ingress health diagnostics, throughput, packet integrity, and device connectivity roster.
   */
  async getIngressHealth(companyId: string): Promise<IngressHealthDiagnostics> {
    const dbData = await fetchIngressDiagnosticsData(companyId);
    const inMemStats = getOrCreateStats(companyId);

    const last1h = dbData.last1hCount;
    const last24h = dbData.last24hCount;
    const pingsPerMinute = Number((last1h / 60.0).toFixed(2));

    let activeCount = 0;
    let delayedCount = 0;
    let offlineCount = 0;

    for (const d of dbData.deviceStatuses) {
      if (d.status === 'active') activeCount++;
      else if (d.status === 'delayed') delayedCount++;
      else offlineCount++;
    }

    const totalPackets = inMemStats.validPackets + inMemStats.crcFailures;
    const healthRatio =
      totalPackets > 0
        ? Number(((inMemStats.validPackets / totalPackets) * 100).toFixed(1))
        : 100.0;

    return {
      throughput: {
        last_1h_pings: last1h,
        last_24h_pings: last24h,
        pings_per_minute: pingsPerMinute,
      },
      packet_integrity: {
        crc_failures: inMemStats.crcFailures,
        sequence_gaps: inMemStats.sequenceGaps,
        valid_packets: inMemStats.validPackets,
        health_ratio: healthRatio,
      },
      device_roster: {
        active: activeCount,
        delayed: delayedCount,
        offline: offlineCount,
        total: dbData.deviceStatuses.length,
      },
      devices: dbData.deviceStatuses,
    };
  }

  /**
   * Resolves the active route corridor segment for a vehicle.
   * Checks: 1) In-memory map, 2) Redis cache, 3) DB active dispatched loads, 4) Demo corridors fallback.
   */
  async getVehicleCorridorSegment(
    companyId: string,
    vehicleId: string,
    licensePlate: string | null
  ): Promise<ActiveCorridorSegment | null> {
    const memKey = `${companyId}:${vehicleId}`;
    if (inMemCorridorMap.has(memKey)) {
      return inMemCorridorMap.get(memKey)!;
    }

    const redisKey = `telemetry:corridor:${companyId}:${vehicleId}`;
    try {
      if (redisClient && redisClient.isOpen) {
        const cached = await redisClient.get(redisKey);
        if (cached) {
          const parsed = JSON.parse(cached) as ActiveCorridorSegment;
          inMemCorridorMap.set(memKey, parsed);
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[TelematicsIngressService] Redis corridor get error:', err);
    }

    // Try finding active dispatched load from DB
    try {
      const plate = licensePlate || '';
      const { rows } = await db.query<{ id: string; props: Record<string, unknown> }>(
        `SELECT id, props FROM collection_records
         WHERE company_id = $1
           AND (props->>'tractor_plate' = $2 OR props->>'vehicle_plate' = $2 OR props->>'vehicle_id' = $3)
           AND props->>'status' IN ('dispatched', 'in_transit')
         ORDER BY created_at DESC LIMIT 1`,
        [companyId, plate, vehicleId]
      );

      if (rows[0] && Array.isArray(rows[0].props?.stops) && rows[0].props.stops.length > 0) {
        const stopIds = rows[0].props.stops as string[];
        const { rows: stopRows } = await db.query<{ id: string; props: Record<string, unknown> }>(
          `SELECT id, props FROM collection_records
           WHERE company_id = $1 AND id = ANY($2::uuid[])`,
          [companyId, stopIds]
        );

        if (stopRows.length > 0) {
          stopRows.sort((a, b) => {
            const seqA = Number(a.props?.sequence_index ?? 0);
            const seqB = Number(b.props?.sequence_index ?? 0);
            return seqA - seqB;
          });

          // Find first uncompleted stop
          const activeStopIdx = stopRows.findIndex(
            (s) => s.props?.status !== 'departed' && s.props?.status !== 'completed'
          );
          const currentStop = activeStopIdx >= 0 ? stopRows[activeStopIdx] : stopRows[0];
          const prevStop = activeStopIdx > 0 ? stopRows[activeStopIdx - 1] : stopRows[0];

          const startLat = Number(prevStop.props?.lat ?? currentStop.props?.lat);
          const startLng = Number(prevStop.props?.lng ?? currentStop.props?.lng);
          const endLat = Number(currentStop.props?.lat);
          const endLng = Number(currentStop.props?.lng);

          if (!isNaN(startLat) && !isNaN(startLng) && !isNaN(endLat) && !isNaN(endLng)) {
            const segment: ActiveCorridorSegment = {
              loadId: rows[0].id,
              stopId: currentStop.id,
              origin: {
                lat: startLat,
                lng: startLng,
                name: (prevStop.props?.location_name as string) || 'Origin',
              },
              destination: {
                lat: endLat,
                lng: endLng,
                name: (currentStop.props?.location_name as string) || 'Destination',
              },
              corridorWidthMeters: 20000,
              geofenceRadiusMeters: Number(currentStop.props?.geofence_radius_m ?? 500),
            };

            inMemCorridorMap.set(memKey, segment);
            if (redisClient && redisClient.isOpen) {
              await redisClient.setEx(redisKey, 3600, JSON.stringify(segment));
            }
            return segment;
          }
        }
      }
    } catch (dbErr) {
      // Opportunistic DB lookup
    }

    // Fallback: match against DEMO_CORRIDORS for simulation if this is a demo vehicle
    if ((vehicleId.startsWith('demo-') || licensePlate?.startsWith('DEMO')) && DEMO_CORRIDORS.length > 0) {
      let hash = 0;
      const str = vehicleId + (licensePlate || '');
      for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) | 0;
      }
      const demoIdx = Math.abs(hash) % DEMO_CORRIDORS.length;
      const demo = DEMO_CORRIDORS[demoIdx];
      const segment: ActiveCorridorSegment = {
        origin: { lat: demo.from[0], lng: demo.from[1], name: demo.origin },
        destination: { lat: demo.to[0], lng: demo.to[1], name: demo.destination },
        corridorWidthMeters: 20000,
        geofenceRadiusMeters: 500,
      };
      return segment;
    }

    return null;
  }

  /**
   * Sets or clears an active corridor segment for a vehicle (useful for testing and dispatch orchestration).
   */
  async setVehicleCorridorSegment(
    companyId: string,
    vehicleId: string,
    segment: ActiveCorridorSegment | null
  ): Promise<void> {
    const memKey = `${companyId}:${vehicleId}`;
    const redisKey = `telemetry:corridor:${companyId}:${vehicleId}`;
    if (segment) {
      inMemCorridorMap.set(memKey, segment);
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.setEx(redisKey, 86400, JSON.stringify(segment));
        }
      } catch (e) {}
    } else {
      inMemCorridorMap.delete(memKey);
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.del(redisKey);
        }
      } catch (e) {}
    }
  }

  /**
   * Evaluates cross-track deviation from the vehicle's active corridor segment (Plan 1 / GEO-02).
   * If deviation > 20km (20,000m), emits 'telematics.corridor.deviation' and creates
   * a 'route_deviation' exception on the dispatcher Exception Radar.
   */
  async processCorridorDeviation(
    companyId: string,
    vehicle: { id: string; license_plate: string | null },
    reading: TelemetryRecord,
    nowMs: number = Date.now()
  ): Promise<{ deviated: boolean; distanceMeters: number }> {
    if (reading.lat === null || reading.lat === undefined || reading.lng === null || reading.lng === undefined) {
      return { deviated: false, distanceMeters: 0 };
    }

    const segment = await this.getVehicleCorridorSegment(companyId, vehicle.id, vehicle.license_plate);
    if (!segment) {
      return { deviated: false, distanceMeters: 0 };
    }

    const thresholdMeters = segment.corridorWidthMeters ?? 20000;
    const distanceMeters = distanceToLineSegmentMeters(
      reading.lat,
      reading.lng,
      segment.origin.lat,
      segment.origin.lng,
      segment.destination.lat,
      segment.destination.lng
    );

    const plateStr = vehicle.license_plate || vehicle.id;
    const alertedKey = `telemetry:corridor_alerted:${companyId}:${vehicle.id}`;

    if (distanceMeters > thresholdMeters) {
      let alreadyAlerted = inMemCorridorAlerts.has(alertedKey);
      try {
        if (redisClient && redisClient.isOpen) {
          const val = await redisClient.get(alertedKey);
          if (val) alreadyAlerted = true;
        }
      } catch (err) {
        console.warn('[TelematicsIngressService] Redis corridor alerted check error:', err);
      }

      if (!alreadyAlerted) {
        inMemCorridorAlerts.add(alertedKey);
        try {
          if (redisClient && redisClient.isOpen) {
            await redisClient.setEx(alertedKey, 3600, 'true'); // 1h cool-off
          }
        } catch (err) {
          console.warn('[TelematicsIngressService] Redis set corridor alertedKey error:', err);
        }

        // Emit Socket.io event to company dispatcher room
        emitToRoom(`company:${companyId}`, 'telematics.corridor.deviation', {
          vehicleId: vehicle.id,
          licensePlate: plateStr,
          distanceMeters: Math.round(distanceMeters),
          thresholdMeters,
          position: { lat: reading.lat, lng: reading.lng },
          corridor: {
            origin: segment.origin,
            destination: segment.destination,
          },
          timestamp: new Date(nowMs).toISOString(),
        });

        // Log exception in Exception Radar
        try {
          await exceptionsService.create(companyId, {
            kind: 'route_deviation',
            severity: 'warning',
            title: `Route deviation: ${plateStr} is ${(distanceMeters / 1000).toFixed(1)}km off corridor`,
            detail: {
              vehicle_id: vehicle.id,
              plate: plateStr,
              deviation_km: Number((distanceMeters / 1000).toFixed(1)),
              threshold_km: Math.round(thresholdMeters / 1000),
              position: { lat: reading.lat, lng: reading.lng },
              origin: segment.origin,
              destination: segment.destination,
              source: 'telematics',
            },
          });
        } catch (excErr) {
          console.warn('[TelematicsIngressService] Exception creation error for route deviation:', excErr);
        }
      }

      return { deviated: true, distanceMeters };
    } else {
      // Vehicle is within acceptable corridor buffer — clear alert cool-off
      inMemCorridorAlerts.delete(alertedKey);
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.del(alertedKey);
        }
      } catch (err) {
        console.warn('[TelematicsIngressService] Error clearing corridor alerted key:', err);
      }
      return { deviated: false, distanceMeters };
    }
  }

  /**
   * Checks whether incoming telemetry payload contains tachometer state indicating Rest or Work.
   */
  detectTachometerWorkOrRest(reading: TelemetryRecord): boolean {
    const raw = (reading.raw_payload || '').toLowerCase();
    if (
      raw.includes('"tachograph":"rest"') ||
      raw.includes('"tachograph":"work"') ||
      raw.includes('"tacho":"rest"') ||
      raw.includes('"tacho":"work"') ||
      raw.includes('"state":"rest"') ||
      raw.includes('"state":"break"') ||
      raw.includes('"mode":"rest"') ||
      raw.includes('"mode":"work"')
    ) {
      return true;
    }
    if (reading.dtc_codes && typeof reading.dtc_codes === 'object') {
      const dtcStr = JSON.stringify(reading.dtc_codes).toLowerCase();
      if (dtcStr.includes('rest') || dtcStr.includes('work') || dtcStr.includes('break')) {
        return true;
      }
    }
    return false;
  }

  /**
   * Evaluates circular geofence proximity to active stop, manages dwell time, tachometer triggers,
   * and exit detection for autonomous stop progression (Plan 2 / GEO-01, GEO-03, GEO-04).
   */
  async processGeofenceProgression(
    companyId: string,
    vehicle: { id: string; license_plate: string | null },
    reading: TelemetryRecord,
    nowMs: number = Date.now()
  ): Promise<{
    inside: boolean;
    distanceMeters: number;
    eventTriggered: 'none' | 'entered' | 'exited' | 'likely_arrived' | 'likely_departed';
  }> {
    if (reading.lat === null || reading.lat === undefined || reading.lng === null || reading.lng === undefined) {
      return { inside: false, distanceMeters: 0, eventTriggered: 'none' };
    }

    const segment = await this.getVehicleCorridorSegment(companyId, vehicle.id, vehicle.license_plate);
    if (!segment) {
      return { inside: false, distanceMeters: 0, eventTriggered: 'none' };
    }

    const radiusMeters = segment.geofenceRadiusMeters ?? 500;
    const distanceMeters = calculateDistanceMeters(
      reading.lat,
      reading.lng,
      segment.destination.lat,
      segment.destination.lng
    );
    const isInside = distanceMeters <= radiusMeters;
    const plateStr = vehicle.license_plate || vehicle.id;

    const memKey = `${companyId}:${vehicle.id}`;
    let state = inMemGeofenceState.get(memKey) || { inside: false };

    const insideKey = `telemetry:geofence_inside:${companyId}:${vehicle.id}`;
    const dwellKey = `telemetry:geofence_dwell:${companyId}:${vehicle.id}`;
    const exitKey = `telemetry:geofence_exit:${companyId}:${vehicle.id}`;
    const statusKey = `telemetry:geofence_status:${companyId}:${vehicle.id}`;

    // Read previous inside state from Redis if available
    let wasInside = state.inside;
    try {
      if (redisClient && redisClient.isOpen) {
        const storedInside = await redisClient.get(insideKey);
        if (storedInside !== null) wasInside = storedInside === 'true';
      }
    } catch (e) {}

    let currentStatus = state.status;
    try {
      if (redisClient && redisClient.isOpen) {
        const storedStatus = await redisClient.get(statusKey);
        if (storedStatus) currentStatus = storedStatus;
      }
    } catch (e) {}

    let eventTriggered: 'none' | 'entered' | 'exited' | 'likely_arrived' | 'likely_departed' = 'none';
    const speed = reading.speed_kmh ?? 0;
    const engineRunning = Boolean(reading.is_idling || (reading.rpm && reading.rpm > 0) || speed > 0);

    if (isInside) {
      // 1. Geofence Entry (GEO-01)
      if (!wasInside) {
        eventTriggered = 'entered';
        emitToRoom(`company:${companyId}`, 'telematics.geofence.entered', {
          vehicleId: vehicle.id,
          licensePlate: plateStr,
          stopId: segment.stopId,
          locationName: segment.destination.name,
          distanceMeters: Math.round(distanceMeters),
          geofenceRadiusMeters: radiusMeters,
          speedKmh: speed,
          engineRunning,
          timestamp: new Date(nowMs).toISOString(),
        });

        this.evaluateMiniProgramTriggers(companyId, 'telematics.geofence.entered', {
          vehicleId: vehicle.id,
          licensePlate: plateStr,
          stopId: segment.stopId,
          locationName: segment.destination.name,
          speedKmh: speed,
        }).catch(() => {});
      }

      state.inside = true;
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.set(insideKey, 'true');
          await redisClient.del(exitKey);
        }
      } catch (e) {}

      // 2. Arrival Dwell Detection (GEO-03)
      // Arrived when speed < 2 km/h for 3 consecutive minutes OR tachometer indicates rest/work
      const isTachoReinforced = this.detectTachometerWorkOrRest(reading);

      if (speed < 2) {
        let dwellStartMs = state.dwellStartMs ?? nowMs;
        try {
          if (redisClient && redisClient.isOpen) {
            const storedDwell = await redisClient.get(dwellKey);
            if (storedDwell) {
              dwellStartMs = Number(storedDwell);
            } else {
              await redisClient.set(dwellKey, String(nowMs));
            }
          }
        } catch (e) {}
        state.dwellStartMs = dwellStartMs;

        const dwellDurationMs = Math.max(0, nowMs - dwellStartMs);
        const dwellMinutes = Math.floor(dwellDurationMs / 60000);

        if (
          (dwellDurationMs >= 180000 || isTachoReinforced) &&
          currentStatus !== 'suggested_arrival' &&
          currentStatus !== 'arrived'
        ) {
          currentStatus = 'suggested_arrival';
          state.status = 'suggested_arrival';
          eventTriggered = 'likely_arrived';

          try {
            if (redisClient && redisClient.isOpen) {
              await redisClient.set(statusKey, 'suggested_arrival');
            }
          } catch (e) {}

          // Register in suggested stops for auto-approval sweeper
          inMemSuggestedStops.set(memKey, {
            companyId,
            vehicleId: vehicle.id,
            stopId: segment.stopId,
            loadId: segment.loadId,
            status: 'suggested_arrival',
            suggestedAtMs: nowMs,
          });

          // Emit real-time likely_arrived event to driver PWA and dispatcher
          emitToRoom(`company:${companyId}`, 'telematics.stop.likely_arrived', {
            vehicleId: vehicle.id,
            licensePlate: plateStr,
            loadId: segment.loadId,
            stopId: segment.stopId,
            locationName: segment.destination.name,
            dwellMinutes,
            speedKmh: speed,
            tachometerReinforced: isTachoReinforced,
            status: 'suggested_arrival',
            suggestedAt: new Date(nowMs).toISOString(),
          });

          // Persist intermediate suggested status to vehicle table
          await updateVehicleTripStatus(vehicle.id, companyId, 'suggested_arrival');

          // Update stop record status if stopId is present
          if (segment.stopId) {
            try {
              const stop = await recordsRepository.findRecord(segment.stopId, companyId);
              if (stop) {
                const existingProps = (stop.props as Record<string, unknown>) || {};
                await recordsRepository.updateRecord(segment.stopId, companyId, {
                  props: {
                    ...existingProps,
                    status: 'suggested_arrival',
                    suggested_at: new Date(nowMs).toISOString(),
                  },
                });
              }
            } catch (err) {
              console.warn('[TelematicsIngressService] Error updating stop to suggested_arrival:', err);
            }
          }
        }
      } else {
        // Vehicle moving inside yard (speed >= 2) — reset dwell start if not yet arrived
        if (currentStatus !== 'suggested_arrival' && currentStatus !== 'arrived') {
          state.dwellStartMs = undefined;
          try {
            if (redisClient && redisClient.isOpen) {
              await redisClient.del(dwellKey);
            }
          } catch (e) {}
        }
      }
    } else {
      // 3. Geofence Exit (GEO-01)
      if (wasInside) {
        eventTriggered = 'exited';
        emitToRoom(`company:${companyId}`, 'telematics.geofence.exited', {
          vehicleId: vehicle.id,
          licensePlate: plateStr,
          stopId: segment.stopId,
          locationName: segment.destination.name,
          distanceMeters: Math.round(distanceMeters),
          geofenceRadiusMeters: radiusMeters,
          speedKmh: speed,
          engineRunning,
          timestamp: new Date(nowMs).toISOString(),
        });

        this.evaluateMiniProgramTriggers(companyId, 'telematics.geofence.exited', {
          vehicleId: vehicle.id,
          licensePlate: plateStr,
          stopId: segment.stopId,
          locationName: segment.destination.name,
          speedKmh: speed,
        }).catch(() => {});
      }

      state.inside = false;
      state.dwellStartMs = undefined;
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.set(insideKey, 'false');
          await redisClient.del(dwellKey);
        }
      } catch (e) {}

      // 4. Departure Exit Detection (GEO-04)
      // Departed when outside geofence and speed > 15 km/h for 1 minute
      if (speed > 15 && (currentStatus === 'suggested_arrival' || currentStatus === 'arrived')) {
        let exitStartMs = state.exitStartMs ?? nowMs;
        try {
          if (redisClient && redisClient.isOpen) {
            const storedExit = await redisClient.get(exitKey);
            if (storedExit) {
              exitStartMs = Number(storedExit);
            } else {
              await redisClient.set(exitKey, String(nowMs));
            }
          }
        } catch (e) {}
        state.exitStartMs = exitStartMs;

        const exitDurationMs = Math.max(0, nowMs - exitStartMs);
        const exitMinutes = Math.floor(exitDurationMs / 60000);

        if (exitDurationMs >= 60000) {
          currentStatus = 'suggested_departure';
          state.status = 'suggested_departure';
          eventTriggered = 'likely_departed';

          try {
            if (redisClient && redisClient.isOpen) {
              await redisClient.set(statusKey, 'suggested_departure');
            }
          } catch (e) {}

          inMemSuggestedStops.set(memKey, {
            companyId,
            vehicleId: vehicle.id,
            stopId: segment.stopId,
            loadId: segment.loadId,
            status: 'suggested_departure',
            suggestedAtMs: nowMs,
          });

          // Emit likely_departed event to driver PWA and dispatcher
          emitToRoom(`company:${companyId}`, 'telematics.stop.likely_departed', {
            vehicleId: vehicle.id,
            licensePlate: plateStr,
            loadId: segment.loadId,
            stopId: segment.stopId,
            locationName: segment.destination.name,
            speedKmh: speed,
            exitMinutes,
            status: 'suggested_departure',
            suggestedAt: new Date(nowMs).toISOString(),
          });

          // Persist intermediate status
          await updateVehicleTripStatus(vehicle.id, companyId, 'suggested_departure');

          if (segment.stopId) {
            try {
              const stop = await recordsRepository.findRecord(segment.stopId, companyId);
              if (stop) {
                const existingProps = (stop.props as Record<string, unknown>) || {};
                await recordsRepository.updateRecord(segment.stopId, companyId, {
                  props: {
                    ...existingProps,
                    status: 'suggested_departure',
                    suggested_at: new Date(nowMs).toISOString(),
                  },
                });
              }
            } catch (err) {
              console.warn('[TelematicsIngressService] Error updating stop to suggested_departure:', err);
            }
          }
        }
      } else if (speed <= 15) {
        state.exitStartMs = undefined;
        try {
          if (redisClient && redisClient.isOpen) {
            await redisClient.del(exitKey);
          }
        } catch (e) {}
      }
    }

    inMemGeofenceState.set(memKey, state);
    return { inside: isInside, distanceMeters, eventTriggered };
  }

  /**
   * Sweeper that automatically auto-confirms stale suggested arrival / departure states
   * older than the threshold (default: 30 minutes = 1,800,000ms).
   */
  async checkAndAutoApproveStaleStops(
    companyId?: string,
    timeoutMs: number = 30 * 60 * 1000,
    nowMs: number = Date.now()
  ): Promise<{
    approvedArrivals: number;
    approvedDepartures: number;
  }> {
    let approvedArrivals = 0;
    let approvedDepartures = 0;

    // 1. Process in-memory suggested stops
    for (const [key, item] of Array.from(inMemSuggestedStops.entries())) {
      if (companyId && item.companyId !== companyId) continue;

      if (nowMs - item.suggestedAtMs >= timeoutMs) {
        if (item.status === 'suggested_arrival') {
          approvedArrivals++;
          emitToRoom(`company:${item.companyId}`, 'telematics.stop.auto_confirmed', {
            vehicleId: item.vehicleId,
            stopId: item.stopId,
            loadId: item.loadId,
            previousStatus: 'suggested_arrival',
            status: 'arrived',
            autoConfirmed: true,
            reason: 'timeout_30m',
            timestamp: new Date(nowMs).toISOString(),
          });

          await updateVehicleTripStatus(item.vehicleId, item.companyId, 'arrived');
          if (item.stopId) {
            try {
              const stop = await recordsRepository.findRecord(item.stopId, item.companyId);
              if (stop) {
                const existingProps = (stop.props as Record<string, unknown>) || {};
                await recordsRepository.updateRecord(item.stopId, item.companyId, {
                  props: {
                    ...existingProps,
                    status: 'arrived',
                    arrived_at: new Date(nowMs).toISOString(),
                  },
                });
              }
            } catch (e) {}
          }
        } else if (item.status === 'suggested_departure') {
          approvedDepartures++;
          emitToRoom(`company:${item.companyId}`, 'telematics.stop.auto_confirmed', {
            vehicleId: item.vehicleId,
            stopId: item.stopId,
            loadId: item.loadId,
            previousStatus: 'suggested_departure',
            status: 'departed',
            autoConfirmed: true,
            reason: 'timeout_30m',
            timestamp: new Date(nowMs).toISOString(),
          });

          await updateVehicleTripStatus(item.vehicleId, item.companyId, 'in_transit');
          if (item.stopId) {
            try {
              const stop = await recordsRepository.findRecord(item.stopId, item.companyId);
              if (stop) {
                const existingProps = (stop.props as Record<string, unknown>) || {};
                await recordsRepository.updateRecord(item.stopId, item.companyId, {
                  props: {
                    ...existingProps,
                    status: 'departed',
                    departed_at: new Date(nowMs).toISOString(),
                  },
                });
              }
            } catch (e) {}
          }
        }
        inMemSuggestedStops.delete(key);
      }
    }

    // 2. Also query DB for any suggested stops that might have originated elsewhere
    try {
      const { rows } = await db.query<{ id: string; company_id: string; props: Record<string, unknown> }>(
        `SELECT id, company_id, props FROM collection_records
         WHERE ($1::uuid IS NULL OR company_id = $1)
           AND props->>'status' IN ('suggested_arrival', 'suggested_departure')`,
        [companyId || null]
      );

      for (const row of rows) {
        const suggestedAtStr = (row.props?.suggested_at as string) || (row.props?.status_updated_at as string);
        if (suggestedAtStr) {
          const suggestedTime = new Date(suggestedAtStr).getTime();
          if (nowMs - suggestedTime >= timeoutMs) {
            const currentStatus = row.props.status as string;
            const targetStatus = currentStatus === 'suggested_arrival' ? 'arrived' : 'departed';
            const loadId = row.props.load as string | undefined;

            if (currentStatus === 'suggested_arrival') approvedArrivals++;
            else approvedDepartures++;

            await recordsRepository.updateRecord(row.id, row.company_id, {
              props: {
                ...row.props,
                status: targetStatus,
                ...(targetStatus === 'arrived'
                  ? { arrived_at: new Date(nowMs).toISOString() }
                  : { departed_at: new Date(nowMs).toISOString() }),
              },
            });

            emitToRoom(`company:${row.company_id}`, 'telematics.stop.auto_confirmed', {
              stopId: row.id,
              loadId,
              previousStatus: currentStatus,
              status: targetStatus,
              autoConfirmed: true,
              reason: 'timeout_30m',
              timestamp: new Date(nowMs).toISOString(),
            });
          }
        }
      }
    } catch (dbErr) {
      // Opportunistic DB sweep
    }

    return { approvedArrivals, approvedDepartures };
  }

  /**
   * Evaluates driver card presence during vehicle movement (ING-02).
   */
  async processDriverCardCompliance(
    companyId: string,
    vehicle: { id: string; license_plate: string | null },
    record: TelemetryRecord,
    nowMs: number = Date.now()
  ): Promise<void> {
    const speed = record.speed_kmh ?? 0;
    const dwellKey = `telemetry:card_missing_dwell:${companyId}:${vehicle.id}`;
    const alertKey = `telemetry:alert_card_missing:${companyId}:${vehicle.id}`;

    if (speed > 5 && record.driver_card_present === false) {
      let dwellStartMs = nowMs;
      try {
        if (redisClient && redisClient.isOpen) {
          const stored = await redisClient.get(dwellKey);
          if (stored) {
            dwellStartMs = Number(stored);
          } else {
            await redisClient.set(dwellKey, String(nowMs));
          }
        }
      } catch (e) {}

      if (nowMs - dwellStartMs >= 15000) {
        let isAlerted = false;
        try {
          if (redisClient && redisClient.isOpen) {
            isAlerted = (await redisClient.get(alertKey)) === 'true';
          }
        } catch (e) {}

        if (!isAlerted) {
          // Check for active load assignment
          const segment = await this.getVehicleCorridorSegment(companyId, vehicle.id, vehicle.license_plate);
          const severity = segment && segment.loadId ? 'critical' : 'warning';
          
          await exceptionsService.create(companyId, {
            type: 'aetr_violation',
            severity,
            title: 'Missing Driver Card',
            message: 'Vehicle is moving without a driver card inserted.',
            vehicle_id: vehicle.id,
          });

          this.evaluateMiniProgramTriggers(companyId, 'telematics.tachograph.card_missing', {
            vehicleId: vehicle.id,
            licensePlate: vehicle.license_plate,
            severity,
            speedKmh: speed,
          }).catch(() => {});

          try {
            if (redisClient && redisClient.isOpen) {
              await redisClient.setEx(alertKey, 900, 'true'); // 15 min throttle
              await redisClient.del(dwellKey);
            }
          } catch (e) {}
        }
      }
    } else if (speed <= 5 || record.driver_card_present) {
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.del(dwellKey);
        }
      } catch (e) {}
    }
  }

  /**
   * Differentiates minor idling from tampering during rest periods (ING-03).
   */
  async processRestPeriodCompliance(
    companyId: string,
    vehicle: { id: string; license_plate: string | null },
    record: TelemetryRecord,
    nowMs: number = Date.now()
  ): Promise<void> {
    if (record.tachograph_mode !== 'rest') {
      try {
        if (redisClient && redisClient.isOpen) {
          await redisClient.del(`telemetry:rest_idle_dwell:${companyId}:${vehicle.id}`);
        }
      } catch (e) {}
      return;
    }

    const speed = record.speed_kmh ?? 0;
    const alertKeyPrefix = `telemetry:alert_rest_violation:${companyId}:${vehicle.id}`;

    if (speed > 5) {
      // Critical movement during rest
      const alertKey = `${alertKeyPrefix}:movement`;
      let isAlerted = false;
      try {
        if (redisClient && redisClient.isOpen) isAlerted = (await redisClient.get(alertKey)) === 'true';
      } catch (e) {}

      if (!isAlerted) {
        await exceptionsService.create(companyId, {
          type: 'aetr_violation',
          severity: 'critical',
          title: 'AETR Rest Interrupted',
          message: 'Vehicle movement detected during tachograph rest period.',
          vehicle_id: vehicle.id,
        });

        this.evaluateMiniProgramTriggers(companyId, 'telematics.aetr.violation', {
          vehicleId: vehicle.id,
          licensePlate: vehicle.license_plate,
          tachographMode: record.tachograph_mode,
          speedKmh: speed,
        }).catch(() => {});
        try {
          if (redisClient && redisClient.isOpen) await redisClient.setEx(alertKey, 900, 'true');
        } catch (e) {}
      }
    } else if (record.is_idling) {
      // Prolonged idling during rest
      const dwellKey = `telemetry:rest_idle_dwell:${companyId}:${vehicle.id}`;
      let dwellStartMs = nowMs;
      try {
        if (redisClient && redisClient.isOpen) {
          const stored = await redisClient.get(dwellKey);
          if (stored) dwellStartMs = Number(stored);
          else await redisClient.set(dwellKey, String(nowMs));
        }
      } catch (e) {}

      if (nowMs - dwellStartMs >= 600000) { // 10 minutes
        const alertKey = `${alertKeyPrefix}:idling`;
        let isAlerted = false;
        try {
          if (redisClient && redisClient.isOpen) isAlerted = (await redisClient.get(alertKey)) === 'true';
        } catch (e) {}

        if (!isAlerted) {
          await exceptionsService.create(companyId, {
            type: 'aetr_violation',
            severity: 'warning',
            title: 'Prolonged Engine Activity during Rest',
            message: 'Vehicle engine is running for >10m while on rest period.',
            vehicle_id: vehicle.id,
          });
          try {
            if (redisClient && redisClient.isOpen) {
              await redisClient.setEx(alertKey, 900, 'true');
              await redisClient.del(dwellKey);
            }
          } catch (e) {}
        }
      }
    } else {
      try {
        if (redisClient && redisClient.isOpen) await redisClient.del(`telemetry:rest_idle_dwell:${companyId}:${vehicle.id}`);
      } catch (e) {}
    }
  }

  /**
   * Stacks ETA with AETR constraints dynamically based on live speed and distance (ETA-01).
   */
  async processDynamicEta(
    companyId: string,
    vehicle: { id: string; license_plate: string | null },
    record: TelemetryRecord,
    nowMs: number = Date.now()
  ): Promise<void> {
    if (record.lat === null || record.lat === undefined || record.lng === null || record.lng === undefined) return;
    
    const segment = await this.getVehicleCorridorSegment(companyId, vehicle.id, vehicle.license_plate);
    if (!segment || !segment.loadId) return;

    const remainingKmMeters = calculateDistanceMeters(
      record.lat,
      record.lng,
      segment.destination.lat,
      segment.destination.lng
    );
    const remainingKm = remainingKmMeters / 1000;
    
    if (remainingKm < 1) return; // Almost arrived

    // Cap effective speed between 50 and 85 km/h
    const speed = record.speed_kmh ?? 0;
    const vEff = Math.min(85, Math.max(50, speed === 0 ? 65 : speed)); 
    
    let driveTimeMin = (remainingKm / vEff) * 60;
    
    // Simulate simple AETR constraints based on phase 91 rules
    // Normally fetched via `aetrFor(continuous, daily, weekly)` 
    // Remaining Continuous Drive (max 270 min = 4.5h)
    let aetrDelayMin = 0;
    let restExplanation = '';

    // E.g., if driveTimeMin > 270, add 45m break for every 4.5h
    if (driveTimeMin > 270) {
       const breaksNeeded = Math.floor(driveTimeMin / 270);
       aetrDelayMin += breaksNeeded * 45;
       restExplanation += `+${breaksNeeded * 45}m (AETR Breaks) `;
    }
    // E.g., if total drive > 9h (540m), add 11h (660m) daily rest
    if (driveTimeMin > 540) {
       aetrDelayMin += 660;
       restExplanation += `+11h (AETR Daily Rest) `;
    }

    const totalTimeMin = driveTimeMin + aetrDelayMin;
    const calculatedEta = new Date(nowMs + totalTimeMin * 60000).toISOString();

    // Persist and emit
    try {
      const load = await recordsRepository.findRecord(segment.loadId, companyId);
      if (load) {
        const props = (load.props as Record<string, unknown>) || {};
        await recordsRepository.updateRecord(segment.loadId, companyId, {
          props: {
            ...props,
            calculated_eta: calculatedEta,
            eta_aetr_delay_min: aetrDelayMin,
            eta_rest_explanation: restExplanation.trim() || undefined,
          }
        });

        emitToRoom(`company:${companyId}`, 'telematics.eta.updated', {
          loadId: segment.loadId,
          vehicleId: vehicle.id,
          calculatedEta,
          aetrDelayMin,
          restExplanation,
          timestamp: new Date(nowMs).toISOString(),
        });
      }
    } catch (e) {
      console.warn('[TelematicsIngressService] Error updating dynamic ETA:', e);
    }
  }

  /**
   * Matches CAN-bus events to subscribed active Mini Programs and triggers automated headless execution (PROG-02).
   */
  async evaluateMiniProgramTriggers(
    companyId: string,
    eventType: string,
    payload: Record<string, unknown>
  ): Promise<number> {
    try {
      const { rows: programs } = await db.query<{ id: string; project_id: string; name: string; config: any }>(
        `SELECT id, project_id, name, config FROM programs WHERE company_id = $1 AND (status IS NULL OR status = 'active' OR status = 'approved')`,
        [companyId]
      );

      let triggeredCount = 0;
      for (const prog of programs) {
        const triggers = prog.config?.triggers;
        if (!Array.isArray(triggers)) continue;

        const isMatch = triggers.some((t: any) => {
          if (!t || typeof t !== 'object') return false;
          if (t.type === eventType || t.type === 'telematics.*') return true;
          if (eventType.startsWith('telematics.dtc.') && t.type === 'telematics.dtc.*') return true;
          if (eventType.startsWith('telematics.geofence.') && t.type === 'telematics.geofence.*') return true;
          return false;
        });

        if (isMatch) {
          triggeredCount++;
          const plate = String(payload.licensePlate || payload.plate || 'Fleet Truck');
          const driverName = String(payload.driverName || payload.driver_name || 'Driver');
          const nowIso = new Date().toISOString();

          const vars = {
            plate,
            driver_name: driverName,
            dtc_code: payload.dtcCode || payload.code || null,
            severity: payload.severity || 'warning',
            location: payload.location || (payload.lat && payload.lng ? `${payload.lat}, ${payload.lng}` : null),
            timestamp: nowIso,
            trigger_event: eventType,
          };

          const dataset = [{
            ...payload,
            plate,
            driver_name: driverName,
            triggered_at: nowIso,
          }];

          const inputData = {
            vars,
            dataset,
            trigger: 'telematics_event',
            eventType,
          };

          const outputData = {
            summary: `Automated run triggered by CAN-bus event ${eventType} for ${plate}`,
            run_at: nowIso,
          };

          let projectId = prog.project_id;
          if (!projectId) {
            const { rows: pRows } = await db.query<{ id: string }>(`SELECT id FROM projects WHERE company_id = $1 LIMIT 1`, [companyId]);
            projectId = pRows[0]?.id;
          }

          if (projectId) {
            const { rows: runRows } = await db.query<{ id: string }>(
              `INSERT INTO program_runs (program_id, project_id, status, input_data, output_data, started_at, completed_at)
               VALUES ($1, $2, 'success', $3, $4, NOW(), NOW())
               RETURNING id`,
              [prog.id, projectId, JSON.stringify(inputData), JSON.stringify(outputData)]
            );
            const runId = runRows[0]?.id;

            emitToRoom(`company:${companyId}`, 'program.triggered_by_telematics', {
              programId: prog.id,
              programName: prog.name,
              runId,
              eventType,
              plate,
              timestamp: nowIso,
            });
          }
        }
      }
      return triggeredCount;
    } catch (err) {
      console.error('[TelematicsIngressService] Error evaluating mini program triggers:', err);
      return 0;
    }
  }

  /**
   * Resets in-memory corridor, geofence, and suggested stop states (used for test isolation).
   */
  resetTestState(): void {
    inMemCorridorMap.clear();
    inMemGeofenceState.clear();
    inMemSuggestedStops.clear();
    inMemCorridorAlerts.clear();
  }
}

export interface ActiveCorridorSegment {
  origin: { lat: number; lng: number; name?: string };
  destination: { lat: number; lng: number; name?: string };
  loadId?: string;
  stopId?: string;
  corridorWidthMeters?: number; // default 20000 (20km)
  geofenceRadiusMeters?: number; // default 500m
}

const inMemCorridorMap = new Map<string, ActiveCorridorSegment>();
const inMemGeofenceState = new Map<
  string,
  { inside: boolean; dwellStartMs?: number; exitStartMs?: number; status?: string }
>();
const inMemSuggestedStops = new Map<
  string,
  {
    companyId: string;
    vehicleId: string;
    stopId?: string;
    loadId?: string;
    status: 'suggested_arrival' | 'suggested_departure';
    suggestedAtMs: number;
  }
>();
const inMemCorridorAlerts = new Set<string>();

export const telematicsIngressService = new TelematicsIngressService();
