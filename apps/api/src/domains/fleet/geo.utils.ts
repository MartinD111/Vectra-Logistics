/**
 * Geospatial utilities for telematics corridor tracking and geofencing.
 * Provides Haversine distance calculations and great-circle cross-track distance
 * to route segments.
 */

const EARTH_RADIUS_METERS = 6371000;
const TO_RAD = Math.PI / 180;
const TO_DEG = 180 / Math.PI;

/**
 * Calculates great-circle distance in meters between two coordinates using the Haversine formula.
 */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (lat1 === lat2 && lng1 === lng2) return 0;

  const phi1 = lat1 * TO_RAD;
  const phi2 = lat2 * TO_RAD;
  const deltaPhi = (lat2 - lat1) * TO_RAD;
  const deltaLambda = (lng2 - lng1) * TO_RAD;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Computes initial bearing from point 1 to point 2 in radians (-PI to +PI).
 */
export function initialBearingRadians(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = lat1 * TO_RAD;
  const phi2 = lat2 * TO_RAD;
  const deltaLambda = (lng2 - lng1) * TO_RAD;

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);

  return Math.atan2(y, x);
}

/**
 * Computes distance in meters from a point to a straight-line route segment (start -> end).
 * If the projection of the point falls outside the segment, returns distance to the closest endpoint.
 */
export function distanceToLineSegmentMeters(
  ptLat: number,
  ptLng: number,
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): number {
  const dStartToPt = calculateDistanceMeters(startLat, startLng, ptLat, ptLng);
  const dStartToEnd = calculateDistanceMeters(startLat, startLng, endLat, endLng);

  // Degenerate segment: start and end are the same location
  if (dStartToEnd < 1) {
    return dStartToPt;
  }

  const dEndToPt = calculateDistanceMeters(endLat, endLng, ptLat, ptLng);

  // Check if point is "behind" the start point
  const bearingStartToEnd = initialBearingRadians(startLat, startLng, endLat, endLng);
  const bearingStartToPt = initialBearingRadians(startLat, startLng, ptLat, ptLng);
  const angleAtStart = bearingStartToPt - bearingStartToEnd;

  if (Math.cos(angleAtStart) < 0) {
    return dStartToPt;
  }

  // Check if point is "past" the end point
  const bearingEndToStart = initialBearingRadians(endLat, endLng, startLat, startLng);
  const bearingEndToPt = initialBearingRadians(endLat, endLng, ptLat, ptLng);
  const angleAtEnd = bearingEndToPt - bearingEndToStart;

  if (Math.cos(angleAtEnd) < 0) {
    return dEndToPt;
  }

  // Point projects onto the segment: calculate spherical cross-track distance
  const angularDistStartToPt = dStartToPt / EARTH_RADIUS_METERS;
  const sinCrossTrack = Math.sin(angularDistStartToPt) * Math.sin(angleAtStart);
  const crossTrackDistMeters = Math.abs(Math.asin(Math.max(-1, Math.min(1, sinCrossTrack)))) * EARTH_RADIUS_METERS;

  return crossTrackDistMeters;
}

/**
 * Checks whether a given point is within a circular geofence.
 * Defaults to 500m radius if not specified (D-01).
 */
export function isInsideGeofence(
  ptLat: number,
  ptLng: number,
  fenceLat: number,
  fenceLng: number,
  radiusMeters: number = 500
): boolean {
  return calculateDistanceMeters(ptLat, ptLng, fenceLat, fenceLng) <= radiusMeters;
}

/**
 * Checks whether a vehicle has deviated beyond the corridor buffer (default 20km = 20,000m) (D-02).
 */
export function isOutsideCorridor(
  ptLat: number,
  ptLng: number,
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  corridorBufferMeters: number = 20000
): boolean {
  return distanceToLineSegmentMeters(ptLat, ptLng, startLat, startLng, endLat, endLng) > corridorBufferMeters;
}
