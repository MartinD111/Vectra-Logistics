export interface TelemetryRecord {
  id?: number;
  company_id?: string;
  vehicle_id?: string | null;
  device_imei: string;
  timestamp: string | Date;
  lat: number | null;
  lng: number | null;
  speed_kmh: number | null;
  rpm: number | null;
  fuel_pct: number | null;
  fuel_rate_lh: number | null;
  odometer_km: number | null;
  engine_hours: number | null;
  coolant_temp_c: number | null;
  is_idling: boolean | null;
  idle_duration_min?: number | null;
  dtc_codes: string[] | Record<string, unknown> | null;
  driver_card_present?: boolean | null;
  driver_card_id?: string | null;
  tachograph_mode?: 'rest' | 'work' | 'drive' | 'available' | null;
  raw_payload?: string | null;
  trip_status?: string | null;
  /** Only authenticated provider ingress may set verified_live. */
  source_provenance?: 'verified_live' | 'demo' | 'unverified';
  created_at?: string | Date;
}

export interface UnmappedDevice {
  id?: number;
  company_id: string;
  device_imei: string;
  last_seen_at: string | Date;
  last_payload: string | null;
  created_at?: string | Date;
}

export interface IngressHealthDiagnostics {
  throughput: {
    last_1h_pings: number;
    last_24h_pings: number;
    pings_per_minute: number;
  };
  packet_integrity: {
    crc_failures: number;
    sequence_gaps: number;
    valid_packets: number;
    health_ratio: number;
  };
  device_roster: {
    active: number;
    delayed: number;
    offline: number;
    total: number;
  };
  devices: Array<{
    device_imei: string;
    vehicle_id: string | null;
    license_plate: string | null;
    status: 'active' | 'delayed' | 'offline';
    last_seen_at: string | null;
  }>;
}

export interface ParsedCodecResult {
  device_imei?: string;
  records: TelemetryRecord[];
  crc_valid: boolean;
}

export interface DtcCode {
  code: string;
  description: string;
  severity: 'critical' | 'warning' | 'info';
  subsystem?: string;
  recommendedAction?: string;
}

export interface DriverSafetyEventRow {
  id: string;
  company_id: string;
  driver_id: string | null;
  vehicle_id: string;
  event_type: 'harsh_braking' | 'rapid_acceleration' | 'speeding' | 'idle_prolonged' | string;
  severity_value: number | null;
  occurred_at: string | Date;
  created_at: string | Date;
}

export interface VehicleMaintenanceRow {
  id: string;
  company_id: string;
  vehicle_id: string;
  service_type: 'A-Service' | 'B-Service' | 'C-Service' | string;
  target_odometer_km: number;
  status: 'upcoming' | 'due' | 'overdue' | 'completed' | string;
  updated_at: string | Date;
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
  activeDtc?: DtcCode[];
  safetyScore?: number;
  nextServiceDueKm?: number;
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


