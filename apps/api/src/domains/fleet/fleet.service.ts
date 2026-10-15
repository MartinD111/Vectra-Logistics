import { AppError } from '../../core/errors/AppError';
import { fleetRepository } from './fleet.repository';
import {
  DispatchToday,
  DispatchTower,
  DispatchTowerActivityRow,
  DispatchTodayCapacity,
  DispatchTodayCreditBlockReason,
  DispatchTowerExceptionRow,
  DispatchTowerFilters,
  DispatchTowerLtlSuggestionRow,
  DispatchTowerRelations,
  DispatchTowerStopRow,
  DispatchTowerTelemetryRow,
  DispatchTodayLoad,
  DispatchTodayRow,
  DispatchTodayStatus,
  Driver,
  FleetOverview,
  Vehicle,
} from './fleet.types';
import { deriveVehicleHealth, normalizeDiagnostics, normalizeMaintenance, normalizeTelemetryProvenance, unavailableDriverEvidence } from './fleet-overview.evidence';
import { deriveVolumeM3 } from '../ltl/capacity';
import { assertLoadCredit } from './dispatch-credit.service';
import type { CollectionRecordRow } from '../records/records.types';
import { CreateDriverSchema, CreateDriverDto } from './dto/create-driver.dto';
import { UpdateDriverSchema, UpdateDriverDto } from './dto/update-driver.dto';
import { CreateVehicleSchema, CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleSchema, UpdateVehicleDto } from './dto/update-vehicle.dto';
import { z } from 'zod';

class FleetService {
  async getFleetOverview(companyId: string): Promise<FleetOverview> {
    const [rows, drivers] = await Promise.all([
      fleetRepository.findFleetOverviewRows(companyId),
      fleetRepository.findDriversByCompany(companyId),
    ]);
    const vehicles = rows.map((row) => {
      const telemetry = normalizeTelemetryProvenance(row.telemetry_provenance, row.telemetry_timestamp);
      const diagnostics = normalizeDiagnostics(row.telemetry_dtc_codes, telemetry);
      const maintenance = normalizeMaintenance(row, telemetry);
      return {
        id: row.id, company_id: row.company_id, license_plate: row.license_plate,
        vehicle_type: row.vehicle_type, max_weight_kg: row.max_weight_kg,
        max_volume_m3: row.max_volume_m3, max_pallets: row.max_pallets,
        created_at: row.created_at, updated_at: row.updated_at,
        assignment: { state: 'unassigned' as const, driver_id: null, reason: 'No authoritative active vehicle-driver relationship is stored' },
        telemetry: { ...telemetry, fuel_pct: telemetry.provenance === 'live' ? row.telemetry_fuel_pct : null, odometer_km: telemetry.provenance === 'live' ? row.telemetry_odometer_km : null },
        diagnostics,
        maintenance,
        health: deriveVehicleHealth(telemetry, diagnostics, maintenance),
      };
    });
    const driverEvidence = unavailableDriverEvidence();
    return {
      generated_at: new Date().toISOString(),
      summary: {
        vehicles: vehicles.length,
        drivers: drivers.length,
        operational_vehicles: vehicles.filter((vehicle) => vehicle.telemetry.provenance === 'live').length,
        attention_vehicles: vehicles.filter((vehicle) => vehicle.health.state === 'available' && (vehicle.health.percent ?? 100) < 100).length,
      },
      vehicles,
      drivers: drivers.map((driver) => ({
        ...driver,
        compliance: driverEvidence,
        safety: { ...driverEvidence, score: null },
        warnings: { ...driverEvidence, count: null, items: [] as [] },
      })),
    };
  }

  async getDispatchToday(companyId: string): Promise<DispatchToday> {
    const rows = await fleetRepository.findDispatchTodayRows(companyId);
    return buildDispatchTodayWithCredit(companyId, rows);
  }

  async getDispatchTower(companyId: string, query: unknown = {}): Promise<DispatchTower> {
    const filters = parseDispatchTowerFilters(query);
    const rows = await fleetRepository.findDispatchTodayRows(companyId);
    const today = await buildDispatchTodayWithCredit(companyId, rows);
    const loads = today.loads.filter((load) => matchesDispatchTowerFilters(load, filters));
    const relations = await fleetRepository.findDispatchTowerRelations(companyId, loads.map((load) => load.id));
    const props = new Map(rows.map((row) => [row.load_id, row.load_props]));
    return {
      generated_at: today.generated_at,
      summary: today.summary,
      loads: loads.map((load) => {
        const source = props.get(load.id) ?? {};
        return {
          ...load,
          location: towerLocation(source, relationForLoad(relations.telemetry, load.id)),
          exception: load.status === 'exception',
          detail: towerDetail(load, relations),
        };
      }),
    };
  }

  // ── Drivers ──────────────────────────────────────────────────────────────

  async getDrivers(companyId: string): Promise<Driver[]> {
    return fleetRepository.findDriversByCompany(companyId);
  }

  async getDriver(driverId: string, companyId: string): Promise<Driver> {
    const d = await fleetRepository.findDriverById(driverId, companyId);
    if (!d) throw new AppError(404, 'Driver not found');
    return d;
  }

  async getVehicle(vehicleId: string, companyId: string): Promise<Vehicle> {
    const v = await fleetRepository.findVehicleById(vehicleId, companyId);
    if (!v) throw new AppError(404, 'Vehicle not found');
    return v;
  }

  async createDriver(companyId: string, body: unknown): Promise<Driver> {
    const parsed = CreateDriverSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0].message);
    }
    return fleetRepository.createDriver(companyId, parsed.data);
  }

  async updateDriver(
    driverId: string,
    companyId: string,
    body: unknown,
  ): Promise<Driver> {
    const parsed = UpdateDriverSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0].message);
    }
    const driver = await fleetRepository.updateDriver(driverId, companyId, parsed.data);
    if (!driver) throw new AppError(404, 'Driver not found');
    return driver;
  }

  async deleteDriver(driverId: string, companyId: string): Promise<void> {
    await fleetRepository.deleteDriver(driverId, companyId);
  }

  // ── Vehicles ─────────────────────────────────────────────────────────────

  async getVehicles(companyId: string): Promise<Vehicle[]> {
    return fleetRepository.findVehiclesByCompany(companyId);
  }

  async createVehicle(companyId: string, body: unknown): Promise<Vehicle> {
    const parsed = CreateVehicleSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0].message);
    }
    return fleetRepository.createVehicle(companyId, parsed.data);
  }

  async updateVehicle(
    vehicleId: string,
    companyId: string,
    body: unknown,
  ): Promise<Vehicle> {
    const parsed = UpdateVehicleSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0].message);
    }
    const vehicle = await fleetRepository.updateVehicle(vehicleId, companyId, parsed.data);
    if (!vehicle) throw new AppError(404, 'Vehicle not found');
    return vehicle;
  }

  async deleteVehicle(vehicleId: string, companyId: string): Promise<void> {
    await fleetRepository.deleteVehicle(vehicleId, companyId);
  }
}

export const fleetService = new FleetService();

function numberValue(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function statusFor(props: Record<string, unknown>, hasActiveException: boolean): DispatchTodayStatus | null {
  const lifecycle = String(props.status ?? 'draft');
  if (lifecycle === 'delivered' || lifecycle === 'completed' || lifecycle === 'cancelled') return null;
  if (hasActiveException || props.exception_flag === true) return 'exception';
  if (lifecycle === 'assigned') return 'assigned';
  if (lifecycle === 'dispatched' || lifecycle === 'in_transit') return 'transit';
  return 'open';
}

/** Maps flexible collection props into the stable, read-only Today contract. */
export function buildDispatchToday(rows: DispatchTodayRow[]): DispatchToday {
  const loads = new Map<string, DispatchTodayLoad>();
  const summary: DispatchToday['summary'] = { open: 0, assigned: 0, transit: 0, exception: 0, total: 0 };

  for (const row of rows) {
    let load = loads.get(row.load_id);
    if (!load) {
      const status = statusFor(row.load_props, row.has_active_exception);
      if (!status) continue;
      load = {
        id: row.load_id,
        load_number: String(row.load_props.load_number ?? row.load_id),
        status,
        lifecycle_status: String(row.load_props.status ?? 'draft'),
        client: typeof row.load_props.client === 'string' ? row.load_props.client : null,
        driver: typeof row.load_props.driver === 'string' ? row.load_props.driver : null,
        vehicle_plate: typeof row.load_props.vehicle_plate === 'string' ? row.load_props.vehicle_plate : null,
        capacity: { weight_kg: 0, pallets: 0, volume_m3: 0 },
        credit: { blocked: false, reason: null },
        created_at: row.load_created_at,
      };
      loads.set(row.load_id, load);
      summary[status] += 1;
      summary.total += 1;
    }

    if (row.shipment_props) addShipmentCapacity(load.capacity, row.shipment_props);
  }

  return { summary, loads: [...loads.values()], generated_at: new Date().toISOString() };
}

const creditBlockReasons = new Set<DispatchTodayCreditBlockReason>([
  'credit_limit_exceeded',
  'credit_overdue',
  'credit_data_unavailable',
]);

/**
 * Reuses the assignment guard without changing its decision or persisting anything.
 * Only the guard's documented 403 credit results are safe to surface as queue state.
 */
export async function buildDispatchTodayWithCredit(companyId: string, rows: DispatchTodayRow[]): Promise<DispatchToday> {
  const today = buildDispatchToday(rows);
  const rowsByLoad = new Map<string, DispatchTodayRow[]>();
  for (const row of rows) {
    const grouped = rowsByLoad.get(row.load_id) ?? [];
    grouped.push(row);
    rowsByLoad.set(row.load_id, grouped);
  }

  for (const load of today.loads) {
    const loadRows = rowsByLoad.get(load.id) ?? [];
    const primary = loadRows[0];
    if (!primary) continue;
    const extraShipments = loadRows
      .filter((row) => row.shipment_props !== null)
      .map((row) => ({ props: row.shipment_props! } as CollectionRecordRow));
    try {
      await assertLoadCredit(companyId, primary.load_props, { requireClient: true, extraShipments });
    } catch (error: unknown) {
      if (error instanceof AppError
        && error.status === 403
        && typeof error.code === 'string'
        && creditBlockReasons.has(error.code as DispatchTodayCreditBlockReason)) {
        load.credit = { blocked: true, reason: error.code as DispatchTodayCreditBlockReason };
        continue;
      }
      throw error;
    }
  }

  return today;
}

function addShipmentCapacity(capacity: DispatchTodayCapacity, props: Record<string, unknown>): void {
  capacity.weight_kg += numberValue(props.weight ?? props.weight_kg);
  capacity.pallets += numberValue(props.pallets);
  capacity.volume_m3 = Math.round((capacity.volume_m3 + deriveVolumeM3(props)) * 10) / 10;
}

const DispatchTowerFiltersSchema = z.object({
  status: z.enum(['open', 'assigned', 'transit', 'exception']).optional(),
  credit_blocked: z.enum(['true', 'false']).optional(),
  exception: z.enum(['true', 'false']).optional(),
  assignment: z.enum(['assigned', 'unassigned']).optional(),
  search: z.string().trim().max(120).optional(),
}).strict();

function parseDispatchTowerFilters(query: unknown): DispatchTowerFilters {
  const parsed = DispatchTowerFiltersSchema.safeParse(query);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
  return {
    status: parsed.data.status,
    credit_blocked: parsed.data.credit_blocked === undefined ? undefined : parsed.data.credit_blocked === 'true',
    exception: parsed.data.exception === undefined ? undefined : parsed.data.exception === 'true',
    assignment: parsed.data.assignment,
    search: parsed.data.search || undefined,
  };
}

function matchesDispatchTowerFilters(load: DispatchTodayLoad, filters: DispatchTowerFilters): boolean {
  if (filters.status && load.status !== filters.status) return false;
  if (filters.credit_blocked !== undefined && load.credit.blocked !== filters.credit_blocked) return false;
  if (filters.exception !== undefined && (load.status === 'exception') !== filters.exception) return false;
  const assigned = Boolean(load.driver || load.vehicle_plate);
  if (filters.assignment && (filters.assignment === 'assigned') !== assigned) return false;
  if (filters.search) {
    const needle = filters.search.toLocaleLowerCase();
    const haystack = [load.load_number, load.client, load.vehicle_plate].filter(Boolean).join(' ').toLocaleLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function relationForLoad<T extends { load_id: string }>(rows: T[], loadId: string): T | undefined {
  return rows.find((row) => row.load_id === loadId);
}

function finiteCoordinate(value: unknown): number | null {
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate >= -180 && coordinate <= 180 ? coordinate : null;
}

function towerLocation(
  props: Record<string, unknown>,
  telemetry: DispatchTowerTelemetryRow | undefined,
): DispatchTower['loads'][number]['location'] {
  const lat = finiteCoordinate(telemetry?.lat ?? props.lat ?? props.latitude);
  const lng = finiteCoordinate(telemetry?.lng ?? props.lng ?? props.longitude);
  const observedAt = telemetry?.observed_at?.toISOString() ?? null;
  if (lat === null || lng === null || lat < -90 || lat > 90 || (lat === 0 && lng === 0)) {
    return { coordinates: null, freshness: 'unavailable', observed_at: observedAt };
  }
  if (telemetry?.observed_at && Date.now() - telemetry.observed_at.getTime() > 30 * 60 * 1000) {
    return { coordinates: { lat, lng }, freshness: 'stale', observed_at: observedAt };
  }
  return { coordinates: { lat, lng }, freshness: 'available', observed_at: observedAt };
}

function towerDetail(load: DispatchTodayLoad, relations: DispatchTowerRelations): DispatchTower['loads'][number]['detail'] {
  const stops = relations.stops
    .filter((row: DispatchTowerStopRow) => row.load_id === load.id)
    .map((row) => ({
      id: row.id,
      label: typeof row.props.label === 'string' ? row.props.label : typeof row.props.name === 'string' ? row.props.name : null,
      status: typeof row.props.status === 'string' ? row.props.status : null,
      sequence_index: Number.isFinite(Number(row.props.sequence_index)) ? Number(row.props.sequence_index) : null,
    }))
    .sort((left, right) => (left.sequence_index ?? Number.MAX_SAFE_INTEGER) - (right.sequence_index ?? Number.MAX_SAFE_INTEGER));
  const activities = relations.activities.filter((row: DispatchTowerActivityRow) => row.load_id === load.id);
  const exception = relationForLoad(relations.exceptions, load.id) as DispatchTowerExceptionRow | undefined;
  const ltlSuggestions = relations.ltl_suggestions
    .filter((row: DispatchTowerLtlSuggestionRow) => row.load_id === load.id)
    .map((row) => ({
      id: row.id, route_label: row.route_label, detour_km: Number(row.detour_km), detour_min: Number(row.detour_min),
      spare_after_kg: row.spare_after_kg === null ? null : Number(row.spare_after_kg),
      spare_after_pallets: row.spare_after_pallets === null ? null : Number(row.spare_after_pallets),
      spare_after_volume_m3: row.spare_after_volume_m3 === null ? null : Number(row.spare_after_volume_m3),
    }));
  return {
    stops,
    timeline: [
      { at: load.created_at.toISOString(), label: 'Load created' },
      ...activities.map((activity) => ({ at: activity.occurred_at.toISOString(), label: activity.verb })),
    ],
    exception: exception ? {
      id: exception.id, severity: exception.severity, title: exception.title,
      created_at: exception.created_at.toISOString(),
    } : null,
    ltl_suggestions: ltlSuggestions,
  };
}
