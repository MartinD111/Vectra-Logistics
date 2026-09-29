import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { telematicsIngressService } from './telematics-ingress.service';
import { exceptionsService } from './exceptions.service';
import * as bus from '../../core/realtime/bus';
import * as ingressRepo from './telematics-ingress.repository';
import { recordsRepository } from '../records/records.repository';
import { redisClient } from '../../core/db/redis';

describe('Phase 89: Geofencing & Autonomous Stop Progression Tests (GEO-01..04)', () => {
  const companyId = 'comp-phase-89';
  const vehicleId = 'veh-phase-89-truck-1';
  const licensePlate = 'LJ-890-GF';

  const memRedis = new Map<string, string>();
  const emittedEvents: Array<{ room: string; event: string; payload: any }> = [];
  const createdExceptions: Array<{ companyId: string; body: any }> = [];
  const vehicleStatusUpdates: Array<{ vehicleId: string; status: string }> = [];
  const stopUpdates: Array<{ id: string; patch: any }> = [];

  // Active route: Ljubljana yard to Maribor warehouse
  const routeCorridor = {
    origin: { lat: 46.0569, lng: 14.5058, name: 'Ljubljana Central Yard' },
    destination: { lat: 46.5547, lng: 15.6459, name: 'Maribor Distribution Hub' },
    loadId: 'load-89-101',
    stopId: 'stop-89-maribor',
    corridorWidthMeters: 20000, // 20 km
    geofenceRadiusMeters: 500,  // 500 m
  };

  beforeEach(() => {
    memRedis.clear();
    emittedEvents.length = 0;
    createdExceptions.length = 0;
    vehicleStatusUpdates.length = 0;
    stopUpdates.length = 0;

    telematicsIngressService.resetTestState();

    // Mock Redis
    Object.defineProperty(redisClient, 'isOpen', { value: true, configurable: true });
    mock.method(redisClient, 'get', async (key: string) => memRedis.get(key) ?? null);
    mock.method(redisClient, 'set', async (key: string, val: string) => {
      memRedis.set(key, val);
      return 'OK';
    });
    mock.method(redisClient, 'setEx', async (key: string, _ttl: number, val: string) => {
      memRedis.set(key, val);
      return 'OK';
    });
    mock.method(redisClient, 'del', async (key: string) => {
      memRedis.delete(key);
      return 1;
    });

    // Mock Event Bus
    mock.method(bus, 'emitToRoom', (room: string, event: string, payload: any) => {
      emittedEvents.push({ room, event, payload });
    });

    // Mock Exceptions Service
    mock.method(exceptionsService, 'create', async (comp: string, body: any) => {
      createdExceptions.push({ companyId: comp, body });
      return { id: 'exc-1', company_id: comp, ...body, created_at: new Date() };
    });

    // Mock Repository Updates
    mock.method(ingressRepo, 'updateVehicleTripStatus', async (vId: string, _cId: string, status: string) => {
      vehicleStatusUpdates.push({ vehicleId: vId, status });
    });

    mock.method(recordsRepository, 'findRecord', async (id: string, _cId: string) => {
      return {
        id,
        company_id: companyId,
        collection_id: 'col-stops',
        props: {
          location_name: 'Maribor Hub',
          lat: 46.5547,
          lng: 15.6459,
          status: 'pending',
        },
      } as any;
    });

    mock.method(recordsRepository, 'updateRecord', async (id: string, _cId: string, patch: any) => {
      stopUpdates.push({ id, patch });
      return { id, props: patch.props } as any;
    });
  });

  afterEach(() => {
    mock.restoreAll();
  });

  describe('Plan 1 (GEO-02): Planned Route Corridor Deviation', () => {
    it('does not trigger deviation when truck travels along the corridor', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);

      // Midpoint between LJ and MB (~5 km off centerline, well inside 20km)
      const midLat = (routeCorridor.origin.lat + routeCorridor.destination.lat) / 2 + 0.04;
      const midLng = (routeCorridor.origin.lng + routeCorridor.destination.lng) / 2;

      const result = await telematicsIngressService.processCorridorDeviation(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        {
          device_imei: '865001020304050',
          timestamp: new Date(),
          lat: midLat,
          lng: midLng,
          speed_kmh: 80,
          rpm: 1400,
          fuel_pct: 75,
          fuel_rate_lh: 25,
          odometer_km: 120000,
          engine_hours: 1500,
          coolant_temp_c: 88,
          is_idling: false,
          dtc_codes: null,
        }
      );

      assert.equal(result.deviated, false);
      assert.ok(result.distanceMeters < 20000);
      assert.equal(emittedEvents.length, 0);
      assert.equal(createdExceptions.length, 0);
    });

    it('triggers deviation alert and exception when truck deviates >20km off corridor', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);

      // Midpoint shifted north into Austria (~30km off corridor)
      const deviatedLat = (routeCorridor.origin.lat + routeCorridor.destination.lat) / 2 + 0.35;
      const midLng = (routeCorridor.origin.lng + routeCorridor.destination.lng) / 2;

      const result = await telematicsIngressService.processCorridorDeviation(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        {
          device_imei: '865001020304050',
          timestamp: new Date(),
          lat: deviatedLat,
          lng: midLng,
          speed_kmh: 75,
          rpm: 1350,
          fuel_pct: 68,
          fuel_rate_lh: 24,
          odometer_km: 120050,
          engine_hours: 1501,
          coolant_temp_c: 89,
          is_idling: false,
          dtc_codes: null,
        }
      );

      assert.equal(result.deviated, true);
      assert.ok(result.distanceMeters > 20000);

      // Verify Socket event emission
      const devEvent = emittedEvents.find((e) => e.event === 'telematics.corridor.deviation');
      assert.ok(devEvent, 'Must emit telematics.corridor.deviation');
      assert.equal(devEvent.payload.vehicleId, vehicleId);
      assert.equal(devEvent.payload.licensePlate, licensePlate);
      assert.ok(devEvent.payload.distanceMeters > 20000);

      // Verify Exception Radar creation
      assert.equal(createdExceptions.length, 1);
      assert.equal(createdExceptions[0].body.kind, 'route_deviation');
      assert.equal(createdExceptions[0].body.severity, 'warning');
      assert.match(createdExceptions[0].body.title, /Route deviation/);
    });

    it('respects 1-hour cooldown and does not spam exceptions on consecutive deviated pings', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);

      const deviatedLat = (routeCorridor.origin.lat + routeCorridor.destination.lat) / 2 + 0.35;
      const midLng = (routeCorridor.origin.lng + routeCorridor.destination.lng) / 2;
      const reading = {
        device_imei: '865001020304050',
        timestamp: new Date(),
        lat: deviatedLat,
        lng: midLng,
        speed_kmh: 75,
        rpm: 1350,
        fuel_pct: 68,
        fuel_rate_lh: 24,
        odometer_km: 120050,
        engine_hours: 1501,
        coolant_temp_c: 89,
        is_idling: false,
        dtc_codes: null,
      };

      // Ping 1: Triggers alert and sets cooldown
      await telematicsIngressService.processCorridorDeviation(companyId, { id: vehicleId, license_plate: licensePlate }, reading);
      assert.equal(emittedEvents.length, 1);
      assert.equal(createdExceptions.length, 1);

      // Ping 2: Still deviated 2 minutes later -> No duplicate alert
      await telematicsIngressService.processCorridorDeviation(companyId, { id: vehicleId, license_plate: licensePlate }, reading);
      assert.equal(emittedEvents.length, 1);
      assert.equal(createdExceptions.length, 1);
    });
  });

  describe('Plan 2 (GEO-01): Yard Geofence Entry and Exit Alerts', () => {
    it('triggers telematics.geofence.entered when entering yard with engine running', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);

      // Point ~200m from Maribor hub (inside 500m geofence)
      const yardReading = {
        device_imei: '865001020304050',
        timestamp: new Date(),
        lat: routeCorridor.destination.lat + 0.0015,
        lng: routeCorridor.destination.lng,
        speed_kmh: 12,
        rpm: 900,
        fuel_pct: 60,
        fuel_rate_lh: 3.5,
        odometer_km: 120150,
        engine_hours: 1503,
        coolant_temp_c: 87,
        is_idling: false,
        dtc_codes: null,
      };

      const result = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        yardReading
      );

      assert.equal(result.inside, true);
      assert.equal(result.eventTriggered, 'entered');

      const entryEvent = emittedEvents.find((e) => e.event === 'telematics.geofence.entered');
      assert.ok(entryEvent, 'Must emit telematics.geofence.entered');
      assert.equal(entryEvent.payload.vehicleId, vehicleId);
      assert.equal(entryEvent.payload.stopId, routeCorridor.stopId);
      assert.equal(entryEvent.payload.engineRunning, true);
    });

    it('triggers telematics.geofence.exited when leaving yard geofence', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);

      // Step 1: Vehicle enters yard
      const yardReading = {
        device_imei: '865001020304050',
        timestamp: new Date(),
        lat: routeCorridor.destination.lat + 0.001,
        lng: routeCorridor.destination.lng,
        speed_kmh: 8,
        rpm: 850,
        fuel_pct: 60,
        fuel_rate_lh: 3.2,
        odometer_km: 120150,
        engine_hours: 1503,
        coolant_temp_c: 87,
        is_idling: false,
        dtc_codes: null,
      };
      await telematicsIngressService.processGeofenceProgression(companyId, { id: vehicleId, license_plate: licensePlate }, yardReading);

      // Step 2: Vehicle moves outside 500m geofence (~1.2 km away)
      const outsideReading = {
        ...yardReading,
        lat: routeCorridor.destination.lat + 0.012,
        speed_kmh: 35,
        rpm: 1200,
      };

      const result = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        outsideReading
      );

      assert.equal(result.inside, false);
      assert.equal(result.eventTriggered, 'exited');

      const exitEvent = emittedEvents.find((e) => e.event === 'telematics.geofence.exited');
      assert.ok(exitEvent, 'Must emit telematics.geofence.exited');
      assert.equal(exitEvent.payload.vehicleId, vehicleId);
    });
  });

  describe('Plan 2 (GEO-03): Autonomous Arrival Transition & Tachometer Reinforcement', () => {
    it('transitions to suggested_arrival after dwelling <2km/h for 3 consecutive minutes', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);
      const baseTime = Date.now();

      // Yard point ~150m from dock
      const stoppedReading = {
        device_imei: '865001020304050',
        timestamp: new Date(baseTime),
        lat: routeCorridor.destination.lat + 0.001,
        lng: routeCorridor.destination.lng,
        speed_kmh: 0,
        rpm: 650,
        fuel_pct: 58,
        fuel_rate_lh: 2.1,
        odometer_km: 120155,
        engine_hours: 1504,
        coolant_temp_c: 85,
        is_idling: true,
        dtc_codes: null,
      };

      // Minute 0: Enters and stops -> 'entered'
      const res0 = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        stoppedReading,
        baseTime
      );
      assert.equal(res0.inside, true);
      assert.equal(res0.eventTriggered, 'entered');

      // Minute 2: Still dwelling (120s < 180s) -> no transition yet
      const res2 = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        stoppedReading,
        baseTime + 120000
      );
      assert.equal(res2.eventTriggered, 'none');

      // Minute 3: Dwell reached 180s (3 minutes) -> 'likely_arrived'
      const res3 = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        stoppedReading,
        baseTime + 185000
      );
      assert.equal(res3.eventTriggered, 'likely_arrived');

      const arrivalEvent = emittedEvents.find((e) => e.event === 'telematics.stop.likely_arrived');
      assert.ok(arrivalEvent, 'Must emit telematics.stop.likely_arrived');
      assert.equal(arrivalEvent.payload.status, 'suggested_arrival');
      assert.equal(arrivalEvent.payload.dwellMinutes, 3);

      // Verify stop was updated in records
      assert.equal(stopUpdates.length, 1);
      assert.equal(stopUpdates[0].patch.props.status, 'suggested_arrival');

      // Verify vehicle trip status updated
      const vUpdate = vehicleStatusUpdates.find((u) => u.vehicleId === vehicleId);
      assert.ok(vUpdate);
      assert.equal(vUpdate.status, 'suggested_arrival');
    });

    it('immediately reinforces arrival when CAN-bus tachometer switches to Rest/Work inside geofence', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);
      const baseTime = Date.now();

      // Enter yard and instantly driver switches tachometer to 'Rest'
      const tachoReading = {
        device_imei: '865001020304050',
        timestamp: new Date(baseTime),
        lat: routeCorridor.destination.lat + 0.001,
        lng: routeCorridor.destination.lng,
        speed_kmh: 0,
        rpm: 0,
        fuel_pct: 58,
        fuel_rate_lh: 0,
        odometer_km: 120155,
        engine_hours: 1504,
        coolant_temp_c: 82,
        is_idling: false,
        dtc_codes: null,
        raw_payload: JSON.stringify({ tachograph: 'rest' }),
      };

      const res = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        tachoReading,
        baseTime
      );

      assert.equal(res.inside, true);
      assert.equal(res.eventTriggered, 'likely_arrived');

      const arrivalEvent = emittedEvents.find((e) => e.event === 'telematics.stop.likely_arrived');
      assert.ok(arrivalEvent);
      assert.equal(arrivalEvent.payload.tachometerReinforced, true);
      assert.equal(arrivalEvent.payload.status, 'suggested_arrival');
    });
  });

  describe('Plan 2 (GEO-04): Autonomous Departure Transition on Route Speed Resumption', () => {
    it('transitions to suggested_departure when moving >15km/h outside geofence for 1 minute', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);
      const baseTime = Date.now();

      // First place vehicle in arrived state
      const arrivedReading = {
        device_imei: '865001020304050',
        timestamp: new Date(baseTime),
        lat: routeCorridor.destination.lat + 0.001,
        lng: routeCorridor.destination.lng,
        speed_kmh: 0,
        rpm: 0,
        fuel_pct: 55,
        fuel_rate_lh: 0,
        odometer_km: 120155,
        engine_hours: 1504,
        coolant_temp_c: 82,
        is_idling: false,
        dtc_codes: null,
        raw_payload: JSON.stringify({ tachograph: 'rest' }),
      };
      await telematicsIngressService.processGeofenceProgression(companyId, { id: vehicleId, license_plate: licensePlate }, arrivedReading, baseTime);

      // Now truck leaves yard (1 km outside geofence) driving at 45 km/h
      const drivingReading = {
        device_imei: '865001020304050',
        timestamp: new Date(baseTime + 600000),
        lat: routeCorridor.destination.lat + 0.015,
        lng: routeCorridor.destination.lng,
        speed_kmh: 45,
        rpm: 1300,
        fuel_pct: 54,
        fuel_rate_lh: 22,
        odometer_km: 120157,
        engine_hours: 1505,
        coolant_temp_c: 86,
        is_idling: false,
        dtc_codes: null,
      };

      // T+0s outside: exits geofence
      const res0 = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        drivingReading,
        baseTime + 600000
      );
      assert.equal(res0.inside, false);
      assert.equal(res0.eventTriggered, 'exited');

      // T+30s outside (>15km/h): still waiting for 1 min threshold
      const res30 = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        drivingReading,
        baseTime + 630000
      );
      assert.equal(res30.eventTriggered, 'none');

      // T+65s outside (>15km/h): threshold exceeded -> 'likely_departed'
      const res65 = await telematicsIngressService.processGeofenceProgression(
        companyId,
        { id: vehicleId, license_plate: licensePlate },
        drivingReading,
        baseTime + 665000
      );
      assert.equal(res65.eventTriggered, 'likely_departed');

      const departureEvent = emittedEvents.find((e) => e.event === 'telematics.stop.likely_departed');
      assert.ok(departureEvent, 'Must emit telematics.stop.likely_departed');
      assert.equal(departureEvent.payload.status, 'suggested_departure');

      // Verify stop was updated to suggested_departure
      const lastStopUpdate = stopUpdates[stopUpdates.length - 1];
      assert.equal(lastStopUpdate.patch.props.status, 'suggested_departure');
    });
  });

  describe('Plan 2 Step 4: Auto-Approve Sweeper for Stale Suggested States', () => {
    it('auto-confirms suggested_arrival to arrived after 30 minutes', async () => {
      await telematicsIngressService.setVehicleCorridorSegment(companyId, vehicleId, routeCorridor);
      const baseTime = Date.now();

      // Trigger suggested_arrival via tachometer
      const tachoReading = {
        device_imei: '865001020304050',
        timestamp: new Date(baseTime),
        lat: routeCorridor.destination.lat + 0.001,
        lng: routeCorridor.destination.lng,
        speed_kmh: 0,
        rpm: 0,
        fuel_pct: 55,
        fuel_rate_lh: 0,
        odometer_km: 120155,
        engine_hours: 1504,
        coolant_temp_c: 82,
        is_idling: false,
        dtc_codes: null,
        raw_payload: JSON.stringify({ tachograph: 'rest' }),
      };
      await telematicsIngressService.processGeofenceProgression(companyId, { id: vehicleId, license_plate: licensePlate }, tachoReading, baseTime);

      // Sweeper runs 10 minutes later (below 30 min timeout) -> 0 approved
      const sweepEarly = await telematicsIngressService.checkAndAutoApproveStaleStops(
        companyId,
        30 * 60000,
        baseTime + 10 * 60000
      );
      assert.equal(sweepEarly.approvedArrivals, 0);

      // Sweeper runs 31 minutes later (past 30 min timeout) -> 1 auto-confirmed
      const sweepLate = await telematicsIngressService.checkAndAutoApproveStaleStops(
        companyId,
        30 * 60000,
        baseTime + 31 * 60000
      );
      assert.equal(sweepLate.approvedArrivals, 1);

      // Verify auto_confirmed event emitted
      const autoConfirmEvent = emittedEvents.find((e) => e.event === 'telematics.stop.auto_confirmed');
      assert.ok(autoConfirmEvent);
      assert.equal(autoConfirmEvent.payload.status, 'arrived');
      assert.equal(autoConfirmEvent.payload.autoConfirmed, true);
      assert.equal(autoConfirmEvent.payload.reason, 'timeout_30m');

      // Verify vehicle trip status updated to fully arrived
      const latestVehicleUpdate = vehicleStatusUpdates[vehicleStatusUpdates.length - 1];
      assert.equal(latestVehicleUpdate.status, 'arrived');
    });
  });
});
