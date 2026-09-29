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
  fuel_pct: number | null;
  fuel_rate_lh: number | null;
  rpm: number | null;
  coolant_temp_c: number | null;
  is_idling: boolean;
  idle_duration_min: number;
  odometer_km: number | null;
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

// ── Spot quote ──────────────────────────────────────────────────────────────

export type SpotQuoteEquipment = 'tautliner' | 'mega' | 'reefer' | 'container';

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
  };
  break_even_eur: number;
  break_even_eur_per_km: number;
  margin_pct: number;
  suggested_rate_eur: number;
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

const BASE = '/api/v1/fleet';

export const fleetApi = {
  telematics: () => apiFetch<TelematicsSnapshot>(`${BASE}/telematics`),
  getDriversCompliance: () => apiFetch<DriverCompliance[]>(`${BASE}/telematics/compliance`),
  getDriverCompliance: (driverId: string) => apiFetch<DriverCompliance>(`${BASE}/telematics/compliance/${driverId}`),

  spotQuote: (data: { origin: string; destination: string; equipment: SpotQuoteEquipment; margin_pct?: number }) =>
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
