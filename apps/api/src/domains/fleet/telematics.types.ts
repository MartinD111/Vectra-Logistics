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
  dtc_codes: string[] | Record<string, unknown> | null;
  raw_payload?: string | null;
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
