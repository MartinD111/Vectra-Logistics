export interface Driver {
  id: string;
  company_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  license_number: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
}

export interface Vehicle {
  id: string;
  company_id: string;
  license_plate: string;
  vehicle_type: string;
  max_weight_kg: number;
  max_volume_m3: number;
  max_pallets: number;
  created_at: Date;
  updated_at: Date;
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
  inputs: { active_dtcs: Array<{ code: string; severity: FleetDtcSeverity }>; service_state: FleetServiceState | null };
}

export interface FleetOverviewVehicle extends Vehicle {
  assignment: { state: 'unassigned'; driver_id: null; reason: string };
  telemetry: FleetOverviewEvidence & { fuel_pct: number | null; odometer_km: number | null };
  diagnostics: FleetOverviewEvidence & { active_dtcs: Array<{ code: string; severity: FleetDtcSeverity }> };
  maintenance: FleetOverviewEvidence & { state: FleetServiceState | null };
  health: FleetOverviewHealth;
}

export interface FleetOverviewDriver extends Driver {
  compliance: FleetOverviewEvidence & { value: null };
  safety: FleetOverviewEvidence & { score: null };
  warnings: FleetOverviewEvidence & { count: null; items: [] };
}

export interface FleetOverview {
  generated_at: string;
  summary: { vehicles: number; drivers: number; operational_vehicles: number; attention_vehicles: number };
  vehicles: FleetOverviewVehicle[];
  drivers: FleetOverviewDriver[];
}

/** Raw database projection deliberately preserves nullable / untrusted evidence. */
export interface FleetOverviewVehicleRow extends Vehicle {
  telemetry_timestamp: Date | null;
  telemetry_provenance: string | null;
  telemetry_fuel_pct: number | null;
  telemetry_odometer_km: number | null;
  telemetry_dtc_codes: unknown | null;
  maintenance_status: string | null;
  maintenance_target_odometer_km: number | null;
}

export type DispatchTodayStatus = 'open' | 'assigned' | 'transit' | 'exception';

export interface DispatchTodayCapacity {
  weight_kg: number;
  pallets: number;
  volume_m3: number;
}

/** Read-only projection of the existing assignment credit policy for Today. */
export type DispatchTodayCreditBlockReason =
  | 'credit_limit_exceeded'
  | 'credit_overdue'
  | 'credit_data_unavailable';

export interface DispatchTodayCredit {
  blocked: boolean;
  reason: DispatchTodayCreditBlockReason | null;
}

export interface DispatchTodayLoad {
  id: string;
  load_number: string;
  status: DispatchTodayStatus;
  lifecycle_status: string;
  client: string | null;
  driver: string | null;
  vehicle_plate: string | null;
  capacity: DispatchTodayCapacity;
  credit: DispatchTodayCredit;
  created_at: Date;
}

export interface DispatchToday {
  summary: Record<DispatchTodayStatus, number> & { total: number };
  loads: DispatchTodayLoad[];
  generated_at: string;
}

export interface DispatchTodayRow {
  load_id: string;
  load_props: Record<string, unknown>;
  load_created_at: Date;
  has_active_exception: boolean;
  shipment_props: Record<string, unknown> | null;
}

export interface DispatchTowerFilters {
  status?: DispatchTodayStatus;
  credit_blocked?: boolean;
  exception?: boolean;
  assignment?: 'assigned' | 'unassigned';
  search?: string;
}

export interface DispatchTowerCoordinates { lat: number; lng: number; }
/** Missing coordinates are null; Tower must never invent a map point. */
export interface DispatchTowerLocation {
  coordinates: DispatchTowerCoordinates | null;
  freshness: 'available' | 'stale' | 'unavailable';
  observed_at: string | null;
}
export interface DispatchTowerStop { id: string; label: string | null; status: string | null; sequence_index: number | null; }
export interface DispatchTowerTimelineEntry { at: string; label: string; }
export interface DispatchTowerExceptionSummary { id: string; severity: string; title: string; created_at: string; }
export interface DispatchTowerLtlSuggestion {
  id: string; route_label: string; detour_km: number; detour_min: number;
  spare_after_kg: number | null; spare_after_pallets: number | null; spare_after_volume_m3: number | null;
}
export interface DispatchTowerDetail {
  stops: DispatchTowerStop[];
  timeline: DispatchTowerTimelineEntry[];
  exception: DispatchTowerExceptionSummary | null;
  ltl_suggestions: DispatchTowerLtlSuggestion[];
}
export interface DispatchTowerLoad extends DispatchTodayLoad {
  location: DispatchTowerLocation;
  exception: boolean;
  detail: DispatchTowerDetail;
}
export interface DispatchTower { summary: DispatchToday['summary']; loads: DispatchTowerLoad[]; generated_at: string; }

export interface DispatchTowerStopRow { load_id: string; id: string; props: Record<string, unknown>; }
export interface DispatchTowerActivityRow { load_id: string; occurred_at: Date; verb: string; }
export interface DispatchTowerExceptionRow { load_id: string; id: string; severity: string; title: string; created_at: Date; }
export interface DispatchTowerTelemetryRow { load_id: string; lat: number | null; lng: number | null; observed_at: Date | null; }
export interface DispatchTowerLtlSuggestionRow {
  load_id: string; id: string; route_label: string; detour_km: number; detour_min: number;
  spare_after_kg: number | null; spare_after_pallets: number | null; spare_after_volume_m3: number | null;
}
export interface DispatchTowerRelations {
  stops: DispatchTowerStopRow[];
  activities: DispatchTowerActivityRow[];
  exceptions: DispatchTowerExceptionRow[];
  telemetry: DispatchTowerTelemetryRow[];
  ltl_suggestions: DispatchTowerLtlSuggestionRow[];
}
