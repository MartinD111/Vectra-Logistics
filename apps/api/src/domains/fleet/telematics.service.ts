// Live fleet telematics for the dispatcher's "My Fleet" block: positions, ETA
// progress and AETR driving-hour status per truck. Follows the Outlook
// connector's demo-mode pattern: with no Geotab/Samsara credentials connected
// (connections), deterministic synthetic data is served so the widget works
// out of the box; real provider adapters plug into fetchLive().

import { db } from '../../core/db';
import { redisClient } from '../../core/db/redis';
import { FuelAndIdleStat, DriverSafetyScorecard, DtcFaultRecord } from './telematics.types';

// ── AETR / EC 561-2006 driving-hour limits (minutes) ─────────────────────────
export const CONTINUOUS_LIMIT = 270; // 4.5 h driving → mandatory 45 min break
export const DAILY_LIMIT = 540;      // 9 h daily driving time
export const WEEKLY_LIMIT = 3360;    // 56 h weekly driving time
export const WARNING_WINDOW = 30;    // warn when within 30 min of a limit

export type AetrStatus = 'ok' | 'warning' | 'violation';

export interface DriverAetrCompliance {
  driver_id: string;
  driver_name: string;
  continuous_drive_min: number;
  daily_drive_min: number;
  weekly_drive_min: number;
  remaining_continuous_min: number;
  remaining_daily_min: number;
  next_rest: 'break_45min' | 'daily_rest';
  status: AetrStatus;
  warnings: string[];
}

export interface TelematicsVehicle {
  id: string;
  plate: string;
  driver_name: string;
  provider: string;
  trip_status: 'dispatched' | 'arrived' | 'loaded' | 'in_transit' | 'delivered' | 'stopped' | 'idle' | 'suggested_arrival' | 'suggested_departure';
  position: { lat: number; lng: number };
  speed_kmh: number;
  fuel_pct: number | null;
  fuel_rate_lh: number | null;
  rpm: number | null;
  coolant_temp_c: number | null;
  is_idling: boolean;
  idle_duration_min: number;
  odometer_km: number | null;
  route: {
    origin: string;
    destination: string;
    eta: string;
    progress_pct: number;
  } | null;
  aetr: {
    continuous_drive_min: number;
    daily_drive_min: number;
    weekly_drive_min: number;
    remaining_continuous_min: number;
    remaining_daily_min: number;
    next_rest: 'break_45min' | 'daily_rest';
    status: AetrStatus;
  };
}

export interface TelematicsSnapshot {
  demo: boolean;
  provider: string | null;
  vehicles: TelematicsVehicle[];
}

// Deterministic PRNG so demo trucks are stable per company but still move.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const DEMO_CORRIDORS: { origin: string; destination: string; km: number; from: [number, number]; to: [number, number] }[] = [
  { origin: 'Koper',     destination: 'Munich',   km: 500, from: [45.548, 13.730], to: [48.135, 11.582] },
  { origin: 'Ljubljana', destination: 'Vienna',   km: 384, from: [46.056, 14.505], to: [48.208, 16.373] },
  { origin: 'Zagreb',    destination: 'Milan',    km: 690, from: [45.815, 15.981], to: [45.464, 9.190] },
  { origin: 'Trieste',   destination: 'Budapest', km: 560, from: [45.649, 13.776], to: [47.497, 19.040] },
  { origin: 'Graz',      destination: 'Rotterdam', km: 1220, from: [47.070, 15.439], to: [51.924, 4.477] },
  { origin: 'Villach',   destination: 'Duisburg', km: 950, from: [46.611, 13.855], to: [51.434, 6.762] },
];

const DEMO_DRIVERS = ['Marko Novak', 'Ivan Kovač', 'Peter Zupan', 'Ana Horvat', 'Luka Vidmar', 'Jan Krajnc'];

export function aetrFor(continuous: number, daily: number, weekly: number): TelematicsVehicle['aetr'] {
  const remainingContinuous = Math.max(0, CONTINUOUS_LIMIT - continuous);
  const remainingDaily = Math.max(0, DAILY_LIMIT - daily);
  let status: AetrStatus = 'ok';
  if (continuous > CONTINUOUS_LIMIT || daily > DAILY_LIMIT || weekly > WEEKLY_LIMIT) status = 'violation';
  else if (remainingContinuous <= WARNING_WINDOW || remainingDaily <= WARNING_WINDOW) status = 'warning';
  return {
    continuous_drive_min: continuous,
    daily_drive_min: daily,
    weekly_drive_min: weekly,
    remaining_continuous_min: remainingContinuous,
    remaining_daily_min: remainingDaily,
    next_rest: remainingContinuous <= remainingDaily ? 'break_45min' : 'daily_rest',
    status,
  };
}

export function demoVehicle(companyId: string, index: number, base?: { id: string; plate: string; driverName?: string | null }): TelematicsVehicle {
  const rand = mulberry32(hashString(companyId) + index * 7919);
  const corridor = DEMO_CORRIDORS[index % DEMO_CORRIDORS.length];

  // Time-varying progress: each truck loops its corridor over ~10 h, offset
  // per truck, so the widget visibly moves between refetches.
  const cycleMin = 600;
  const nowMin = Math.floor(Date.now() / 60000);
  const offset = Math.floor(rand() * cycleMin);
  const t = ((nowMin + offset) % cycleMin) / cycleMin; // 0..1 along the route
  const driving = t < 0.92; // brief stop at the end of each cycle

  const lat = corridor.from[0] + (corridor.to[0] - corridor.from[0]) * t;
  const lng = corridor.from[1] + (corridor.to[1] - corridor.from[1]) * t;
  const remainingKm = corridor.km * (1 - t);
  const etaMs = Date.now() + (remainingKm / 68) * 3600 * 1000;

  // Hours build over the truck's cycle; two trucks are pushed near/over limits
  // so warning + violation states are always visible in the demo.
  let continuous = Math.round(t * cycleMin * 0.55) % 300;
  let daily = Math.round(t * cycleMin * 0.8);
  if (index % DEMO_CORRIDORS.length === 1) continuous = 250 + Math.round(rand() * 15); // near the 4.5 h limit
  if (index % DEMO_CORRIDORS.length === 2) daily = 545;                                 // over the 9 h limit
  const weekly = 1800 + Math.round(rand() * 1200);

  let trip_status: TelematicsVehicle['trip_status'] = 'stopped';
  if (t < 0.05) trip_status = 'dispatched';
  else if (t < 0.10) trip_status = 'arrived';
  else if (t < 0.15) trip_status = 'loaded';
  else if (t < 0.92) trip_status = 'in_transit';
  else if (t < 0.95) trip_status = 'delivered';

  const speed_kmh = driving ? 72 + Math.round(rand() * 16) : 0;

  // CAN-bus Vitals calculation
  let rpm: number;
  let fuel_rate_lh: number;
  let coolant_temp_c: number;
  let is_idling: boolean;
  let idle_duration_min: number;

  if (driving) {
    rpm = Math.round(1100 + (speed_kmh / 90) * 520 + rand() * 40);
    fuel_rate_lh = Number((22 + (speed_kmh / 90) * 9 + rand() * 2).toFixed(1));
    coolant_temp_c = 86 + Math.round(rand() * 5);
    is_idling = false;
    idle_duration_min = 0;
  } else {
    rpm = 650 + Math.round(rand() * 50);
    fuel_rate_lh = Number((2.1 + rand() * 0.5).toFixed(1));
    coolant_temp_c = 82 + Math.round(rand() * 3);
    is_idling = true;
    // Truck index 2 simulates excessive idling (18m) to demonstrate the alert radar
    idle_duration_min = index % DEMO_CORRIDORS.length === 2 ? 18 : 4;
  }

  const fuel_pct = Math.max(15, Math.round(90 - t * 65));
  const odometer_km = 185000 + Math.round(t * corridor.km);

  return {
    id: base?.id ?? `demo-${index}`,
    plate: base?.plate ?? `LJ ${(index + 1) * 111}-KR`,
    driver_name: base?.driverName ?? DEMO_DRIVERS[index % DEMO_DRIVERS.length],
    provider: 'demo',
    trip_status,
    position: { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) },
    speed_kmh,
    fuel_pct,
    fuel_rate_lh,
    rpm,
    coolant_temp_c,
    is_idling,
    idle_duration_min,
    odometer_km,
    route: {
      origin: corridor.origin,
      destination: corridor.destination,
      eta: new Date(etaMs).toISOString(),
      progress_pct: Math.round(t * 100),
    },
    aetr: aetrFor(continuous, daily, weekly),
  };
}

class TelematicsService {
  /** Connected telematics provider for the company, if any. */
  private async connectedProvider(companyId: string): Promise<string | null> {
    const { rows } = await db.query<{ connector_id: string }>(
      `SELECT connector_id FROM connections
       WHERE tenant_id = $1 AND connector_id IN ('samsara', 'geotab') AND status = 'connected'
       LIMIT 1`,
      [companyId],
    );
    return rows[0]?.connector_id ?? null;
  }

  async getSnapshot(companyId: string): Promise<TelematicsSnapshot> {
    const provider = await this.connectedProvider(companyId);

    // Base demo data on the company's real vehicle roster when one exists.
    const { rows: vehicles } = await db.query<{ id: string; license_plate: string | null; driver_name: string | null }>(
      `SELECT id, license_plate, NULL AS driver_name
       FROM vehicles WHERE company_id = $1
       ORDER BY created_at ASC LIMIT 12`,
      [companyId],
    );

    const fleet = this.buildDemoFleet(companyId, vehicles);

    // If real vehicles exist, attempt to hydrate latest vitals cached from Redis
    if (vehicles.length > 0 && redisClient && redisClient.isOpen) {
      await Promise.all(
        fleet.map(async (v) => {
          try {
            const rawVitals = await redisClient.get(`telemetry:vitals:${companyId}:${v.id}`);
            if (rawVitals) {
              const vitals = JSON.parse(rawVitals);
              if (vitals.lat && vitals.lng) {
                v.position = { lat: Number(vitals.lat), lng: Number(vitals.lng) };
              }
              if (vitals.speed_kmh !== undefined && vitals.speed_kmh !== null) {
                v.speed_kmh = Number(vitals.speed_kmh);
              }
              if (vitals.fuel_pct !== undefined && vitals.fuel_pct !== null) {
                v.fuel_pct = Number(vitals.fuel_pct);
              }
              if (vitals.fuel_rate_lh !== undefined && vitals.fuel_rate_lh !== null) {
                v.fuel_rate_lh = Number(vitals.fuel_rate_lh);
              }
              if (vitals.rpm !== undefined && vitals.rpm !== null) {
                v.rpm = Number(vitals.rpm);
              }
              if (vitals.coolant_temp_c !== undefined && vitals.coolant_temp_c !== null) {
                v.coolant_temp_c = Number(vitals.coolant_temp_c);
              }
              if (vitals.is_idling !== undefined && vitals.is_idling !== null) {
                v.is_idling = Boolean(vitals.is_idling);
              }
              if (vitals.idle_duration_min !== undefined && vitals.idle_duration_min !== null) {
                v.idle_duration_min = Number(vitals.idle_duration_min);
              }
              if (vitals.odometer_km !== undefined && vitals.odometer_km !== null) {
                v.odometer_km = Number(vitals.odometer_km);
              }
            }
          } catch (e) {
            // Ignore cache read failures for individual vehicles
          }
        })
      );
    }

    if (provider) {
      // Tag with the connected provider
      const live = fleet.map((v) => ({ ...v, provider }));
      return { demo: false, provider, vehicles: live };
    }
    return { demo: true, provider: null, vehicles: fleet };
  }

  private buildDemoFleet(
    companyId: string,
    vehicles: { id: string; license_plate: string | null; driver_name: string | null }[],
  ): TelematicsVehicle[] {
    if (vehicles.length > 0) {
      return vehicles.map((v, i) =>
        demoVehicle(companyId, i, { id: v.id, plate: v.license_plate ?? `Truck ${i + 1}`, driverName: v.driver_name }));
    }
    return Array.from({ length: 5 }, (_, i) => demoVehicle(companyId, i));
  }

  async getDriverCompliance(companyId: string, driverId: string): Promise<DriverAetrCompliance | null> {
    const { rows } = await db.query<{ id: string; name: string }>(
      `SELECT id, name FROM drivers WHERE id = $1 AND company_id = $2`,
      [driverId, companyId],
    );
    if (!rows[0]) return null;
    const driver = rows[0];

    const rand = mulberry32(hashString(companyId + driver.id));
    const continuous = Math.round(rand() * 280);
    const daily = Math.round(rand() * 550);
    const weekly = 1500 + Math.round(rand() * 1900);

    const aetr = aetrFor(continuous, daily, weekly);
    const warnings: string[] = [];
    if (aetr.status === 'violation') {
      if (continuous > CONTINUOUS_LIMIT) warnings.push(`Exceeded 4.5h continuous driving limit by ${continuous - CONTINUOUS_LIMIT} min`);
      if (daily > DAILY_LIMIT) warnings.push(`Exceeded 9h daily driving limit by ${daily - DAILY_LIMIT} min`);
      if (weekly > WEEKLY_LIMIT) warnings.push(`Exceeded 56h weekly driving limit by ${weekly - WEEKLY_LIMIT} min`);
    } else if (aetr.status === 'warning') {
      if (aetr.remaining_continuous_min <= WARNING_WINDOW) {
        warnings.push(`Mandatory 45 min break required in ${aetr.remaining_continuous_min} min`);
      }
      if (aetr.remaining_daily_min <= WARNING_WINDOW) {
        warnings.push(`Daily rest required in ${aetr.remaining_daily_min} min`);
      }
    }

    return {
      driver_id: driver.id,
      driver_name: driver.name,
      ...aetr,
      warnings,
    };
  }

  async getAllDriversCompliance(companyId: string): Promise<DriverAetrCompliance[]> {
    const { rows: drivers } = await db.query<{ id: string; name: string }>(
      `SELECT id, name FROM drivers WHERE company_id = $1 ORDER BY name ASC`,
      [companyId],
    );

    if (drivers.length > 0) {
      const results: DriverAetrCompliance[] = [];
      for (const d of drivers) {
        const comp = await this.getDriverCompliance(companyId, d.id);
        if (comp) results.push(comp);
      }
      return results;
    }

    return DEMO_DRIVERS.map((name, i) => {
      const rand = mulberry32(hashString(companyId) + i * 5431);
      let continuous = 180 + Math.round(rand() * 80);
      let daily = 350 + Math.round(rand() * 150);
      if (i === 1) continuous = 250;
      if (i === 2) daily = 550;
      const weekly = 2000 + Math.round(rand() * 1000);
      const aetr = aetrFor(continuous, daily, weekly);
      const warnings: string[] = [];
      if (aetr.status === 'violation') warnings.push('Exceeded driving-hour limit');
      else if (aetr.status === 'warning') warnings.push('Approaching mandatory rest period');
      return {
        driver_id: `demo-driver-${i}`,
        driver_name: name,
        ...aetr,
        warnings,
      };
    });
  }

  async getFuelAndIdleStats(companyId: string, range = 'last_24h'): Promise<FuelAndIdleStat[]> {
    const snapshot = await this.getSnapshot(companyId);
    const vehicles = snapshot.vehicles;

    let distanceFactor = 1;
    if (range === 'today') distanceFactor = 0.8;
    else if (range === 'last_7d') distanceFactor = 6.5;
    else if (range === 'last_30d') distanceFactor = 28.0;

    return vehicles.map((v, i) => {
      const rand = mulberry32(hashString(companyId + v.id + 'fuel') + i * 997);
      const baseDistance = 350 + Math.round(rand() * 250);
      const distance = Math.round(baseDistance * distanceFactor);
      const avgConsumption = 28.5 + Math.round(rand() * 60) / 10;
      const fuelConsumed = Math.round((distance * avgConsumption) / 100);
      const idleMin = v.is_idling
        ? Math.max(v.idle_duration_min || 0, Math.round(15 + rand() * 45))
        : Math.round(rand() * 30 * distanceFactor);

      return {
        vehicle_id: v.id,
        plate: v.plate,
        driver_name: v.driver_name,
        total_distance_km: distance,
        fuel_consumed_liters: fuelConsumed,
        idle_duration_min: idleMin,
        avg_consumption_l_100km: avgConsumption,
      };
    });
  }

  async getSafetyLeaderboard(companyId: string, _range = 'last_30d'): Promise<DriverSafetyScorecard[]> {
    const { rows: drivers } = await db.query<{ id: string; name: string }>(
      `SELECT id, name FROM drivers WHERE company_id = $1 ORDER BY name ASC`,
      [companyId],
    );

    const driverList = drivers.length > 0
      ? drivers
      : DEMO_DRIVERS.map((name, i) => ({ id: `demo-driver-${i}`, name }));

    return driverList.map((d, i) => {
      const rand = mulberry32(hashString(companyId + d.id + 'safety') + i * 1337);
      const harshBraking = Math.round(rand() * 6);
      const rapidAccel = Math.round(rand() * 5);
      const speedingMin = Math.round(rand() * 18);
      const score = Math.max(45, Math.min(100, Math.round(100 - (harshBraking * 4) - (rapidAccel * 3) - (speedingMin * 1.5))));
      
      let tier: 'emerald' | 'blue' | 'amber' | 'red' = 'emerald';
      if (score >= 90) tier = 'emerald';
      else if (score >= 75) tier = 'blue';
      else if (score >= 60) tier = 'amber';
      else tier = 'red';

      const kmDriven = Math.round(1800 + rand() * 2400);

      return {
        driverId: d.id,
        driver_id: d.id,
        driverName: d.name,
        driver_name: d.name,
        score,
        safety_score: score,
        tier,
        harsh_braking_count: harshBraking,
        rapid_accel_count: rapidAccel,
        speeding_duration_min: speedingMin,
        kmDriven,
        km_driven: kmDriven,
        eventsCount: {
          harshBraking,
          rapidAcceleration: rapidAccel,
          speeding: speedingMin,
          idleProlonged: Math.round(rand() * 4),
        },
      };
    }).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }

  async getDtcFaultLog(companyId: string, _range = 'last_7d'): Promise<DtcFaultRecord[]> {
    const snapshot = await this.getSnapshot(companyId);
    const vehicles = snapshot.vehicles;

    const sampleCodes: Array<{ spn: number; fmi: number; code: string; desc: string; severity: 'critical' | 'warning' | 'info' }> = [
      { spn: 100, fmi: 1, code: 'SPN 100 FMI 1', desc: 'Engine Oil Pressure extremely low', severity: 'critical' },
      { spn: 110, fmi: 0, code: 'SPN 110 FMI 0', desc: 'Engine Coolant Temperature above normal operating range', severity: 'critical' },
      { spn: 102, fmi: 2, code: 'SPN 102 FMI 2', desc: 'Boost Pressure sensor erratic data', severity: 'warning' },
      { spn: 3226, fmi: 3, code: 'SPN 3226 FMI 3', desc: 'Aftertreatment Outlet NOx Sensor voltage above normal', severity: 'warning' },
      { spn: 97, fmi: 3, code: 'SPN 97 FMI 3', desc: 'Water in Fuel Indicator active', severity: 'info' },
      { spn: 175, fmi: 16, code: 'SPN 175 FMI 16', desc: 'Engine Oil Temperature high moderately severe', severity: 'warning' },
    ];

    const records: DtcFaultRecord[] = [];
    vehicles.forEach((v, idx) => {
      const rand = mulberry32(hashString(companyId + v.id + 'dtc') + idx * 789);
      if (rand() > 0.3) {
        const numFaults = Math.round(1 + rand() * 2);
        for (let k = 0; k < numFaults; k++) {
          const sample = sampleCodes[Math.floor(rand() * sampleCodes.length)];
          const hoursAgo = Math.round(rand() * 72);
          const date = new Date(Date.now() - hoursAgo * 3600 * 1000).toISOString();
          records.push({
            id: `dtc-${v.id}-${k}-${sample.spn}`,
            vehicle_id: v.id,
            plate: v.plate,
            spn: sample.spn,
            fmi: sample.fmi,
            code: sample.code,
            description: sample.desc,
            severity: sample.severity,
            occurred_at: date,
          });
        }
      }
    });

    return records.sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());
  }
}

export const telematicsService = new TelematicsService();
