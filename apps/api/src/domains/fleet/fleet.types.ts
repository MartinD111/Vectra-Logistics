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

export interface DispatchTowerLocation { lat: number; lng: number; freshness: 'available' | 'unavailable'; }
export interface DispatchTowerLoad extends DispatchTodayLoad {
  location: DispatchTowerLocation | null;
  exception: boolean;
  timeline: Array<{ at: string; label: string }>;
}
export interface DispatchTower { loads: DispatchTowerLoad[]; generated_at: string; }
