import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../api/client';
import type { DriverTasksResponse } from '../api/driver.api';
import {
  applyOfflineOverlay,
  clearAllDriverOfflineData,
  enqueueDriverPodUpload,
  enqueueDriverStopAction,
  flushDriverOfflineQueue,
  listQueuedDriverOps,
  loadDriverSnapshot,
  saveDriverSnapshot,
  type DriverSyncTransport,
  type KeyValueStore,
} from './offlineQueue';

function createMemoryStore(): KeyValueStore {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return map.get(key) as T | undefined;
    },
    async set(key: string, value: unknown) {
      map.set(key, value);
    },
    async del(key: string) {
      map.delete(key);
    },
    async keys() {
      return Array.from(map.keys());
    },
  };
}

function sampleResponse(): DriverTasksResponse {
  return {
    driver: {
      driver_id: 'drv-1',
      user_id: 'usr-1',
      name: 'Luka Novak',
      email: 'luka@acme.test',
      phone: '+38640111222',
      license_number: 'SI-1234',
      role: 'driver',
    },
    summary: {
      total_loads: 1,
      active_loads: 1,
      completed_loads: 0,
      total_stops: 2,
      completed_stops: 0,
      failed_stops: 0,
      next_load_id: 'load-1',
      next_stop_id: 'stop-1',
    },
    tasks: [
      {
        load_id: 'load-1',
        load_number: 'VCT-100',
        status: 'assigned',
        client_name: 'Mercator',
        tractor_plate: 'LJ-482-KT',
        trailer_plate: 'LJ-991-TR',
        carrier_name: 'Alpe',
        assigned_at: '2026-12-25T07:00:00.000Z',
        dispatched_at: null,
        completed_at: null,
        pod_url: null,
        recent_events: [],
        stops: [
          {
            id: 'stop-1',
            load_id: 'load-1',
            sequence_index: 1,
            stop_type: 'pickup',
            location_name: 'Luka Koper',
            address: 'Vojkovo nabrežje 38',
            eta: '2026-12-25T09:00:00.000Z',
            stage: 'pending',
            raw_status: 'pending',
            contact_name: null,
            contact_phone: null,
            instructions: null,
            driver_note: null,
            failure_reason: null,
            recipient_name: null,
            pod_url: null,
            pod_uploaded_at: null,
            signature_captured: false,
            updated_at: null,
            is_virtual: false,
          },
          {
            id: 'stop-2',
            load_id: 'load-1',
            sequence_index: 2,
            stop_type: 'delivery',
            location_name: 'BTC Ljubljana',
            address: 'Letališka 29',
            eta: '2026-12-25T13:00:00.000Z',
            stage: 'pending',
            raw_status: 'pending',
            contact_name: null,
            contact_phone: null,
            instructions: null,
            driver_note: null,
            failure_reason: null,
            recipient_name: null,
            pod_url: null,
            pod_uploaded_at: null,
            signature_captured: false,
            updated_at: null,
            is_virtual: false,
          },
        ],
      },
    ],
    generated_at: '2026-12-25T08:00:00.000Z',
  };
}

test('offline snapshots and queues stay isolated by company + user and clear cleanly on sign-out', async () => {
  const store = createMemoryStore();
  const scopeA = { companyId: 'co-a', userId: 'usr-a' };
  const scopeB = { companyId: 'co-a', userId: 'usr-b' };

  await saveDriverSnapshot(scopeA, sampleResponse(), store);
  await enqueueDriverStopAction(
    scopeA,
    {
      idempotencyKey: 'key-alpha-001',
      loadId: 'load-1',
      loadNumber: 'VCT-100',
      stopId: 'stop-1',
      stopLabel: 'Luka Koper',
      action: 'arrived',
      clientRecordedAt: '2026-12-25T08:50:00.000Z',
    },
    store,
  );

  assert.ok(await loadDriverSnapshot(scopeA, store));
  assert.equal(await loadDriverSnapshot(scopeB, store), null);
  assert.equal((await listQueuedDriverOps(scopeA, store)).length, 1);
  assert.equal((await listQueuedDriverOps(scopeB, store)).length, 0);

  await clearAllDriverOfflineData(store);
  assert.equal(await loadDriverSnapshot(scopeA, store), null);
  assert.equal((await listQueuedDriverOps(scopeA, store)).length, 0);
});

test('applyOfflineOverlay advances stages optimistically and marks affected stops pending_sync', async () => {
  const store = createMemoryStore();
  const scope = { companyId: 'co-a', userId: 'usr-1' };

  await enqueueDriverStopAction(
    scope,
    {
      idempotencyKey: 'key-pick-001',
      loadId: 'load-1',
      loadNumber: 'VCT-100',
      stopId: 'stop-1',
      stopLabel: 'Luka Koper',
      action: 'picked_up',
      clientRecordedAt: '2026-12-25T09:10:00.000Z',
    },
    store,
  );

  const ops = await listQueuedDriverOps(scope, store);
  const overlaid = applyOfflineOverlay(sampleResponse(), ops);
  assert.ok(overlaid);
  assert.equal(overlaid.tasks[0].status, 'in_transit');
  assert.equal(overlaid.tasks[0].stops[0].stage, 'picked_up');
  assert.equal(overlaid.tasks[0].stops[0].pending_sync, true);
  assert.equal(overlaid.summary.completed_stops, 1);
  assert.equal(overlaid.summary.next_stop_id, 'stop-2');
});

test('flushDriverOfflineQueue drains FIFO, preserves order on network error, and flags permanent 4xx errors', async () => {
  const store = createMemoryStore();
  const scope = { companyId: 'co-a', userId: 'usr-1' };

  await enqueueDriverStopAction(
    scope,
    {
      idempotencyKey: 'key-step-1',
      loadId: 'load-1',
      loadNumber: 'VCT-100',
      stopId: 'stop-1',
      stopLabel: 'Luka Koper',
      action: 'arrived',
      clientRecordedAt: '2026-12-25T08:50:00.000Z',
    },
    store,
  );
  await enqueueDriverPodUpload(
    scope,
    {
      idempotencyKey: 'key-pod-2',
      loadId: 'load-1',
      loadNumber: 'VCT-100',
      stopId: 'stop-2',
      stopLabel: 'BTC Ljubljana',
      file: new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }),
      fileName: 'pod.png',
      recipientName: 'Petra',
      clientRecordedAt: '2026-12-25T13:05:00.000Z',
    },
    store,
  );

  // First attempt: network fails on item 1 -> both stay pending in exact order
  const failingNet: DriverSyncTransport = {
    recordStopAction: async () => {
      throw new TypeError('Failed to fetch');
    },
    uploadPod: async () => {
      throw new Error('Should not be called while prior FIFO op failed');
    },
  };
  const firstRun = await flushDriverOfflineQueue(scope, failingNet, store);
  assert.equal(firstRun.syncedCount, 0);
  assert.equal(firstRun.remaining.length, 2);
  assert.equal(firstRun.remaining[0].status, 'pending');
  assert.equal(firstRun.remaining[0].attempts, 1);

  // Second attempt: item 1 succeeds, item 2 gets permanent 415 -> item 1 removed, item 2 marked failed
  const calls: string[] = [];
  const partialTransport: DriverSyncTransport = {
    recordStopAction: async (_loadId, _stopId, payload) => {
      calls.push(`action:${payload.idempotency_key}`);
      return { ok: true, idempotent_replay: false, event: {} as never, task: sampleResponse().tasks[0] };
    },
    uploadPod: async (_loadId, payload) => {
      calls.push(`pod:${payload.idempotencyKey}`);
      throw new ApiError(415, 'Upload a JPEG, PNG or WebP photo.');
    },
  };
  const secondRun = await flushDriverOfflineQueue(scope, partialTransport, store);
  assert.deepEqual(calls, ['action:key-step-1', 'pod:key-pod-2']);
  assert.equal(secondRun.syncedCount, 1);
  assert.equal(secondRun.failedCount, 1);
  assert.equal(secondRun.remaining.length, 1);
  assert.equal(secondRun.remaining[0].status, 'failed');
  assert.match(secondRun.remaining[0].lastError ?? '', /JPEG, PNG or WebP/);
});
