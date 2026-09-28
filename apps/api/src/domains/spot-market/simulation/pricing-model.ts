/**
 * European Algorithmic Corridor Pricing & Simulation Engine (D-02, D-13, D-15)
 *
 * Implements:
 * 1. Haversine great-circle calculation scaled by 1.28x European highway winding multiplier.
 * 2. European freight centroid dictionary for major regions/capitals.
 * 3. Deterministic route-hash variance (stable benchmarks per lane, no random jitter).
 * 4. European distance tariff curve bands (short, medium, long-haul).
 * 5. Compounding equipment multipliers (curtainsider, box, mega, reefer, ADR).
 */

export interface GeoCoordinate {
  lat: number;
  lon: number;
}

export const COUNTRY_CENTROIDS: Record<string, GeoCoordinate> = {
  DE: { lat: 51.1657, lon: 10.4515 }, // Germany (Bad Hersfeld area)
  FR: { lat: 46.2276, lon: 2.2137 },  // France (Bourges area)
  PL: { lat: 51.9194, lon: 19.1451 }, // Poland (Lodz area)
  NL: { lat: 52.1326, lon: 5.2913 },  // Netherlands (Utrecht area)
  BE: { lat: 50.5039, lon: 4.4699 },  // Belgium (Namur/Brussels area)
  IT: { lat: 41.8719, lon: 12.5674 }, // Italy (Rome/Bologna hub)
  ES: { lat: 40.4637, lon: -3.7492 }, // Spain (Madrid area)
  AT: { lat: 47.5162, lon: 14.5501 }, // Austria (Leoben/Vienna area)
  CZ: { lat: 49.8175, lon: 15.4730 }, // Czechia (Prague area)
  HU: { lat: 47.1625, lon: 19.5033 }, // Hungary (Budapest area)
  SI: { lat: 46.1512, lon: 14.9955 }, // Slovenia (Ljubljana area)
  HR: { lat: 45.1000, lon: 15.2000 }, // Croatia (Zagreb area)
  RO: { lat: 45.9432, lon: 24.9668 }, // Romania (Brasov area)
  BG: { lat: 42.7339, lon: 25.4858 }, // Bulgaria (Sofia area)
};

export const EUROPEAN_WINDING_FACTOR = 1.28;

/**
 * Calculates great-circle Haversine distance in kilometers.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's mean radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const lat1Rad = (lat1 * Math.PI) / 180;
  const lat2Rad = (lat2 * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1Rad) * Math.cos(lat2Rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c * 100) / 100;
}

/**
 * Calculates estimated road distance applying the European highway winding multiplier (1.28x).
 * Munich (48.137, 11.576) to Paris (48.868, 2.342) yields ~876 km (±15 km).
 */
export function calculateRoadDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const greatCircle = haversineDistanceKm(lat1, lon1, lat2, lon2);
  return Math.round(greatCircle * EUROPEAN_WINDING_FACTOR * 100) / 100;
}

/**
 * Deterministic corridor hash variance (D-13).
 * Returns a stable variance in range [-volatilityPct, +volatilityPct] based on corridor string.
 */
export function deterministicVariance(corridorKey: string, volatilityPct = 0.05): number {
  let hash = 0;
  for (let i = 0; i < corridorKey.length; i++) {
    hash = (hash << 5) - hash + corridorKey.charCodeAt(i);
    hash |= 0;
  }
  const normalized = ((Math.abs(hash) % 1000) / 1000) * 2 - 1; // [-1.0, +1.0]
  return Math.round(normalized * volatilityPct * 10000) / 10000;
}

/**
 * European Tariff Curve Bands (D-13):
 * - Short-haul (< 250 km): baseline €1.85 / km
 * - Medium-haul (250 – 750 km): baseline €1.60 / km
 * - Long-haul (> 750 km): baseline €1.42 / km
 */
export function getTariffBaseRate(distanceKm: number, baseRateOverride?: number): number {
  if (baseRateOverride !== undefined && baseRateOverride !== null && baseRateOverride > 0) {
    return baseRateOverride;
  }
  if (distanceKm < 250) {
    return 1.85;
  }
  if (distanceKm <= 750) {
    return 1.60;
  }
  return 1.42;
}

/**
 * Equipment Multipliers (D-02):
 * - Curtainsider / Tautliner / Standard: 1.00
 * - Box: 1.05
 * - Mega: 1.08
 * - ADR: 1.15
 * - Reefer / Frigo: 1.25
 * - Compounding: Reefer + ADR = 1.25 * 1.15 = 1.4375
 */
export function getEquipmentMultiplier(
  equipmentType: string = 'curtainsider',
  adrRequired = false
): number {
  const norm = (equipmentType || '').toLowerCase().trim();
  let baseMult = 1.0;

  if (norm.includes('reefer') || norm.includes('frigo') || norm.includes('temp') || norm.includes('cold')) {
    baseMult = 1.25;
  } else if (norm.includes('mega')) {
    baseMult = 1.08;
  } else if (norm.includes('box')) {
    baseMult = 1.05;
  } else if (norm.includes('adr')) {
    baseMult = 1.15;
  } else {
    baseMult = 1.00;
  }

  // Compound ADR requirement if not already included in base
  if (adrRequired && !norm.includes('adr')) {
    baseMult = Math.round(baseMult * 1.15 * 10000) / 10000;
  }

  return baseMult;
}

export interface SimulationOptions {
  distanceKm?: number;
  origin?: {
    country: string;
    postalCode?: string;
    city?: string;
    lat?: number;
    lon?: number;
  };
  destination?: {
    country: string;
    postalCode?: string;
    city?: string;
    lat?: number;
    lon?: number;
  };
  corridorKey?: string;
  equipmentType?: string;
  adrRequired?: boolean;
  baseRateOverride?: number;
  volatilityOverride?: number;
}

export interface SimulationResult {
  minEur: number;
  avgEur: number;
  maxEur: number;
  ratePerKmEur: number;
  distanceKm: number;
  baseRatePerKm: number;
  equipmentMultiplier: number;
  variancePct: number;
  isSimulated: true;
}

/**
 * Resolves distance between origin and destination using provided coordinates,
 * country centroids, or sensible European corridor defaults.
 */
export function resolveDistanceKm(options: SimulationOptions): number {
  if (options.distanceKm && options.distanceKm > 0) {
    return Math.round(options.distanceKm * 100) / 100;
  }

  const origLat = options.origin?.lat;
  const origLon = options.origin?.lon;
  const destLat = options.destination?.lat;
  const destLon = options.destination?.lon;

  if (
    origLat !== undefined &&
    origLon !== undefined &&
    destLat !== undefined &&
    destLon !== undefined
  ) {
    return calculateRoadDistanceKm(origLat, origLon, destLat, destLon);
  }

  // Centroid fallback
  const oCountry = (options.origin?.country || 'DE').toUpperCase().trim();
  const dCountry = (options.destination?.country || 'FR').toUpperCase().trim();

  const oCentroid = COUNTRY_CENTROIDS[oCountry];
  const dCentroid = COUNTRY_CENTROIDS[dCountry];

  if (oCentroid && dCentroid) {
    if (oCountry === dCountry) {
      return 220; // Default intra-country average
    }
    return calculateRoadDistanceKm(oCentroid.lat, oCentroid.lon, dCentroid.lat, dCentroid.lon);
  }

  return 550; // Generic EU regional fallback
}

/**
 * Simulates European corridor pricing deterministically.
 */
export function simulatePricing(options: SimulationOptions): SimulationResult {
  const distanceKm = resolveDistanceKm(options);
  const baseRatePerKm = getTariffBaseRate(distanceKm, options.baseRateOverride);
  const equipmentMultiplier = getEquipmentMultiplier(options.equipmentType, options.adrRequired);

  const corridorKey =
    options.corridorKey ||
    `${options.origin?.country || 'DE'}:${options.destination?.country || 'FR'}`;

  const variancePct = deterministicVariance(corridorKey, options.volatilityOverride ?? 0.05);

  const avgEur = Math.round(distanceKm * baseRatePerKm * equipmentMultiplier * (1 + variancePct) * 100) / 100;
  const minEur = Math.round(avgEur * 0.93 * 100) / 100;
  const maxEur = Math.round(avgEur * 1.08 * 100) / 100;
  const ratePerKmEur = distanceKm > 0 ? Math.round((avgEur / distanceKm) * 10000) / 10000 : 0;

  return {
    minEur,
    avgEur,
    maxEur,
    ratePerKmEur,
    distanceKm,
    baseRatePerKm,
    equipmentMultiplier,
    variancePct,
    isSimulated: true,
  };
}
