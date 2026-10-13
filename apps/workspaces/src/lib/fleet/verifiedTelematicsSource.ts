import type { TelematicsSnapshot } from '../api/fleet.api';
import type { Row, TelematicsDataMode, TelematicsSourceBlock } from '../miniProgram/blocks';

export type VerifiedTelematicsSourceResult =
  | { state: 'unsupported' | 'demo' | 'empty'; rows: Row[] }
  | { state: 'ready'; rows: Row[] };

export async function loadVerifiedTelematicsRows(
  dataMode: TelematicsDataMode,
  getSnapshot: () => Promise<TelematicsSnapshot>,
  options: Pick<TelematicsSourceBlock, 'vehicleFilter' | 'limit'>,
): Promise<VerifiedTelematicsSourceResult> {
  if (dataMode !== 'fleet_vitals_live') return { state: 'unsupported', rows: [] };

  const snapshot = await getSnapshot();
  if (snapshot.demo) return { state: 'demo', rows: [] };

  let rows: Row[] = snapshot.vehicles.map((vehicle) => ({
    vehicle_id: vehicle.id,
    plate: vehicle.plate,
    driver_name: vehicle.driver_name,
    speed_kmh: vehicle.speed_kmh,
    fuel_pct: vehicle.fuel_pct,
    rpm: vehicle.rpm,
    is_idling: vehicle.is_idling,
    idle_duration_min: vehicle.idle_duration_min,
    odometer_km: vehicle.odometer_km,
    tachograph_mode: vehicle.tachograph_mode || 'available',
  }));

  if (options.vehicleFilter?.trim()) {
    const query = options.vehicleFilter.trim().toLowerCase();
    rows = rows.filter((row) => String(row.plate || '').toLowerCase().includes(query));
  }

  if (options.limit > 0) rows = rows.slice(0, options.limit);
  return rows.length > 0 ? { state: 'ready', rows } : { state: 'empty', rows: [] };
}

export function applyVerifiedTelematicsRows(
  result: VerifiedTelematicsSourceResult,
  setInput: (rows: Row[]) => void,
  clearInput: () => void,
): void {
  if (result.state === 'ready') setInput(result.rows);
  else clearInput();
}
