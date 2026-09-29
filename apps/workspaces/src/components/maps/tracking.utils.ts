/**
 * Pure tracking & corridor utilities for fleet telematics and interactive dispatch map.
 */

/**
 * Escapes unsafe characters in text to prevent DOM/XSS injection when interpolating
 * into Leaflet HTML DivIcons or popups.
 */
export function escapeHtml(text: string): string {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates coordinates are numbers, not NaN, and within standard geographic bounds.
 */
export function filterValidLoads<T extends { coordinates?: { lat?: number; lng?: number } | null }>(loads: T[]): T[] {
  if (!Array.isArray(loads)) return [];
  return loads.filter(
    (item) =>
      item &&
      item.coordinates &&
      typeof item.coordinates.lat === 'number' &&
      typeof item.coordinates.lng === 'number' &&
      !isNaN(item.coordinates.lat) &&
      !isNaN(item.coordinates.lng) &&
      item.coordinates.lat >= -90 &&
      item.coordinates.lat <= 90 &&
      item.coordinates.lng >= -180 &&
      item.coordinates.lng <= 180
  );
}

/**
 * Map of standard European logistics hub centroids for geocoding fallback.
 */
export const EUROPEAN_LOGISTICS_HUBS: Record<string, { lat: number; lng: number }> = {
  koper: { lat: 45.548, lng: 13.730 },
  munich: { lat: 48.135, lng: 11.582 },
  munchen: { lat: 48.135, lng: 11.582 },
  münchen: { lat: 48.135, lng: 11.582 },
  ljubljana: { lat: 46.056, lng: 14.505 },
  vienna: { lat: 48.208, lng: 16.373 },
  wien: { lat: 48.208, lng: 16.373 },
  zagreb: { lat: 45.815, lng: 15.981 },
  milan: { lat: 45.464, lng: 9.190 },
  milano: { lat: 45.464, lng: 9.190 },
  trieste: { lat: 45.649, lng: 13.776 },
  budapest: { lat: 47.497, lng: 19.040 },
  graz: { lat: 47.070, lng: 15.439 },
  rotterdam: { lat: 51.924, lng: 4.477 },
  villach: { lat: 46.611, lng: 13.855 },
  duisburg: { lat: 51.434, lng: 6.762 },
};

/**
 * Resolves coordinates for a stop: returns provided coordinates if valid,
 * otherwise matches address or location_name against European logistics hubs.
 */
export function resolveStopCoordinates(stop: {
  address?: string;
  location_name?: string;
  coordinates?: { lat: number; lng: number } | null;
}): { lat: number; lng: number } | null {
  if (
    stop.coordinates &&
    typeof stop.coordinates.lat === 'number' &&
    typeof stop.coordinates.lng === 'number' &&
    !isNaN(stop.coordinates.lat) &&
    !isNaN(stop.coordinates.lng) &&
    stop.coordinates.lat >= -90 &&
    stop.coordinates.lat <= 90 &&
    stop.coordinates.lng >= -180 &&
    stop.coordinates.lng <= 180
  ) {
    return { lat: stop.coordinates.lat, lng: stop.coordinates.lng };
  }

  const query = `${stop.location_name || ''} ${stop.address || ''}`.toLowerCase();
  for (const [hubName, coords] of Object.entries(EUROPEAN_LOGISTICS_HUBS)) {
    if (query.includes(hubName)) {
      return { ...coords };
    }
  }

  return null;
}

export interface SequencedStop {
  id: string;
  sequence_index: number;
  stop_type: 'pickup' | 'delivery';
  status: string;
  location_name: string;
  address: string;
  coordinates: { lat: number; lng: number } | null;
}

export interface CorridorLeg {
  from: [number, number];
  to: [number, number];
  status: 'completed' | 'active' | 'upcoming';
  color: string;
  dashArray?: string;
  weight: number;
  opacity: number;
}

const LEG_STYLES = {
  completed: {
    color: '#94a3b8',
    weight: 3,
    opacity: 0.6,
  },
  active: {
    color: '#3b82f6',
    weight: 4,
    opacity: 0.9,
    dashArray: '8, 8',
  },
  upcoming: {
    color: '#cbd5e1',
    weight: 2,
    opacity: 0.5,
    dashArray: '4, 6',
  },
} as const;

/**
 * Builds and classifies corridor legs between consecutive stops and live vehicle position.
 */
export function classifyCorridorLegs(
  stops: SequencedStop[],
  vehiclePos?: { lat: number; lng: number } | null
): CorridorLeg[] {
  if (!stops || stops.length === 0) return [];

  // Filter stops that have valid coordinates and sort by sequence_index
  const validStops = stops
    .filter((s) => s.coordinates && typeof s.coordinates.lat === 'number' && typeof s.coordinates.lng === 'number')
    .sort((a, b) => (a.sequence_index ?? 0) - (b.sequence_index ?? 0));

  if (validStops.length === 0) return [];

  const hasVehicle =
    vehiclePos &&
    typeof vehiclePos.lat === 'number' &&
    typeof vehiclePos.lng === 'number' &&
    !isNaN(vehiclePos.lat) &&
    !isNaN(vehiclePos.lng);

  const legs: CorridorLeg[] = [];

  if (validStops.length === 1 && hasVehicle) {
    legs.push({
      from: [validStops[0].coordinates!.lat, validStops[0].coordinates!.lng],
      to: [vehiclePos!.lat, vehiclePos!.lng],
      status: 'active',
      ...LEG_STYLES.active,
    });
    return legs;
  }

  if (hasVehicle) {
    let lastPassedIdx = -1;
    for (let i = 0; i < validStops.length; i++) {
      const st = validStops[i].status?.toLowerCase();
      if (st === 'departed' || st === 'delivered' || st === 'completed') {
        lastPassedIdx = i;
      }
    }

    if (lastPassedIdx === -1) {
      legs.push({
        from: [vehiclePos!.lat, vehiclePos!.lng],
        to: [validStops[0].coordinates!.lat, validStops[0].coordinates!.lng],
        status: 'active',
        ...LEG_STYLES.active,
      });

      for (let i = 0; i < validStops.length - 1; i++) {
        legs.push({
          from: [validStops[i].coordinates!.lat, validStops[i].coordinates!.lng],
          to: [validStops[i + 1].coordinates!.lat, validStops[i + 1].coordinates!.lng],
          status: 'upcoming',
          ...LEG_STYLES.upcoming,
        });
      }
    } else if (lastPassedIdx >= validStops.length - 1) {
      for (let i = 0; i < validStops.length - 1; i++) {
        legs.push({
          from: [validStops[i].coordinates!.lat, validStops[i].coordinates!.lng],
          to: [validStops[i + 1].coordinates!.lat, validStops[i + 1].coordinates!.lng],
          status: 'completed',
          ...LEG_STYLES.completed,
        });
      }
    } else {
      for (let i = 0; i < lastPassedIdx; i++) {
        legs.push({
          from: [validStops[i].coordinates!.lat, validStops[i].coordinates!.lng],
          to: [validStops[i + 1].coordinates!.lat, validStops[i + 1].coordinates!.lng],
          status: 'completed',
          ...LEG_STYLES.completed,
        });
      }

      legs.push({
        from: [validStops[lastPassedIdx].coordinates!.lat, validStops[lastPassedIdx].coordinates!.lng],
        to: [vehiclePos!.lat, vehiclePos!.lng],
        status: 'active',
        ...LEG_STYLES.active,
      });

      legs.push({
        from: [vehiclePos!.lat, vehiclePos!.lng],
        to: [validStops[lastPassedIdx + 1].coordinates!.lat, validStops[lastPassedIdx + 1].coordinates!.lng],
        status: 'active',
        ...LEG_STYLES.active,
      });

      for (let i = lastPassedIdx + 1; i < validStops.length - 1; i++) {
        legs.push({
          from: [validStops[i].coordinates!.lat, validStops[i].coordinates!.lng],
          to: [validStops[i + 1].coordinates!.lat, validStops[i + 1].coordinates!.lng],
          status: 'upcoming',
          ...LEG_STYLES.upcoming,
        });
      }
    }
  } else {
    for (let i = 0; i < validStops.length - 1; i++) {
      const fromStop = validStops[i];
      const toStop = validStops[i + 1];

      const toStatus = toStop.status?.toLowerCase();
      const fromStatus = fromStop.status?.toLowerCase();

      let status: 'completed' | 'active' | 'upcoming';
      if (toStatus === 'departed' || toStatus === 'delivered' || toStatus === 'completed') {
        status = 'completed';
      } else if (
        fromStatus === 'departed' ||
        fromStatus === 'arrived' ||
        fromStatus === 'in_transit' ||
        toStatus === 'arrived'
      ) {
        status = 'active';
      } else {
        status = 'upcoming';
      }

      legs.push({
        from: [fromStop.coordinates!.lat, fromStop.coordinates!.lng],
        to: [toStop.coordinates!.lat, toStop.coordinates!.lng],
        status,
        ...LEG_STYLES[status],
      });
    }
  }

  return legs;
}

/**
 * Filters loads that are active or dispatched but lack GPS coordinates on vehicle or stops.
 */
export function filterUnlocatedLoads(loads: any[], stops: any[]): any[] {
  if (!Array.isArray(loads)) return [];
  const stopsList = Array.isArray(stops) ? stops : [];

  return loads.filter((load) => {
    const p = load.props || load;
    const status = (p.status || '').toLowerCase();
    if (!['assigned', 'dispatched', 'in_transit'].includes(status)) {
      return false;
    }

    const loadCoords =
      p.coordinates ||
      (typeof p.lat === 'number' && typeof p.lng === 'number' ? { lat: p.lat, lng: p.lng } : null);

    if (
      loadCoords &&
      typeof loadCoords.lat === 'number' &&
      typeof loadCoords.lng === 'number' &&
      !isNaN(loadCoords.lat) &&
      !isNaN(loadCoords.lng) &&
      loadCoords.lat >= -90 &&
      loadCoords.lat <= 90 &&
      loadCoords.lng >= -180 &&
      loadCoords.lng <= 180
    ) {
      return false;
    }

    const loadStops = stopsList.filter((st) => {
      const sp = st.props || st;
      return sp.load === load.id || (Array.isArray(p.stops) && p.stops.includes(st.id));
    });

    const hasValidStopCoord = loadStops.some((st) => {
      const sp = st.props || st;
      const coords = resolveStopCoordinates({
        address: sp.address,
        location_name: sp.location_name,
        coordinates:
          sp.coordinates ||
          (typeof sp.lat === 'number' && typeof sp.lng === 'number' ? { lat: sp.lat, lng: sp.lng } : undefined),
      });
      return coords !== null;
    });

    if (hasValidStopCoord) {
      return false;
    }

    return true;
  });
}

/**
 * Determines status color for vehicle fuel percentage level (TELE-01, ETA-02).
 */
export function getFuelStatusColor(fuelPct: number | null | undefined): string {
  if (fuelPct === null || fuelPct === undefined) return '#94a3b8';
  if (fuelPct > 35) return '#10b981';
  if (fuelPct > 15) return '#f59e0b';
  return '#ef4444';
}

/**
 * Checks whether vehicle is in an excessive idling state (>= 15 minutes) (TELE-03).
 */
export function isExcessiveIdle(
  isIdling: boolean | null | undefined,
  idleDurationMin: number | null | undefined
): boolean {
  return Boolean(isIdling && (idleDurationMin ?? 0) >= 15);
}

