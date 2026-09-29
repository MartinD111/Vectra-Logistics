import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDistanceMeters,
  distanceToLineSegmentMeters,
  isInsideGeofence,
  isOutsideCorridor,
} from './geo.utils';

describe('Geospatial Utilities Tests (Phase 89 / Plan 1)', () => {
  // Known coordinates:
  // Ljubljana: 46.0569, 14.5058
  // Maribor: 46.5547, 15.6459
  const lj = { lat: 46.0569, lng: 14.5058 };
  const mb = { lat: 46.5547, lng: 15.6459 };

  it('calculates Haversine distance accurately', () => {
    // Exact distance between same points is 0
    assert.equal(calculateDistanceMeters(lj.lat, lj.lng, lj.lat, lj.lng), 0);

    // Distance between Ljubljana and Maribor is ~102 km
    const dist = calculateDistanceMeters(lj.lat, lj.lng, mb.lat, mb.lng);
    assert.ok(dist > 101000 && dist < 104000, `Expected ~102km, got ${dist}m`);
  });

  it('calculates distance to line segment when point is on segment', () => {
    // Midpoint between Ljubljana and Maribor
    const midLat = (lj.lat + mb.lat) / 2;
    const midLng = (lj.lng + mb.lng) / 2;

    const crossDist = distanceToLineSegmentMeters(midLat, midLng, lj.lat, lj.lng, mb.lat, mb.lng);
    // Linear lat/lng midpoint deviates from true spherical great circle by ~240m over 102km
    assert.ok(crossDist < 300, `Expected spherical cross-track < 300m, got ${crossDist}m`);
  });

  it('detects corridor deviation when point is >20km off segment', () => {
    const midLat = (lj.lat + mb.lat) / 2;
    const midLng = (lj.lng + mb.lng) / 2;

    // Shift latitude by ~0.3 degrees north (~28 km cross-track deviation)
    const deviatedPt = { lat: midLat + 0.3, lng: midLng };

    const crossDist = distanceToLineSegmentMeters(deviatedPt.lat, deviatedPt.lng, lj.lat, lj.lng, mb.lat, mb.lng);
    assert.ok(crossDist > 25000 && crossDist < 32000, `Expected ~28km, got ${crossDist}m`);

    assert.equal(
      isOutsideCorridor(deviatedPt.lat, deviatedPt.lng, lj.lat, lj.lng, mb.lat, mb.lng, 20000),
      true
    );
  });

  it('verifies point within 20km corridor is not flagged as deviation', () => {
    const midLat = (lj.lat + mb.lat) / 2;
    const midLng = (lj.lng + mb.lng) / 2;

    // Shift latitude by ~0.05 degrees (~5.5 km deviation)
    const withinPt = { lat: midLat + 0.05, lng: midLng };

    const crossDist = distanceToLineSegmentMeters(withinPt.lat, withinPt.lng, lj.lat, lj.lng, mb.lat, mb.lng);
    assert.ok(crossDist < 7000, `Expected <7km, got ${crossDist}m`);

    assert.equal(
      isOutsideCorridor(withinPt.lat, withinPt.lng, lj.lat, lj.lng, mb.lat, mb.lng, 20000),
      false
    );
  });

  it('handles points behind the start point or past the end point', () => {
    // Point behind Ljubljana (e.g., southwest towards Postojna: 45.77, 14.21)
    const behindStart = { lat: 45.77, lng: 14.21 };
    const distToStart = calculateDistanceMeters(behindStart.lat, behindStart.lng, lj.lat, lj.lng);
    const segDist = distanceToLineSegmentMeters(behindStart.lat, behindStart.lng, lj.lat, lj.lng, mb.lat, mb.lng);
    // Should match distance to start point
    assert.ok(Math.abs(segDist - distToStart) < 1, `Expected match to start distance, got diff ${Math.abs(segDist - distToStart)}`);

    // Point past Maribor (e.g., northeast into Austria: 46.75, 15.80)
    const pastEnd = { lat: 46.75, lng: 15.80 };
    const distToEnd = calculateDistanceMeters(pastEnd.lat, pastEnd.lng, mb.lat, mb.lng);
    const segDistEnd = distanceToLineSegmentMeters(pastEnd.lat, pastEnd.lng, lj.lat, lj.lng, mb.lat, mb.lng);
    // Should match distance to end point
    assert.ok(Math.abs(segDistEnd - distToEnd) < 1, `Expected match to end distance, got diff ${Math.abs(segDistEnd - distToEnd)}`);
  });

  it('checks circular geofence inclusion and exclusion correctly', () => {
    const yardCenter = { lat: 46.0500, lng: 14.5000 };

    // Point ~200m away (0.0018 deg lat is ~200m)
    const insidePt = { lat: 46.0518, lng: 14.5000 };
    assert.equal(isInsideGeofence(insidePt.lat, insidePt.lng, yardCenter.lat, yardCenter.lng, 500), true);

    // Point ~800m away (0.0072 deg lat is ~800m)
    const outsidePt = { lat: 46.0572, lng: 14.5000 };
    assert.equal(isInsideGeofence(outsidePt.lat, outsidePt.lng, yardCenter.lat, yardCenter.lng, 500), false);
  });
});
