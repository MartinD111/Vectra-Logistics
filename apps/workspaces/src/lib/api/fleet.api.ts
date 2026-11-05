import { apiFetch } from './client';

// ── Telematics ──────────────────────────────────────────────────────────────

export type AetrStatus = 'ok' | 'warning' | 'violation';

export interface TelematicsVehicle {
  id: string;
  plate: string;
  driver_name: string;
  provider: string;
  trip_status: 'dispatched' | 'arrived' | 'loaded' | 'in_transit' | 'delivered' | 'stopped' | 'idle' | 'suggested_arrival' | 'suggested_departure';
  position: { lat: number; lng: number };
  speed_kmh: number;
  fuel_pct?: number | null;
  fuel_rate_lh?: number | null;
  rpm?: number | null;
  coolant_temp_c?: number | null;
  is_idling?: boolean;
  idle_duration_min?: number;
  odometer_km?: number | null;
  driver_card_present?: boolean | null;
  driver_card_id?: string | null;
  tachograph_mode?: 'rest' | 'work' | 'drive' | 'available' | null;
  route: {
    origin: string;
    destination: string;
    eta: string;
    progress_pct: number;
    aetr_delay_min?: number;
    rest_explanation?: string;
  } | null;
  safetyScore?: number | null;
  safety_score?: number | null;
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

export interface DriverCompliance {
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

export interface TelematicsSnapshot {
  demo: boolean;
  provider: string | null;
  vehicles: TelematicsVehicle[];
}

export interface FuelAndIdleStat {
  vehicle_id: string;
  plate: string;
  driver_name: string;
  total_distance_km: number;
  fuel_consumed_liters: number;
  idle_duration_min: number;
  avg_consumption_l_100km: number;
}

export interface DriverSafetyScorecard {
  driverId: string;
  driver_id?: string;
  driverName?: string;
  driver_name?: string;
  score: number;
  safety_score?: number;
  tier?: 'excellent' | 'good' | 'fair' | 'high_risk' | 'emerald' | 'blue' | 'amber' | 'red';
  eventsCount?: {
    harshBraking: number;
    rapidAcceleration: number;
    speeding: number;
    idleProlonged: number;
  };
  harsh_braking_count?: number;
  rapid_accel_count?: number;
  speeding_duration_min?: number;
  kmDriven?: number;
  km_driven?: number;
}

export interface DtcFaultRecord {
  id: string;
  vehicle_id: string;
  plate: string;
  spn: number;
  fmi: number;
  code: string;
  description: string;
  severity: 'critical' | 'warning' | 'info';
  occurred_at: string;
}

// ── Spot quote ──────────────────────────────────────────────────────────────

export type SpotQuoteEquipment = 'tautliner' | 'mega' | 'reefer' | 'container';

export interface SpotQuoteCosts {
  fuel_price_eur_l?: number;
  consumption_l_100km?: number;
  toll_rate_eur_km?: number;
  driver_cost_eur_day?: number;
  overhead_eur_km?: number;
}

export interface SpotQuoteInput {
  origin: string;
  destination: string;
  equipment: SpotQuoteEquipment;
  /** Existing API name; percentage markup on cost. */
  margin_pct?: number;
  distance_km?: number;
  driver_days?: number;
  costs?: SpotQuoteCosts;
}

export interface SpotQuote {
  origin: string;
  destination: string;
  equipment: string;
  distance_km: number;
  drive_time_h: number;
  days: number;
  breakdown: {
    fuel_eur: number;
    tolls_eur: number;
    driver_eur: number;
    overhead_eur: number;
    fuel_price_eur_l: number;
    consumption_l_100km: number;
    toll_rate_eur_km: number;
    driver_cost_eur_day: number;
    overhead_eur_km: number;
  };
  break_even_eur: number;
  break_even_eur_per_km: number;
  margin_pct: number;
  suggested_rate_eur: number;
  profit_eur: number;
  effective_margin_pct: number;
  assumptions: {
    model_version: 'spot-cost-v1';
    generated_at: string;
    reference_rates_verified_at: null;
    distance_source: 'user' | 'model';
    driver_days_source: 'user' | 'model';
    cost_sources: Record<keyof SpotQuoteCosts, 'user' | 'illustrative-default'>;
    average_speed_kmh: number;
    planning_drive_hours_per_day: number;
  };
  note: string;
}

// ── Exceptions ──────────────────────────────────────────────────────────────

export interface FleetException {
  id: string;
  company_id: string;
  kind: string;     // border_delay | port_congestion | wagon_damage | engine_fault
  severity: string; // info | warning | critical
  title: string;
  detail: Record<string, unknown>;
  status: string;
  created_at: string;
  resolved_at: string | null;
}

export interface FleetDriver {
  id: string;
  company_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  license_number: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface CreateFleetDriverInput {
  first_name: string;
  last_name: string;
  phone?: string;
  email?: string;
  license_number?: string;
}

export interface FleetVehicle {
  id: string;
  company_id: string;
  license_plate: string;
  vehicle_type: string;
  max_weight_kg: number;
  max_volume_m3: number;
  max_pallets: number;
  created_at: string;
  updated_at: string;
}

export type FleetEvidenceProvenance = 'live' | 'demo' | 'empty' | 'stale' | 'unavailable';
export type FleetAvailability = 'available' | 'unavailable';
export type FleetDtcSeverity = 'critical' | 'warning' | 'info';
export type FleetServiceState = 'upcoming' | 'due' | 'overdue';

export interface FleetOverviewEvidence {
  provenance: FleetEvidenceProvenance;
  observed_at: string | null;
  reason: string | null;
}

export interface FleetOverviewHealth {
  state: FleetAvailability;
  percent: number | null;
  reason: string;
  inputs: {
    active_dtcs: Array<{ code: string; severity: FleetDtcSeverity }>;
    service_state: FleetServiceState | null;
  };
}

export interface FleetOverviewVehicle extends FleetVehicle {
  assignment: { state: 'unassigned'; driver_id: null; reason: string };
  telemetry: FleetOverviewEvidence & { fuel_pct: number | null; odometer_km: number | null };
  diagnostics: FleetOverviewEvidence & { active_dtcs: Array<{ code: string; severity: FleetDtcSeverity }> };
  maintenance: FleetOverviewEvidence & { state: FleetServiceState | null };
  health: FleetOverviewHealth;
}

export interface FleetOverviewDriver extends FleetDriver {
  compliance: FleetOverviewEvidence & { value: null };
  safety: FleetOverviewEvidence & { score: null };
  warnings: FleetOverviewEvidence & { count: null; items: [] };
}

export interface FleetOverview {
  generated_at: string;
  summary: {
    vehicles: number;
    drivers: number;
    operational_vehicles: number;
    attention_vehicles: number;
  };
  vehicles: FleetOverviewVehicle[];
  drivers: FleetOverviewDriver[];
}

export interface CreateFleetVehicleInput {
  license_plate: string;
  vehicle_type: string;
  max_weight_kg: number;
  max_volume_m3: number;
  max_pallets: number;
}

const BASE = '/api/v1/fleet';

export const fleetApi = {
  getOverview: () => apiFetch<FleetOverview>(`${BASE}/overview`),
  listDrivers: () => apiFetch<FleetDriver[]>(`${BASE}/drivers`),
  createDriver: (data: CreateFleetDriverInput) => apiFetch<FleetDriver>(`${BASE}/drivers`, 'POST', data),
  deleteDriver: (id: string) => apiFetch<void>(`${BASE}/drivers/${id}`, 'DELETE'),
  listVehicles: () => apiFetch<FleetVehicle[]>(`${BASE}/vehicles`),
  createVehicle: (data: CreateFleetVehicleInput) => apiFetch<FleetVehicle>(`${BASE}/vehicles`, 'POST', data),
  deleteVehicle: (id: string) => apiFetch<void>(`${BASE}/vehicles/${id}`, 'DELETE'),

  telematics: () => apiFetch<TelematicsSnapshot>(`${BASE}/telematics`),
  getDriversCompliance: () => apiFetch<DriverCompliance[]>(`${BASE}/telematics/compliance`),
  getDriverCompliance: (driverId: string) => apiFetch<DriverCompliance>(`${BASE}/telematics/compliance/${driverId}`),
  getFuelAndIdleStats: (range?: string) =>
    apiFetch<FuelAndIdleStat[]>(`${BASE}/telematics/fuel-idle${range ? `?range=${range}` : ''}`),
  getSafetyLeaderboard: (range?: string) =>
    apiFetch<DriverSafetyScorecard[]>(`${BASE}/telematics/safety-leaderboard${range ? `?range=${range}` : ''}`),
  getDtcFaultLog: (range?: string) =>
    apiFetch<DtcFaultRecord[]>(`${BASE}/telematics/dtc-faults${range ? `?range=${range}` : ''}`),

  spotQuote: (data: SpotQuoteInput) =>
    apiFetch<{ quote: SpotQuote }>(`${BASE}/spot-quote`, 'POST', data).then((r) => r.quote),
  quoteCities: () =>
    apiFetch<{ cities: { name: string; country: string }[] }>(`${BASE}/spot-quote/cities`).then((r) => r.cities),

  listExceptions: () =>
    apiFetch<{ exceptions: FleetException[] }>(`${BASE}/exceptions`).then((r) => r.exceptions),
  simulateException: () =>
    apiFetch<{ exception: FleetException }>(`${BASE}/exceptions/simulate`, 'POST').then((r) => r.exception),
  resolveException: (id: string) =>
    apiFetch<{ exception: FleetException }>(`${BASE}/exceptions/${id}/resolve`, 'PATCH').then((r) => r.exception),
};
