import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FleetOverviewDriver, FleetOverviewVehicle } from '../api/fleet.api';
import {
  presentDriverCompliance,
  presentDriverSafety,
  presentDriverWarnings,
  presentFleetHealth,
  presentFleetOverview,
} from './fleetOverviewPresentation';

const observedAt = '2026-10-15T10:00:00.000Z';
const vehicle = (provenance: string, health: unknown = { state: 'available', percent: 87, reason: 'Server health reason' }) => ({
  telemetry: { provenance, observed_at: observedAt, reason: `${provenance} evidence`, fuel_pct: null, odometer_km: null },
  health,
}) as unknown as FleetOverviewVehicle;

test('maps loading and failed overview requests to distinct text-backed states', () => {
  assert.deepEqual(presentFleetOverview({ isLoading: true, error: null }).state, 'loading');
  assert.deepEqual(presentFleetOverview({ isLoading: false, error: new Error('offline') }).state, 'failed');
});

test('maps every server provenance to distinct truthful overview copy', () => {
  for (const state of ['live', 'demo', 'empty', 'stale', 'unavailable'] as const) {
    const result = presentFleetOverview({
      isLoading: false,
      error: null,
      data: { vehicles: [vehicle(state)], drivers: [], generated_at: observedAt, summary: { vehicles: 1, drivers: 0, operational_vehicles: 0, attention_vehicles: 0 } },
    });
    assert.equal(result.state, state);
    assert.ok(result.label.length > 0);
    assert.ok(result.detail.length > 0);
    assert.equal(result.summaryEligible, state === 'live');
  }
});

test('only server-authorized live health can render a labelled meter', () => {
  const live = presentFleetHealth(vehicle('live'));
  assert.deepEqual({ value: live.meterValue, eligible: live.meterEligible, detail: live.detail }, {
    value: 87, eligible: true, detail: 'Server health reason',
  });

  for (const provenance of ['demo', 'empty', 'stale', 'unavailable']) {
    const result = presentFleetHealth(vehicle(provenance));
    assert.equal(result.meterEligible, false);
    assert.equal(result.meterValue, null);
  }
  const malformed = presentFleetHealth({ telemetry: null, health: { state: 'available', percent: 99, reason: 'unsafe' } } as unknown as FleetOverviewVehicle);
  assert.equal(malformed.state, 'unavailable');
  assert.equal(malformed.meterValue, null);
});

test('keeps a future-clock unavailable server response out of summary and meter paths', () => {
  const futureVehicle = vehicle('unavailable', { state: 'available', percent: 99, reason: 'Telemetry source timestamp is in the future' });
  (futureVehicle.telemetry as { reason: string }).reason = 'Telemetry source timestamp is in the future';
  const overview = presentFleetOverview({
    isLoading: false,
    error: null,
    data: { vehicles: [futureVehicle], drivers: [], generated_at: observedAt, summary: { vehicles: 1, drivers: 0, operational_vehicles: 0, attention_vehicles: 0 } },
  });
  const health = presentFleetHealth(futureVehicle);

  assert.equal(overview.state, 'unavailable');
  assert.equal(overview.summaryEligible, false);
  assert.match(overview.detail, /future/i);
  assert.equal(health.meterEligible, false);
  assert.equal(health.meterValue, null);
  assert.match(health.detail, /future/i);
});

test('driver evidence never becomes a safe score, compliant state, or zero warning conclusion without live values', () => {
  const driver = (provenance: string, values: Record<string, unknown> = {}) => ({
    compliance: { provenance, observed_at: observedAt, reason: `${provenance} compliance`, value: null, ...values },
    safety: { provenance, observed_at: observedAt, reason: `${provenance} safety`, score: null, ...values },
    warnings: { provenance, observed_at: observedAt, reason: `${provenance} warnings`, count: null, items: [], ...values },
  }) as unknown as FleetOverviewDriver;

  for (const provenance of ['demo', 'empty', 'stale', 'unavailable', 'unverified', 'unsupported']) {
    const item = driver(provenance, { value: 100, score: 100, count: 0 });
    assert.equal(presentDriverCompliance(item).value, null);
    assert.equal(presentDriverSafety(item).value, null);
    assert.equal(presentDriverWarnings(item).warningCount, null);
    assert.equal(presentDriverWarnings(item).statusEligible, false);
  }
  const malformed = { compliance: null, safety: null, warnings: null } as unknown as FleetOverviewDriver;
  assert.equal(presentDriverCompliance(malformed).state, 'unavailable');
  assert.equal(presentDriverSafety(malformed).value, null);
  assert.equal(presentDriverWarnings(malformed).warningCount, null);
});

test('driver values remain server-owned even when verified live evidence becomes available', () => {
  const driver = {
    compliance: { provenance: 'live', observed_at: observedAt, reason: null, value: 91 },
    safety: { provenance: 'live', observed_at: observedAt, reason: null, score: 88 },
    warnings: { provenance: 'live', observed_at: observedAt, reason: null, count: 2, items: [] },
  } as unknown as FleetOverviewDriver;

  assert.equal(presentDriverCompliance(driver).value, 91);
  assert.equal(presentDriverSafety(driver).value, 88);
  assert.equal(presentDriverWarnings(driver).warningCount, 2);
});
