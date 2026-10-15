import { db } from '../../core/db';
import {
  DispatchTodayRow, DispatchTowerActivityRow, DispatchTowerExceptionRow,
  DispatchTowerLtlSuggestionRow, DispatchTowerRelations, DispatchTowerStopRow,
  DispatchTowerTelemetryRow, Driver, FleetOverviewVehicleRow, Vehicle,
} from './fleet.types';
import { CreateDriverDto } from './dto/create-driver.dto';
import { UpdateDriverDto } from './dto/update-driver.dto';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';

class FleetRepository {
  /**
   * Roster-first overview projection. The schema has no authoritative active
   * vehicle-driver relation, so it intentionally returns no inferred driver.
   */
  async findFleetOverviewRows(companyId: string): Promise<FleetOverviewVehicleRow[]> {
    const { rows } = await db.query<FleetOverviewVehicleRow>(
      `SELECT v.*,
              t.timestamp AS telemetry_timestamp,
              t.source_provenance AS telemetry_provenance,
              t.fuel_pct AS telemetry_fuel_pct,
              t.odometer_km AS telemetry_odometer_km,
              t.dtc_codes AS telemetry_dtc_codes,
              m.status AS maintenance_status,
              m.target_odometer_km AS maintenance_target_odometer_km
       FROM vehicles v
       LEFT JOIN LATERAL (
         SELECT timestamp, source_provenance, fuel_pct, odometer_km, dtc_codes
         FROM vehicle_telemetry_readings
         WHERE company_id = $1 AND vehicle_id = v.id
         ORDER BY timestamp DESC NULLS LAST, id DESC
         LIMIT 1
       ) t ON TRUE
       LEFT JOIN LATERAL (
         SELECT status, target_odometer_km
         FROM vehicle_maintenance_records
         WHERE company_id = $1 AND vehicle_id = v.id
         ORDER BY updated_at DESC, id DESC
         LIMIT 1
       ) m ON TRUE
       WHERE v.company_id = $1
       ORDER BY v.created_at DESC`,
      [companyId],
    );
    return rows;
  }
  /**
   * Returns active load rows plus their real linked shipment props. The
   * company predicate is applied to every collection and record join so a
   * dispatcher can never see another tenant's queue.
   */
  async findDispatchTodayRows(companyId: string): Promise<DispatchTodayRow[]> {
    const { rows } = await db.query<DispatchTodayRow>(
      `SELECT l.id AS load_id,
              l.props AS load_props,
              l.created_at AS load_created_at,
              EXISTS (
                SELECT 1 FROM fleet_exceptions e
                WHERE e.company_id = $1
                  AND e.status = 'active'
                  AND e.detail->>'load_id' = l.id::text
              ) AS has_active_exception,
              s.props AS shipment_props
       FROM data_collections lc
       JOIN collection_records l
         ON l.collection_id = lc.id AND l.company_id = $1
       LEFT JOIN data_collections sc
         ON sc.company_id = $1 AND lower(sc.name) = 'shipments'
       LEFT JOIN collection_records s
         ON s.collection_id = sc.id AND s.company_id = $1
        AND (
          s.props->>'load' = l.id::text
          OR s.props->'load' @> to_jsonb(ARRAY[l.id::text])
          OR l.props->'shipments' @> to_jsonb(ARRAY[s.id::text])
        )
       WHERE lc.company_id = $1 AND lower(lc.name) = 'loads'
       ORDER BY l.created_at DESC, s.id ASC`,
      [companyId],
    );
    return rows;
  }

  /** Tenant-scoped Tower context. This is a read-only aggregate; no query writes or accepts a load by itself. */
  async findDispatchTowerRelations(companyId: string, loadIds: string[]): Promise<DispatchTowerRelations> {
    if (loadIds.length === 0) {
      return { stops: [], activities: [], exceptions: [], telemetry: [], ltl_suggestions: [] };
    }
    const [stops, activities, exceptions, telemetry, suggestions] = await Promise.all([
      db.query<DispatchTowerStopRow>(
        `SELECT s.props->>'load' AS load_id, s.id, s.props
         FROM data_collections sc
         JOIN collection_records s ON s.collection_id = sc.id AND s.company_id = $1
         WHERE sc.company_id = $1 AND lower(sc.name) = 'stops'
           AND s.props->>'load' = ANY($2::text[])`, [companyId, loadIds]),
      db.query<DispatchTowerActivityRow>(
        `SELECT object_id::text AS load_id, occurred_at, verb FROM activity_events
         WHERE tenant_id = $1 AND object_id::text = ANY($2::text[]) ORDER BY occurred_at ASC`, [companyId, loadIds]),
      db.query<DispatchTowerExceptionRow>(
        `SELECT detail->>'load_id' AS load_id, id, severity, title, created_at FROM fleet_exceptions
         WHERE company_id = $1 AND status = 'active' AND detail->>'load_id' = ANY($2::text[])
         ORDER BY created_at DESC`, [companyId, loadIds]),
      db.query<DispatchTowerTelemetryRow>(
        `SELECT l.id::text AS load_id, t.lat, t.lng, t.timestamp AS observed_at
         FROM data_collections lc
         JOIN collection_records l ON l.collection_id = lc.id AND l.company_id = $1
         LEFT JOIN LATERAL (
           SELECT lat, lng, timestamp FROM vehicle_telemetry_readings
           WHERE company_id = $1 AND vehicle_id::text = l.props->>'vehicle_id'
           ORDER BY timestamp DESC NULLS LAST LIMIT 1
         ) t ON TRUE
         WHERE lc.company_id = $1 AND lower(lc.name) = 'loads' AND l.id::text = ANY($2::text[])`, [companyId, loadIds]),
      db.query<DispatchTowerLtlSuggestionRow>(
        `SELECT load_id::text, id, route_label, detour_km, detour_min,
                spare_after_kg, spare_after_pallets, spare_after_volume_m3
         FROM ltl_suggestions
         WHERE company_id = $1 AND status = 'suggested' AND load_id::text = ANY($2::text[])
         ORDER BY margin_eur DESC, created_at DESC`, [companyId, loadIds]),
    ]);
    return {
      stops: stops.rows, activities: activities.rows, exceptions: exceptions.rows,
      telemetry: telemetry.rows, ltl_suggestions: suggestions.rows,
    };
  }

  // ── Drivers ──────────────────────────────────────────────────────────────

  async findDriversByCompany(companyId: string): Promise<Driver[]> {
    const { rows } = await db.query<Driver>(
      `SELECT * FROM drivers WHERE company_id = $1 ORDER BY created_at DESC`,
      [companyId],
    );
    return rows;
  }

  async findDriverById(driverId: string, companyId: string): Promise<Driver | null> {
    const { rows } = await db.query<Driver>(
      `SELECT * FROM drivers WHERE id = $1 AND company_id = $2 LIMIT 1`,
      [driverId, companyId],
    );
    return rows[0] ?? null;
  }

  async findVehicleById(vehicleId: string, companyId: string): Promise<Vehicle | null> {
    const { rows } = await db.query<Vehicle>(
      `SELECT * FROM vehicles WHERE id = $1 AND company_id = $2 LIMIT 1`,
      [vehicleId, companyId],
    );
    return rows[0] ?? null;
  }

  async createDriver(companyId: string, dto: CreateDriverDto): Promise<Driver> {
    const { rows } = await db.query<Driver>(
      `INSERT INTO drivers (company_id, first_name, last_name, phone, email, license_number)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [companyId, dto.first_name, dto.last_name, dto.phone ?? null, dto.email ?? null, dto.license_number ?? null],
    );
    return rows[0];
  }

  async updateDriver(
    driverId: string,
    companyId: string,
    dto: UpdateDriverDto,
  ): Promise<Driver | null> {
    const { rows } = await db.query<Driver>(
      `UPDATE drivers SET
        first_name     = COALESCE($1, first_name),
        last_name      = COALESCE($2, last_name),
        phone          = COALESCE($3, phone),
        email          = COALESCE($4, email),
        license_number = COALESCE($5, license_number),
        status         = COALESCE($6, status),
        updated_at     = NOW()
       WHERE id = $7 AND company_id = $8 RETURNING *`,
      [
        dto.first_name ?? null,
        dto.last_name ?? null,
        dto.phone ?? null,
        dto.email ?? null,
        dto.license_number ?? null,
        dto.status ?? null,
        driverId,
        companyId,
      ],
    );
    return rows[0] ?? null;
  }

  async deleteDriver(driverId: string, companyId: string): Promise<void> {
    await db.query(
      `DELETE FROM drivers WHERE id = $1 AND company_id = $2`,
      [driverId, companyId],
    );
  }

  // ── Vehicles ─────────────────────────────────────────────────────────────

  async findVehiclesByCompany(companyId: string): Promise<Vehicle[]> {
    const { rows } = await db.query<Vehicle>(
      `SELECT * FROM vehicles WHERE company_id = $1 ORDER BY created_at DESC`,
      [companyId],
    );
    return rows;
  }

  async createVehicle(companyId: string, dto: CreateVehicleDto): Promise<Vehicle> {
    const { rows } = await db.query<Vehicle>(
      `INSERT INTO vehicles (company_id, license_plate, vehicle_type, max_weight_kg, max_volume_m3, max_pallets)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [companyId, dto.license_plate, dto.vehicle_type, dto.max_weight_kg, dto.max_volume_m3, dto.max_pallets],
    );
    return rows[0];
  }

  async updateVehicle(
    vehicleId: string,
    companyId: string,
    dto: UpdateVehicleDto,
  ): Promise<Vehicle | null> {
    const { rows } = await db.query<Vehicle>(
      `UPDATE vehicles SET
        license_plate = COALESCE($1, license_plate),
        vehicle_type  = COALESCE($2, vehicle_type),
        max_weight_kg = COALESCE($3, max_weight_kg),
        max_volume_m3 = COALESCE($4, max_volume_m3),
        max_pallets   = COALESCE($5, max_pallets),
        updated_at    = NOW()
       WHERE id = $6 AND company_id = $7 RETURNING *`,
      [
        dto.license_plate ?? null,
        dto.vehicle_type ?? null,
        dto.max_weight_kg ?? null,
        dto.max_volume_m3 ?? null,
        dto.max_pallets ?? null,
        vehicleId,
        companyId,
      ],
    );
    return rows[0] ?? null;
  }

  async deleteVehicle(vehicleId: string, companyId: string): Promise<void> {
    await db.query(
      `DELETE FROM vehicles WHERE id = $1 AND company_id = $2`,
      [vehicleId, companyId],
    );
  }
}

export const fleetRepository = new FleetRepository();
