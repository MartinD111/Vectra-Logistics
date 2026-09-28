import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { telematicsIngressService } from './telematics-ingress.service';
import * as ingressRepo from './telematics-ingress.repository';
import * as bus from '../../core/realtime/bus';

describe('Telematics Ingress Service Tests', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  describe('handleIngress: JSON normalization and vehicle mapping', () => {
    it('successfully processes mapped vehicle ping and emits realtime event', async () => {
      const companyId = '11111111-1111-1111-1111-111111111111';
      const vehicleId = '22222222-2222-2222-2222-222222222222';
      const imei = '865001020304050';

      mock.method(ingressRepo, 'resolveImeiToVehicle', async () => {
        return { id: vehicleId, license_plate: 'LJ-123-AA', device_imei: imei };
      });

      let insertedRecords: any[] = [];
      mock.method(ingressRepo, 'insertTelemetryReadings', async (_comp: string, records: any[]) => {
        insertedRecords = records;
        return records;
      });

      mock.method(ingressRepo, 'updateVehicleLiveState', async () => {});

      const emittedEvents: Array<{ room: string; event: string; payload: any }> = [];
      mock.method(bus, 'emitToRoom', (room: string, event: string, payload: any) => {
        emittedEvents.push({ room, event, payload });
      });

      const payload = {
        imei,
        lat: 46.056,
        lng: 14.505,
        speed: 78,
        rpm: 1750,
        fuel_pct: 65,
        fuel_rate_lh: 24.2,
        odometer_km: 180000,
        coolant_temp_c: 89,
        ignition: true,
      };

      const result = await telematicsIngressService.handleIngress(companyId, 'json', payload);

      assert.equal(result.success, true);
      assert.equal(result.recordsProcessed, 1);
      assert.deepEqual(result.mappedVehicles, [vehicleId]);
      assert.equal(result.unmappedDevices.length, 0);

      assert.equal(insertedRecords.length, 1);
      assert.equal(insertedRecords[0].vehicle_id, vehicleId);
      assert.equal(insertedRecords[0].company_id, companyId);
      assert.equal(insertedRecords[0].speed_kmh, 78);
      assert.equal(insertedRecords[0].is_idling, false);

      assert.equal(emittedEvents.length, 1);
      assert.equal(emittedEvents[0].room, `company:${companyId}`);
      assert.equal(emittedEvents[0].event, 'telematics.ping.received');
      assert.equal(emittedEvents[0].payload.vehicleId, vehicleId);
    });

    it('identifies unmapped device, registers in pending table, and emits alert', async () => {
      const companyId = '11111111-1111-1111-1111-111111111111';
      const imei = 'UNKNOWN-DEVICE-999';

      mock.method(ingressRepo, 'resolveImeiToVehicle', async () => null);

      let upsertedImei = '';
      mock.method(ingressRepo, 'upsertUnmappedDevice', async (_comp: string, deviceImei: string) => {
        upsertedImei = deviceImei;
        return { company_id: companyId, device_imei: deviceImei, last_seen_at: new Date(), last_payload: null };
      });

      const emittedEvents: Array<{ room: string; event: string }> = [];
      mock.method(bus, 'emitToRoom', (room: string, event: string) => {
        emittedEvents.push({ room, event });
      });

      const payload = {
        imei,
        lat: 45.815,
        lng: 15.981,
        speed: 0,
        rpm: 600,
        fuel_pct: 50,
      };

      const result = await telematicsIngressService.handleIngress(companyId, 'json', payload);

      assert.equal(result.success, true);
      assert.equal(result.recordsProcessed, 1);
      assert.equal(result.mappedVehicles.length, 0);
      assert.deepEqual(result.unmappedDevices, [imei]);
      assert.equal(upsertedImei, imei);

      assert.equal(emittedEvents.length, 1);
      assert.equal(emittedEvents[0].event, 'telematics.device.unmapped');
    });
  });

  describe('getIngressHealth', () => {
    it('computes throughput, packet integrity, and device roster', async () => {
      const companyId = '11111111-1111-1111-1111-111111111111';

      mock.method(ingressRepo, 'fetchIngressDiagnosticsData', async () => {
        return {
          last1hCount: 120,
          last24hCount: 2880,
          deviceStatuses: [
            {
              device_imei: 'IMEI-01',
              vehicle_id: 'veh-1',
              license_plate: 'LJ-001',
              last_seen_at: new Date().toISOString(),
              status: 'active' as const,
            },
            {
              device_imei: 'IMEI-02',
              vehicle_id: 'veh-2',
              license_plate: 'LJ-002',
              last_seen_at: new Date(Date.now() - 15 * 60000).toISOString(),
              status: 'delayed' as const,
            },
            {
              device_imei: 'IMEI-03',
              vehicle_id: 'veh-3',
              license_plate: 'LJ-003',
              last_seen_at: new Date(Date.now() - 60 * 60000).toISOString(),
              status: 'offline' as const,
            },
          ],
        };
      });

      const diagnostics = await telematicsIngressService.getIngressHealth(companyId);

      assert.equal(diagnostics.throughput.last_1h_pings, 120);
      assert.equal(diagnostics.throughput.last_24h_pings, 2880);
      assert.equal(diagnostics.throughput.pings_per_minute, 2.0);

      assert.equal(diagnostics.device_roster.total, 3);
      assert.equal(diagnostics.device_roster.active, 1);
      assert.equal(diagnostics.device_roster.delayed, 1);
      assert.equal(diagnostics.device_roster.offline, 1);
      assert.equal(diagnostics.devices.length, 3);
    });
  });
});
