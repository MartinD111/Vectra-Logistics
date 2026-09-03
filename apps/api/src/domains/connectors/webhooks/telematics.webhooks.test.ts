import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { validateAndParseSamsara } from './samsara';
import { validateAndParseGeotab } from './geotab';
import { handleWebhook } from './index';
import { recordsRepository } from '../../records/records.repository';

// Override recordsRepository.findRecord to avoid database calls during tests
recordsRepository.findRecord = async () => null;

function mockReq(params: Record<string, string>, body: any = {}, headers: Record<string, string> = {}): any {
  return {
    params,
    body,
    headers,
  };
}

function mockRes() {
  const state = {
    statusCode: null as number | null,
    jsonBody: null as any,
  };
  const res: any = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(data: any) {
      state.jsonBody = data;
      return res;
    },
  };
  return { res, state };
}

describe('Telematics Webhooks Unit Tests', () => {
  const originalSamsaraSecret = process.env.SAMSARA_WEBHOOK_SECRET;
  const originalGeotabSecret = process.env.GEOTAB_WEBHOOK_SECRET;

  afterEach(() => {
    process.env.SAMSARA_WEBHOOK_SECRET = originalSamsaraSecret;
    process.env.GEOTAB_WEBHOOK_SECRET = originalGeotabSecret;
  });

  describe('Samsara Webhook Parser', () => {
    test('parses valid Samsara entry event payload', () => {
      delete process.env.SAMSARA_WEBHOOK_SECRET;
      const req = mockReq({}, {
        eventType: 'geofence_entry',
        companyId: 'comp-101',
        data: {
          vehicle: { id: 'veh-555' },
          driver: { id: 'drv-777' },
          location: { latitude: 45.8153, longitude: 15.9665 },
        },
        eventTime: '2026-08-12T20:00:00Z',
      });

      const parsed = validateAndParseSamsara(req);
      assert.notStrictEqual(parsed, null);
      assert.strictEqual(parsed?.companyId, 'comp-101');
      assert.strictEqual(parsed?.vehicleId, 'veh-555');
      assert.strictEqual(parsed?.driverId, 'drv-777');
      assert.strictEqual(parsed?.geofence_status, 'entered');
      assert.deepStrictEqual(parsed?.coordinates, { lat: 45.8153, lng: 15.9665 });
    });

    test('parses valid Samsara exit event payload', () => {
      delete process.env.SAMSARA_WEBHOOK_SECRET;
      const req = mockReq({}, {
        eventType: 'geofence_exit',
        companyId: 'comp-101',
        data: {
          vehicle: { id: 'veh-555' },
        },
      });

      const parsed = validateAndParseSamsara(req);
      assert.notStrictEqual(parsed, null);
      assert.strictEqual(parsed?.geofence_status, 'exited');
    });

    test('returns null when secret is set but x-samsara-signature header is missing', () => {
      process.env.SAMSARA_WEBHOOK_SECRET = 'secret-samsara-123';
      const req = mockReq({}, { eventType: 'geofence_entry' });

      const parsed = validateAndParseSamsara(req);
      assert.strictEqual(parsed, null);
    });

    test('passes when secret is set and x-samsara-signature header is present', () => {
      process.env.SAMSARA_WEBHOOK_SECRET = 'secret-samsara-123';
      const req = mockReq({}, { eventType: 'geofence_entry' }, { 'x-samsara-signature': 'valid_sig' });

      const parsed = validateAndParseSamsara(req);
      assert.notStrictEqual(parsed, null);
    });
  });

  describe('Geotab Webhook Parser', () => {
    test('parses valid Geotab enter event payload', () => {
      delete process.env.GEOTAB_WEBHOOK_SECRET;
      const req = mockReq({}, {
        status: 'Enter',
        companyId: 'comp-202',
        deviceId: 'dev-888',
        driver: { id: 'drv-999' },
        latitude: '46.0569',
        longitude: '14.5058',
        dateTime: '2026-08-12T20:00:00Z',
      });

      const parsed = validateAndParseGeotab(req);
      assert.notStrictEqual(parsed, null);
      assert.strictEqual(parsed?.companyId, 'comp-202');
      assert.strictEqual(parsed?.vehicleId, 'dev-888');
      assert.strictEqual(parsed?.driverId, 'drv-999');
      assert.strictEqual(parsed?.geofence_status, 'entered');
      assert.deepStrictEqual(parsed?.coordinates, { lat: 46.0569, lng: 14.5058 });
    });

    test('parses valid Geotab exit event payload', () => {
      delete process.env.GEOTAB_WEBHOOK_SECRET;
      const req = mockReq({}, {
        status: 'Exit',
        deviceId: 'dev-888',
      });

      const parsed = validateAndParseGeotab(req);
      assert.notStrictEqual(parsed, null);
      assert.strictEqual(parsed?.geofence_status, 'exited');
    });

    test('returns null when secret is set but signature/auth header is missing', () => {
      process.env.GEOTAB_WEBHOOK_SECRET = 'secret-geotab-456';
      const req = mockReq({}, { status: 'Enter' });

      const parsed = validateAndParseGeotab(req);
      assert.strictEqual(parsed, null);
    });

    test('passes when secret is set and x-geotab-signature header is present', () => {
      process.env.GEOTAB_WEBHOOK_SECRET = 'secret-geotab-456';
      const req = mockReq({}, { status: 'Enter' }, { 'x-geotab-signature': 'sig_123' });

      const parsed = validateAndParseGeotab(req);
      assert.notStrictEqual(parsed, null);
    });
  });

  describe('handleWebhook Handler', () => {
    test('returns 400 for unsupported provider', async () => {
      const { res, state } = mockRes();
      const req = mockReq({ provider: 'unsupported' }, {});

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 400);
      assert.strictEqual(state.jsonBody?.error, 'Unsupported telematics provider');
    });

    test('returns 401 when signature validation fails', async () => {
      process.env.SAMSARA_WEBHOOK_SECRET = 'secret-key';
      const { res, state } = mockRes();
      const req = mockReq({ provider: 'samsara' }, { eventType: 'entry' });

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 401);
      assert.strictEqual(state.jsonBody?.error, 'Invalid webhook payload or signature');
    });

    test('handles manual_override: true correctly and suppresses status update', async () => {
      delete process.env.SAMSARA_WEBHOOK_SECRET;
      const { res, state } = mockRes();
      const req = mockReq({ provider: 'samsara' }, {
        eventType: 'geofence_entry',
        manual_override: true,
        vehicleId: 'v100',
      });

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 200);
      assert.strictEqual(state.jsonBody?.status, 'manual_override');
      assert.strictEqual(state.jsonBody?.manual_override, true);
    });

    test('falls back to default coordinates when missing in payload', async () => {
      delete process.env.SAMSARA_WEBHOOK_SECRET;
      const { res, state } = mockRes();
      recordsRepository.findRecord = async () => null;
      const req = mockReq({ provider: 'samsara' }, {
        eventType: 'geofence_entry',
        vehicleId: 'v200',
      });

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 200);
      assert.strictEqual(state.jsonBody?.status, 'arrived');
      assert.strictEqual(state.jsonBody?.manual_override, false);
    });

    test('transitions pending stop to arrived with actual_arrival on geofence entry', async () => {
      delete process.env.SAMSARA_WEBHOOK_SECRET;
      const { res, state } = mockRes();

      const mockLoadRecord = {
        id: 'load-123',
        company_id: 'comp-101',
        props: {
          status: 'dispatched',
          stops: [
            { id: 'stop-1', status: 'pending', stop_type: 'pickup', location_name: 'Warehouse A' },
            { id: 'stop-2', status: 'pending', stop_type: 'delivery', location_name: 'Distribution Center' },
          ],
        },
      };

      let updatedRecordPayload: any = null;
      recordsRepository.findRecord = async () => mockLoadRecord as any;
      recordsRepository.updateRecord = async (id: string, _cId: string, patch: any) => {
        if (id === 'load-123') {
          updatedRecordPayload = patch;
        }
        return { ...mockLoadRecord, props: { ...mockLoadRecord.props, ...patch.props } } as any;
      };

      const req = mockReq({ provider: 'samsara' }, {
        eventType: 'geofence_entry',
        companyId: 'comp-101',
        loadId: 'load-123',
        vehicleId: 'v200',
        eventTime: '2026-09-03T10:00:00.000Z',
      });

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 200);
      assert.strictEqual(state.jsonBody?.status, 'arrived');
      assert.strictEqual(state.jsonBody?.updatedStop?.status, 'arrived');
      assert.strictEqual(state.jsonBody?.updatedStop?.id, 'stop-1');
      assert.strictEqual(updatedRecordPayload?.props?.stops[0]?.status, 'arrived');
      assert.strictEqual(updatedRecordPayload?.props?.stops[0]?.actual_arrival, '2026-09-03T10:00:00.000Z');
      assert.strictEqual(updatedRecordPayload?.props?.status, 'in_transit');
    });

    test('transitions arrived stop to departed with actual_departure on geofence exit', async () => {
      delete process.env.SAMSARA_WEBHOOK_SECRET;
      const { res, state } = mockRes();

      const mockLoadRecord = {
        id: 'load-123',
        company_id: 'comp-101',
        props: {
          status: 'in_transit',
          stops: [
            { id: 'stop-1', status: 'arrived', stop_type: 'pickup', location_name: 'Warehouse A' },
            { id: 'stop-2', status: 'pending', stop_type: 'delivery', location_name: 'Distribution Center' },
          ],
        },
      };

      let updatedRecordPayload: any = null;
      recordsRepository.findRecord = async () => mockLoadRecord as any;
      recordsRepository.updateRecord = async (id: string, _cId: string, patch: any) => {
        if (id === 'load-123') {
          updatedRecordPayload = patch;
        }
        return { ...mockLoadRecord, props: { ...mockLoadRecord.props, ...patch.props } } as any;
      };

      const req = mockReq({ provider: 'samsara' }, {
        eventType: 'geofence_exit',
        companyId: 'comp-101',
        loadId: 'load-123',
        vehicleId: 'v200',
        eventTime: '2026-09-03T10:30:00.000Z',
      });

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 200);
      assert.strictEqual(state.jsonBody?.status, 'departed');
      assert.strictEqual(state.jsonBody?.updatedStop?.status, 'departed');
      assert.strictEqual(updatedRecordPayload?.props?.stops[0]?.status, 'departed');
      assert.strictEqual(updatedRecordPayload?.props?.stops[0]?.actual_departure, '2026-09-03T10:30:00.000Z');
    });

    test('transitions final stop to delivered on exit', async () => {
      delete process.env.GEOTAB_WEBHOOK_SECRET;
      const { res, state } = mockRes();

      const mockLoadRecord = {
        id: 'load-123',
        company_id: 'comp-101',
        props: {
          status: 'in_transit',
          stops: [
            { id: 'stop-1', status: 'departed', stop_type: 'pickup' },
            { id: 'stop-2', status: 'arrived', stop_type: 'delivery' },
          ],
        },
      };

      let updatedRecordPayload: any = null;
      recordsRepository.findRecord = async () => mockLoadRecord as any;
      recordsRepository.updateRecord = async (_id: string, _cId: string, patch: any) => {
        updatedRecordPayload = patch;
        return { ...mockLoadRecord, props: { ...mockLoadRecord.props, ...patch.props } } as any;
      };

      const req = mockReq({ provider: 'geotab' }, {
        status: 'Exit',
        companyId: 'comp-101',
        loadId: 'load-123',
        deviceId: 'dev-1',
        dateTime: '2026-09-03T11:00:00.000Z',
      });

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 200);
      assert.strictEqual(state.jsonBody?.updatedStop?.status, 'delivered');
      assert.strictEqual(updatedRecordPayload?.props?.status, 'delivered');
    });

    test('respects stop-level manual_override: true and suppresses status update', async () => {
      delete process.env.SAMSARA_WEBHOOK_SECRET;
      const { res, state } = mockRes();

      const mockLoadRecord = {
        id: 'load-123',
        company_id: 'comp-101',
        props: {
          status: 'dispatched',
          stops: [
            { id: 'stop-1', status: 'pending', stop_type: 'pickup', manual_override: true },
          ],
        },
      };

      let updateCalled = false;
      recordsRepository.findRecord = async () => mockLoadRecord as any;
      recordsRepository.updateRecord = async () => {
        updateCalled = true;
        return null;
      };

      const req = mockReq({ provider: 'samsara' }, {
        eventType: 'geofence_entry',
        companyId: 'comp-101',
        loadId: 'load-123',
        vehicleId: 'v200',
      });

      await handleWebhook(req, res);
      assert.strictEqual(state.statusCode, 200);
      assert.strictEqual(state.jsonBody?.status, 'manual_override');
      assert.strictEqual(state.jsonBody?.manual_override, true);
      assert.strictEqual(updateCalled, false);
    });
  });
});
