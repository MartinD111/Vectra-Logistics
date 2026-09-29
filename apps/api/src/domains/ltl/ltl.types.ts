export type TemperatureRegime = 'ambient' | 'refrigerated' | 'frozen';

export type AdrClass =
  | 'none'
  | 'class_1'
  | 'class_2'
  | 'class_3'
  | 'class_4'
  | 'class_5'
  | 'class_6'
  | 'class_7'
  | 'class_8'
  | 'class_9';

export type EquipmentType =
  | 'ambient_curtainsider'
  | 'reefer_single'
  | 'reefer_multi'
  | 'dry_van';

export interface EnginePoint {
  lat: number;
  lng: number;
}

export interface EngineRouteStop {
  id?: string;
  sequence_index: number;
  stop_type: 'pickup' | 'delivery' | 'relay';
  lat: number;
  lng: number;
  location_name?: string;
  geofence_radius_m?: number;
}

export interface EngineRouteLeg {
  from_stop_idx: number;
  to_stop_idx: number;
  spare_weight_kg: number;
  spare_pallets: number;
  spare_volume_m3: number;
}

export interface EngineRoute {
  id: string;
  label: string;
  origin: EnginePoint;
  destination: EnginePoint;
  spare_kg: number;
  spare_pallets: number;
  spare_volume_m3: number;
  stops?: EngineRouteStop[];
  legs?: EngineRouteLeg[];
  equipment_type?: EquipmentType;
  adr_certified?: boolean;
  current_temp_regime?: TemperatureRegime;
  adr_classes?: AdrClass[];
  is_food_grade?: boolean;
}

export interface EnginePartial {
  id: string;
  label: string;
  weight_kg: number;
  pallets: number;
  volume_m3: number;
  rate_eur: number;
  pickup: EnginePoint;
  dropoff: EnginePoint;
  temp_regime?: TemperatureRegime;
  temp_min_c?: number;
  temp_max_c?: number;
  adr_class?: AdrClass;
  is_food_grade?: boolean;
}

export interface EngineSuggestion {
  route_id: string;
  route_label: string;
  partial_id: string;
  partial_label: string;
  detour_km: number;
  detour_pct: number;
  detour_min: number;
  detour_cost_eur: number;
  added_revenue_eur: number;
  margin_eur: number;
  score: number;
  pickup_stop_idx?: number;
  dropoff_stop_idx?: number;
  spare_after_kg?: number;
  spare_after_pallets?: number;
  spare_after_volume_m3?: number;
}

export interface CandidatePoolCacheEntry {
  routes: EngineRoute[];
  partials: EnginePartial[];
  timestamp: number;
  dirty: boolean;
}
