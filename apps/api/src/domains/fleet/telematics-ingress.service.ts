import { parseTeltonika } from '../connectors/codecs/teltonikaCodec';
import { parseRuptela } from '../connectors/codecs/ruptelaCodec';
import {
  insertTelemetryReadings,
  resolveImeiToVehicle,
  upsertUnmappedDevice,
  updateVehicleLiveState,
  fetchIngressDiagnosticsData,
} from './telematics-ingress.repository';
import { TelemetryRecord, IngressHealthDiagnostics } from './telematics.types';
import { redisClient } from '../../core/db/redis';
import { emitToRoom } from '../../core/realtime/bus';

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
        await updateVehicleLiveState(vehicle.id, companyId, latestRecord);

        // Update Redis vitals cache (TTL 24 hours = 86400s)
        await this.cacheLatestVitals(companyId, vehicle.id, latestRecord);

        // Real-time event emission to dispatcher room
        emitToRoom(`company:${companyId}`, 'telematics.ping.received', {
          vehicleId: vehicle.id,
          licensePlate: vehicle.license_plate,
          data: latestRecord,
        });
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
}

export const telematicsIngressService = new TelematicsIngressService();
