import { apiFetch } from './client';

export interface LtlSuggestion {
  id: string;
  company_id: string;
  partial_load_id: string;
  route_id: string;
  route_label: string;
  partial_label: string;
  detour_km: number;
  detour_min: number;
  added_revenue_eur: number;
  margin_eur: number;
  score: number;
  status: 'suggested' | 'accepted' | 'dismissed';
  created_at: string;
  pickup_stop_idx?: number | null;
  dropoff_stop_idx?: number | null;
  detour_cost_eur?: number | null;
  detour_pct?: number | null;
  spare_after_kg?: number | null;
  spare_after_pallets?: number | null;
  spare_after_volume_m3?: number | null;
  shipment_id?: string | null;
  load_id?: string | null;
}

export interface PartialLoad {
  id: string;
  company_id: string;
  label: string;
  origin: string;
  destination: string;
  weight_kg: number;
  offered_rate_eur: number;
  status: string;
  created_at: string;
  origin_lat?: number;
  origin_lng?: number;
  dest_lat?: number;
  dest_lng?: number;
}

export interface LtlBundleStop {
  stop_type: 'pickup' | 'delivery' | 'relay';
  location_name: string;
  address?: string;
  lat: number;
  lng: number;
  weight?: number;
  pallets?: number;
  volume_m3?: number;
  shipment_id?: string;
  is_detour?: boolean;
}

export interface LtlBundleMetrics {
  total_revenue: number;
  operating_cost: number;
  margin_eur: number;
  total_distance: number;
  detour_pct: number;
}

export interface LtlBundle {
  bundle_id: string;
  shipment_ids: string[];
  stops: LtlBundleStop[];
  legs?: Array<{
    spare_weight_kg: number;
    spare_pallets: number;
    spare_volume_m3: number;
    distance_km: number;
  }>;
  metrics: LtlBundleMetrics;
}

export interface RoutePreviewData {
  id: string;
  label: string;
  opportunityType: 'suggestion' | 'bundle';
  detour_km: number;
  detour_min: number;
  margin_eur: number;
  baseStops?: Array<{ lat: number; lng: number }>;
  proposedStops: Array<{
    lat: number;
    lng: number;
    stop_type: 'pickup' | 'delivery' | 'relay';
    location_name: string;
    sequence_index: number;
    is_detour?: boolean;
  }>;
}

export function calculateCapacityPercent(used: number, max: number): number {
  if (!max || max <= 0 || !used || used <= 0) return 0;
  return Math.round(((used / max) * 100) * 100) / 100;
}

export function getCapacityColor(percent: number): { text: string; bg: string } {
  if (percent < 70) {
    return { text: 'text-emerald-500', bg: 'bg-emerald-500' };
  }
  if (percent <= 90) {
    return { text: 'text-amber-500', bg: 'bg-amber-500' };
  }
  return { text: 'text-rose-500', bg: 'bg-rose-500' };
}

export function buildPreviewRouteFromBundle(bundle: LtlBundle): RoutePreviewData {
  const proposedStops = (bundle.stops || []).map((s, idx) => ({
    lat: Number(s.lat) || 0,
    lng: Number(s.lng) || 0,
    stop_type: s.stop_type,
    location_name: s.location_name || `Stop ${idx + 1}`,
    sequence_index: idx + 1,
    is_detour: s.is_detour !== undefined ? s.is_detour : (idx > 0 && idx < (bundle.stops.length - 1)),
  }));

  return {
    id: `bundle-${bundle.bundle_id}`,
    label: `Bundle ${bundle.bundle_id.slice(0, 8)} (${bundle.shipment_ids?.length || 0} shipments)`,
    opportunityType: 'bundle',
    detour_km: bundle.metrics?.total_distance || 0,
    detour_min: Math.round((bundle.metrics?.total_distance || 0) * 0.8),
    margin_eur: bundle.metrics?.margin_eur || 0,
    proposedStops,
  };
}

export function buildPreviewRouteFromSuggestion(
  suggestion: LtlSuggestion,
  baseStops: Array<{
    lat: number;
    lng: number;
    location_name?: string;
    stop_type?: 'pickup' | 'delivery' | 'relay';
  }> = [],
  partial?: PartialLoad | null
): RoutePreviewData {
  const pPickupLat = Number(partial?.origin_lat) || 45.772;
  const pPickupLng = Number(partial?.origin_lng) || 14.214;
  const pDropLat = Number(partial?.dest_lat) || 47.856;
  const pDropLng = Number(partial?.dest_lng) || 12.128;

  const detourPickup = {
    lat: pPickupLat,
    lng: pPickupLng,
    stop_type: 'pickup' as const,
    location_name: partial?.origin || `${suggestion.partial_label} (Pickup)`,
    sequence_index: 0,
    is_detour: true,
  };

  const detourDropoff = {
    lat: pDropLat,
    lng: pDropLng,
    stop_type: 'delivery' as const,
    location_name: partial?.destination || `${suggestion.partial_label} (Delivery)`,
    sequence_index: 0,
    is_detour: true,
  };

  const stopsList: Array<{
    lat: number;
    lng: number;
    stop_type: 'pickup' | 'delivery' | 'relay';
    location_name: string;
    sequence_index: number;
    is_detour?: boolean;
  }> = [];

  if (baseStops.length >= 2) {
    const pIdx = suggestion.pickup_stop_idx ?? 1;
    const dIdx = suggestion.dropoff_stop_idx ?? Math.min(pIdx + 1, baseStops.length);

    const baseMapped = baseStops.map((bs, i) => ({
      lat: bs.lat,
      lng: bs.lng,
      stop_type: bs.stop_type || (i === 0 ? 'pickup' as const : 'delivery' as const),
      location_name: bs.location_name || `Base Stop ${i + 1}`,
      sequence_index: i + 1,
      is_detour: false,
    }));

    // Insert detour stops
    const combined = [...baseMapped];
    combined.splice(pIdx, 0, detourPickup);
    combined.splice(dIdx + 1, 0, detourDropoff);

    combined.forEach((s, idx) => {
      s.sequence_index = idx + 1;
      stopsList.push(s);
    });
  } else {
    // Default synthetic route if baseStops not provided
    const defaultOrigin = {
      lat: 45.548,
      lng: 13.73,
      stop_type: 'pickup' as const,
      location_name: suggestion.route_label.split('->')[0]?.trim() || 'Origin Hub',
      sequence_index: 1,
      is_detour: false,
    };
    const defaultDest = {
      lat: 48.135,
      lng: 11.582,
      stop_type: 'delivery' as const,
      location_name: suggestion.route_label.split('->')[1]?.trim() || 'Destination Hub',
      sequence_index: 4,
      is_detour: false,
    };

    detourPickup.sequence_index = 2;
    detourDropoff.sequence_index = 3;
    stopsList.push(defaultOrigin, detourPickup, detourDropoff, defaultDest);
  }

  return {
    id: `suggestion-${suggestion.id}`,
    label: `${suggestion.route_label} + ${suggestion.partial_label}`,
    opportunityType: 'suggestion',
    detour_km: suggestion.detour_km,
    detour_min: suggestion.detour_min,
    margin_eur: suggestion.margin_eur,
    baseStops: baseStops.length >= 2 ? baseStops.map((b) => ({ lat: b.lat, lng: b.lng })) : undefined,
    proposedStops: stopsList,
  };
}

const BASE = '/api/v1/ltl';

export const ltlApi = {
  listSuggestions: () => apiFetch<{ suggestions: LtlSuggestion[] }>(`${BASE}/suggestions`).then((r) => r.suggestions),
  listPartials: () => apiFetch<{ partials: PartialLoad[] }>(`${BASE}/partials`).then((r) => r.partials),
  scan: () => apiFetch<{ suggestions: LtlSuggestion[] }>(`${BASE}/scan`, 'POST').then((r) => r.suggestions),
  accept: (id: string) => apiFetch<{ suggestion: LtlSuggestion }>(`${BASE}/suggestions/${id}/accept`, 'POST').then((r) => r.suggestion),
  dismiss: (id: string) => apiFetch<{ suggestion: LtlSuggestion }>(`${BASE}/suggestions/${id}/dismiss`, 'POST').then((r) => r.suggestion),
  bundle: (options?: { max_detour_pct?: number; max_shipments_per_bundle?: number }) =>
    apiFetch<{ bundles: LtlBundle[] }>(`${BASE}/bundle`, 'POST', options).then((r) => r.bundles),
  applyBundle: (payload: { shipment_ids: string[]; stops?: any[]; metrics?: any; vehicle_id?: string; driver_id?: string }) =>
    apiFetch<{ load: any; stop_ids: string[]; shipment_ids: string[] }>(`${BASE}/bundle/apply`, 'POST', payload),
  applySuggestion: (id: string) =>
    apiFetch<{ suggestion: LtlSuggestion; load_id: string; stop_ids: string[] }>(`${BASE}/suggestions/${id}/apply`, 'POST'),
};
