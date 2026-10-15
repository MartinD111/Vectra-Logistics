import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { TelemetryRecord, UnmappedDevice } from './telematics.types';

export interface VehicleMapping {
  id: string;
  license_plate: string | null;
  device_imei: string | null;
}

/**
 * Resolves a telematics device IMEI or hardware identifier to a company vehicle.
 */
export async function resolveImeiToVehicle(
  companyId: string,
  imei: string,
  client?: PoolClient,
  exactDeviceBinding = false,
): Promise<VehicleMapping | null> {
  if (!imei) return null;

  try {
    const queryExecutor = client ?? db;
    const { rows } = await queryExecutor.query<VehicleMapping>(
      exactDeviceBinding
        ? `SELECT id, license_plate, device_imei
           FROM vehicles WHERE company_id = $1 AND device_imei = $2
           LIMIT 1${client ? ' FOR SHARE' : ''}`
        : `SELECT id, license_plate, device_imei
           FROM vehicles
           WHERE company_id = $1
             AND (device_imei = $2 OR license_plate = $2)
           LIMIT 1`,
      [companyId, imei],
    );

    return rows[0] ?? null;
  } catch (err) {
    if (client) throw err;
    console.error('[TelematicsIngressRepository] resolveImeiToVehicle error:', err);
    return null;
  }
}

/**
 * Inserts one or more normalized telemetry readings for a company into PostgreSQL.
 */
export async function insertTelemetryReadings(
  companyId: string,
  records: TelemetryRecord[],
  client?: PoolClient,
): Promise<TelemetryRecord[]> {
  if (!records || records.length === 0) return [];

  const rowPlaceholders: string[] = [];
  const values: any[] = [];

  records.forEach((record, idx) => {
    const base = idx * 17;
    rowPlaceholders.push(
      `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}, $${base + 13}, $${base + 14}, $${base + 15}, $${base + 16}, $${base + 17})`
    );

    values.push(
      companyId,
      record.vehicle_id ?? null,
      record.device_imei,
      record.timestamp instanceof Date ? record.timestamp.toISOString() : record.timestamp,
      record.lat ?? null,
      record.lng ?? null,
      record.speed_kmh ?? null,
      record.rpm ?? null,
      record.fuel_pct ?? null,
      record.fuel_rate_lh ?? null,
      record.odometer_km ?? null,
      record.engine_hours ?? null,
      record.coolant_temp_c ?? null,
      record.is_idling ?? null,
      record.dtc_codes ? JSON.stringify(record.dtc_codes) : null,
      typeof record.raw_payload === 'string'
        ? record.raw_payload
        : record.raw_payload
        ? JSON.stringify(record.raw_payload)
        : null,
      record.source_provenance === 'verified_live' ? 'verified_live' : 'unverified',
    );
  });

  const query = `
    INSERT INTO vehicle_telemetry_readings (
      company_id, vehicle_id, device_imei, timestamp, lat, lng,
      speed_kmh, rpm, fuel_pct, fuel_rate_lh, odometer_km, engine_hours,
      coolant_temp_c, is_idling, dtc_codes, raw_payload, source_provenance
    )
    VALUES ${rowPlaceholders.join(', ')}
    RETURNING *
  `;

  try {
    const { rows } = await (client ?? db).query<TelemetryRecord>(query, values);
    return rows;
  } catch (err) {
    console.error('[TelematicsIngressRepository] insertTelemetryReadings error:', err);
    throw err;
  }
}

/**
 * Inserts or updates an unmapped telematics device seen on this tenant.
 */
export async function upsertUnmappedDevice(
  companyId: string,
  imei: string,
  payload: any
): Promise<UnmappedDevice> {
  const payloadStr =
    typeof payload === 'string' ? payload : payload ? JSON.stringify(payload) : null;

  try {
    const { rows } = await db.query<UnmappedDevice>(
      `INSERT INTO unmapped_telematics_devices (company_id, device_imei, last_seen_at, last_payload)
       VALUES ($1, $2, NOW(), $3)
       ON CONFLICT (company_id, device_imei)
       DO UPDATE SET
         last_seen_at = NOW(),
         last_payload = EXCLUDED.last_payload
       RETURNING *`,
      [companyId, imei, payloadStr]
    );

    return rows[0];
  } catch (err) {
    console.error('[TelematicsIngressRepository] upsertUnmappedDevice error:', err);
    throw err;
  }
}

/**
 * Updates vehicle table live state (GPS, speed, odometer, sync timestamp).
 */
export async function updateVehicleLiveState(
  vehicleId: string,
  companyId: string,
  reading: TelemetryRecord,
  tripStatusOverride?: string | null,
  client?: PoolClient,
): Promise<void> {
  const queryExecutor = client ?? db;
  try {
    await queryExecutor.query(
      `UPDATE vehicles SET
        gps_lat = COALESCE($1, gps_lat),
        gps_lng = COALESCE($2, gps_lng),
        speed_kmh = COALESCE($3, speed_kmh),
        trip_status = CASE
          WHEN $7::text IS NOT NULL AND $7::text <> '' THEN $7::text
          WHEN trip_status IN ('suggested_arrival', 'suggested_departure') THEN trip_status
          WHEN $4 = TRUE THEN 'idle'
          WHEN $3 > 0 THEN 'in_transit'
          ELSE 'stopped'
        END,
        last_synced_at = NOW()
       WHERE id = $5 AND company_id = $6`,
      [
        reading.lat,
        reading.lng,
        reading.speed_kmh,
        reading.is_idling,
        vehicleId,
        companyId,
        tripStatusOverride ?? reading.trip_status ?? null,
      ]
    );
  } catch (err) {
    if (client) throw err;
    console.error('[TelematicsIngressRepository] updateVehicleLiveState error:', err);
  }
}

/**
 * Updates vehicle trip status directly in the vehicles table.
 */
export async function updateVehicleTripStatus(
  vehicleId: string,
  companyId: string,
  tripStatus: string
): Promise<void> {
  try {
    await db.query(
      `UPDATE vehicles SET trip_status = $1, last_synced_at = NOW() WHERE id = $2 AND company_id = $3`,
      [tripStatus, vehicleId, companyId]
    );
  } catch (err) {
    console.error('[TelematicsIngressRepository] updateVehicleTripStatus error:', err);
  }
}

/**
 * Fetches ingress statistics and device statuses for health diagnostics.
 */
export async function fetchIngressDiagnosticsData(companyId: string): Promise<{
  last1hCount: number;
  last24hCount: number;
  deviceStatuses: Array<{
    device_imei: string;
    vehicle_id: string | null;
    license_plate: string | null;
    last_seen_at: string | null;
    status: 'active' | 'delayed' | 'offline';
  }>;
}> {
  try {
    const { rows: stats1h } = await db.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM vehicle_telemetry_readings
       WHERE company_id = $1 AND timestamp >= NOW() - INTERVAL '1 hour'`,
      [companyId]
    );

    const { rows: stats24h } = await db.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM vehicle_telemetry_readings
       WHERE company_id = $1 AND timestamp >= NOW() - INTERVAL '24 hours'`,
      [companyId]
    );

    const { rows: devices } = await db.query<{
      device_imei: string;
      vehicle_id: string | null;
      license_plate: string | null;
      last_seen_at: string | null;
      minutes_ago: number | null;
    }>(
      `SELECT
         v.device_imei,
         v.id AS vehicle_id,
         v.license_plate,
         MAX(r.timestamp) AS last_seen_at,
         EXTRACT(EPOCH FROM (NOW() - MAX(r.timestamp))) / 60.0 AS minutes_ago
       FROM vehicles v
       LEFT JOIN vehicle_telemetry_readings r
         ON v.id = r.vehicle_id AND r.company_id = v.company_id
       WHERE v.company_id = $1 AND v.device_imei IS NOT NULL
       GROUP BY v.device_imei, v.id, v.license_plate
       ORDER BY last_seen_at DESC NULLS LAST`,
      [companyId]
    );

    const formattedDevices = devices.map((d) => {
      let status: 'active' | 'delayed' | 'offline' = 'offline';
      if (d.minutes_ago !== null && !isNaN(d.minutes_ago)) {
        if (d.minutes_ago <= 5) status = 'active';
        else if (d.minutes_ago <= 30) status = 'delayed';
      }
      return {
        device_imei: d.device_imei,
        vehicle_id: d.vehicle_id,
        license_plate: d.license_plate,
        last_seen_at: d.last_seen_at,
        status,
      };
    });

    return {
      last1hCount: Number(stats1h[0]?.count ?? 0),
      last24hCount: Number(stats24h[0]?.count ?? 0),
      deviceStatuses: formattedDevices,
    };
  } catch (err) {
    console.error('[TelematicsIngressRepository] fetchIngressDiagnosticsData error:', err);
    return {
      last1hCount: 0,
      last24hCount: 0,
      deviceStatuses: [],
    };
  }
}
