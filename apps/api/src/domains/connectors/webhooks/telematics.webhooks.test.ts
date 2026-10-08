import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAndParseSamsara } from './samsara';
import { validateAndParseGeotab, validateAndParseGeotabBatch } from './geotab';

function mockReq(body: Record<string, unknown>): any {
  return { body };
}

describe('Telematics Webhook provider event parsing', () => {
  const originalSamsaraSecret = process.env.SAMSARA_WEBHOOK_SECRET;
  const originalGeotabSecret = process.env.GEOTAB_WEBHOOK_SECRET;

  afterEach(() => {
    process.env.SAMSARA_WEBHOOK_SECRET = originalSamsaraSecret;
    process.env.GEOTAB_WEBHOOK_SECRET = originalGeotabSecret;
  });

  test('Samsara parsing preserves stable provider identity and ignores payload tenant claims', () => {
    delete process.env.SAMSARA_WEBHOOK_SECRET;
    const parsed = validateAndParseSamsara(mockReq({
      eventId: 'evt-samsara-1',
      eventType: 'geofence_entry',
      companyId: 'spoofed-tenant',
      data: {
        vehicle: { id: 'veh-555' },
        driver: { id: 'drv-777' },
        location: { latitude: 45.8153, longitude: 15.9665 },
      },
      eventTime: '2026-08-12T20:00:00Z',
    }));

    assert.deepEqual(parsed, {
      providerEventId: 'evt-samsara-1',
      vehicleId: 'veh-555',
      driverId: 'drv-777',
      geofence_status: 'entered',
      coordinates: { lat: 45.8153, lng: 15.9665 },
      timestamp: '2026-08-12T20:00:00Z',
    });
  });

  test('Samsara parsing rejects a payload without provider event identity', () => {
    assert.equal(validateAndParseSamsara(mockReq({ eventType: 'geofence_entry' })), null);
  });

  test('Geotab parsing preserves the provider event identity and ignores payload tenant claims', () => {
    delete process.env.GEOTAB_WEBHOOK_SECRET;
    const parsed = validateAndParseGeotab(mockReq({
      id: 'evt-geotab-1',
      status: 'Enter',
      companyId: 'spoofed-tenant',
      deviceId: 'dev-888',
      driver: { id: 'drv-999' },
      latitude: '46.0569',
      longitude: '14.5058',
      dateTime: '2026-08-12T20:00:00Z',
    }));

    assert.deepEqual(parsed, {
      providerEventId: 'evt-geotab-1',
      vehicleId: 'dev-888',
      driverId: 'drv-999',
      geofence_status: 'entered',
      coordinates: { lat: 46.0569, lng: 14.5058 },
      timestamp: '2026-08-12T20:00:00Z',
    });
  });

  test('Geotab batch parsing rejects an empty or partially unidentified batch', () => {
    assert.equal(validateAndParseGeotabBatch(mockReq({ results: [] })), null);
    assert.equal(validateAndParseGeotabBatch(mockReq({ results: [
      { id: 'evt-geotab-1', status: 'Enter' },
      { status: 'Exit' },
    ] })), null);
  });
});
