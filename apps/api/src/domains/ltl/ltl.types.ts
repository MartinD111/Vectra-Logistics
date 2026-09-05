export interface EnginePoint {
  lat: number;
  lng: number;
}

export interface EngineRoute {
  id: string;
  label: string;
  origin: EnginePoint;
  destination: EnginePoint;
  spare_kg: number;
  spare_pallets: number;
  spare_volume_m3: number;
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
