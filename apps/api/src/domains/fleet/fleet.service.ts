import { AppError } from '../../core/errors/AppError';
import { fleetRepository } from './fleet.repository';
import {
  DispatchToday,
  DispatchTower,
  DispatchTodayCapacity,
  DispatchTodayCreditBlockReason,
  DispatchTodayLoad,
  DispatchTodayRow,
  DispatchTodayStatus,
  Driver,
  Vehicle,
} from './fleet.types';
import { deriveVolumeM3 } from '../ltl/capacity';
import { assertLoadCredit } from './dispatch-credit.service';
import type { CollectionRecordRow } from '../records/records.types';
import { CreateDriverSchema, CreateDriverDto } from './dto/create-driver.dto';
import { UpdateDriverSchema, UpdateDriverDto } from './dto/update-driver.dto';
import { CreateVehicleSchema, CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleSchema, UpdateVehicleDto } from './dto/update-vehicle.dto';

class FleetService {
  async getDispatchToday(companyId: string): Promise<DispatchToday> {
    const rows = await fleetRepository.findDispatchTodayRows(companyId);
    return buildDispatchTodayWithCredit(companyId, rows);
  }

  async getDispatchTower(companyId: string): Promise<DispatchTower> {
    const rows = await fleetRepository.findDispatchTodayRows(companyId);
    const today = await buildDispatchTodayWithCredit(companyId, rows);
    const props = new Map(rows.map((row) => [row.load_id, row.load_props]));
    return {
      generated_at: today.generated_at,
      loads: today.loads.map((load) => {
        const source = props.get(load.id) ?? {};
        const lat = Number(source.lat ?? source.latitude);
        const lng = Number(source.lng ?? source.longitude);
        const location = Number.isFinite(lat) && Number.isFinite(lng)
          ? { lat, lng, freshness: 'available' as const }
          : null;
        return { ...load, location, exception: load.status === 'exception', timeline: [
          { at: load.created_at.toISOString(), label: 'Load created' },
          { at: today.generated_at, label: load.lifecycle_status },
        ] };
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
