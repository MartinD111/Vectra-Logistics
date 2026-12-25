import { del, get, keys, set } from 'idb-keyval';
import { ApiError } from '../api/client';
import {
  driverApi,
  type DriverFailureReason,
  type DriverStopAction,
  type DriverStopStage,
  type DriverTasksResponse,
  type DriverTaskView,
} from '../api/driver.api';

export interface DriverOfflineScope {
  companyId: string;
  userId: string;
}

export interface QueuedStopActionOp {
  id: string;
  kind: 'stop_action';
  idempotencyKey: string;
  loadId: string;
  loadNumber: string;
  stopId: string;
  stopLabel: string;
  action: DriverStopAction;
  note?: string | null;
  failureReason?: DriverFailureReason | null;
  clientRecordedAt: string;
  createdAt: string;
  attempts: number;
  status: 'pending' | 'syncing' | 'failed';
  lastError: string | null;
}

export interface QueuedPodUploadOp {
  id: string;
  kind: 'pod_upload';
  idempotencyKey: string;
  loadId: string;
  loadNumber: string;
  stopId: string;
  stopLabel: string;
  fileBytes: Uint8Array;
  fileName: string;
  fileType: string;
  recipientName?: string | null;
  note?: string | null;
  signatureDataUrl?: string | null;
  clientRecordedAt: string;
  createdAt: string;
  attempts: number;
  status: 'pending' | 'syncing' | 'failed';
  lastError: string | null;
}

export type QueuedDriverOp = QueuedStopActionOp | QueuedPodUploadOp;

export interface DriverCachedSnapshot {
  response: DriverTasksResponse;
  cachedAt: string;
}

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<unknown[]>;
}

const idbStore: KeyValueStore = {
  get: <T>(key: string) => get<T>(key),
  set: (key: string, value: unknown) => set(key, value),
  del: (key: string) => del(key),
  keys: () => keys(),
};

export interface DriverSyncTransport {
  recordStopAction: typeof driverApi.recordStopAction;
  uploadPod: typeof driverApi.uploadPod;
}

const KEY_PREFIX = 'vectra:driver:';

export function queueKey(scope: DriverOfflineScope): string {
  return `${KEY_PREFIX}queue:${scope.companyId}:${scope.userId}`;
}

export function snapshotKey(scope: DriverOfflineScope): string {
  return `${KEY_PREFIX}snapshot:${scope.companyId}:${scope.userId}`;
}

export function createDriverIdempotencyKey(prefix: string): string {
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${rand}`.replace(/[^A-Za-z0-9_.:-]/g, '-').slice(0, 120);
}

export function isRetriableError(error: unknown): boolean {
  if (error instanceof ApiError) {
    // 5xx or 408/429 are transient; 400/403/404/409/413/415 are permanent.
    return error.status >= 500 || error.status === 408 || error.status === 429;
  }
  // Network/offline TypeError or AbortError — retriable once signal returns.
  return true;
}

export async function loadDriverSnapshot(
  scope: DriverOfflineScope,
  store: KeyValueStore = idbStore,
): Promise<DriverCachedSnapshot | null> {
  try {
    const value = await store.get<DriverCachedSnapshot>(snapshotKey(scope));
    return value ?? null;
  } catch {
    return null;
  }
}

export async function saveDriverSnapshot(
  scope: DriverOfflineScope,
  response: DriverTasksResponse,
  store: KeyValueStore = idbStore,
): Promise<DriverCachedSnapshot> {
  const snap: DriverCachedSnapshot = { response, cachedAt: new Date().toISOString() };
  try {
    await store.set(snapshotKey(scope), snap);
  } catch {
    // Best effort: IndexedDB may be disabled in restricted private browsing.
  }
  return snap;
}

export async function listQueuedDriverOps(
  scope: DriverOfflineScope,
  store: KeyValueStore = idbStore,
): Promise<QueuedDriverOp[]> {
  try {
    const items = await store.get<QueuedDriverOp[]>(queueKey(scope));
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

async function persistQueue(
  scope: DriverOfflineScope,
  ops: QueuedDriverOp[],
  store: KeyValueStore,
): Promise<QueuedDriverOp[]> {
  await store.set(queueKey(scope), ops);
  return ops;
}

export async function enqueueDriverStopAction(
  scope: DriverOfflineScope,
  input: Omit<QueuedStopActionOp, 'id' | 'kind' | 'createdAt' | 'attempts' | 'status' | 'lastError'>,
  store: KeyValueStore = idbStore,
): Promise<QueuedDriverOp[]> {
  const current = await listQueuedDriverOps(scope, store);
  if (current.some((op) => op.idempotencyKey === input.idempotencyKey)) return current;
  const op: QueuedStopActionOp = {
    ...input,
    id: input.idempotencyKey,
    kind: 'stop_action',
    createdAt: new Date().toISOString(),
    attempts: 0,
    status: 'pending',
    lastError: null,
  };
  return persistQueue(scope, [...current, op], store);
}

export async function enqueueDriverPodUpload(
  scope: DriverOfflineScope,
  input: {
    idempotencyKey: string;
    loadId: string;
    loadNumber: string;
    stopId: string;
    stopLabel: string;
    file: Blob;
    fileName: string;
    recipientName?: string | null;
    note?: string | null;
    signatureDataUrl?: string | null;
    clientRecordedAt: string;
  },
  store: KeyValueStore = idbStore,
): Promise<QueuedDriverOp[]> {
  const current = await listQueuedDriverOps(scope, store);
  if (current.some((op) => op.idempotencyKey === input.idempotencyKey)) return current;
  const buffer = await input.file.arrayBuffer();
  const op: QueuedPodUploadOp = {
    id: input.idempotencyKey,
    kind: 'pod_upload',
    idempotencyKey: input.idempotencyKey,
    loadId: input.loadId,
    loadNumber: input.loadNumber,
    stopId: input.stopId,
    stopLabel: input.stopLabel,
    fileBytes: new Uint8Array(buffer),
    fileName: input.fileName || 'pod.jpg',
    fileType: input.file.type || 'image/jpeg',
    recipientName: input.recipientName ?? null,
    note: input.note ?? null,
    signatureDataUrl: input.signatureDataUrl ?? null,
    clientRecordedAt: input.clientRecordedAt,
    createdAt: new Date().toISOString(),
    attempts: 0,
    status: 'pending',
    lastError: null,
  };
  return persistQueue(scope, [...current, op], store);
}

export async function removeQueuedDriverOp(
  scope: DriverOfflineScope,
  opId: string,
  store: KeyValueStore = idbStore,
): Promise<QueuedDriverOp[]> {
  const current = await listQueuedDriverOps(scope, store);
  return persistQueue(
    scope,
    current.filter((op) => op.id !== opId),
    store,
  );
}

export async function clearAllDriverOfflineData(store: KeyValueStore = idbStore): Promise<void> {
  try {
    const allKeys = await store.keys();
    await Promise.all(
      allKeys
        .filter((key): key is string => typeof key === 'string' && key.startsWith(KEY_PREFIX))
        .map((key) => store.del(key)),
    );
  } catch {
    // Best-effort cleanup during logout.
  }
}

export interface FlushQueueSummary {
  syncedCount: number;
  failedCount: number;
  remaining: QueuedDriverOp[];
}

export async function flushDriverOfflineQueue(
  scope: DriverOfflineScope,
  transport: DriverSyncTransport = driverApi,
  store: KeyValueStore = idbStore,
): Promise<FlushQueueSummary> {
  const queue = await listQueuedDriverOps(scope, store);
  if (queue.length === 0) return { syncedCount: 0, failedCount: 0, remaining: [] };

  let syncedCount = 0;
  let failedCount = 0;
  const remaining: QueuedDriverOp[] = [];
  let stopDraining = false;

  for (const op of queue) {
    // Keep already-failed ops in the drawer until user explicitly retries or discards.
    if (stopDraining) {
      remaining.push(op);
      continue;
    }

    try {
      if (op.kind === 'stop_action') {
        await transport.recordStopAction(op.loadId, op.stopId, {
          action: op.action,
          idempotency_key: op.idempotencyKey,
          note: op.note ?? null,
          failure_reason: op.failureReason ?? null,
          client_recorded_at: op.clientRecordedAt,
        });
      } else {
        const blob = new Blob([new Uint8Array(op.fileBytes)], { type: op.fileType || 'image/jpeg' });
        await transport.uploadPod(op.loadId, {
          file: blob,
          fileName: op.fileName,
          stopId: op.stopId,
          idempotencyKey: op.idempotencyKey,
          recipientName: op.recipientName ?? null,
          note: op.note ?? null,
          signatureDataUrl: op.signatureDataUrl ?? null,
          clientRecordedAt: op.clientRecordedAt,
        });
      }
      syncedCount += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Napaka pri sinhronizaciji';
      if (isRetriableError(error)) {
        remaining.push({
          ...op,
          attempts: op.attempts + 1,
          status: 'pending',
          lastError: message,
        });
        // Preserve FIFO ordering once network drops again.
        stopDraining = true;
      } else {
        failedCount += 1;
        remaining.push({
          ...op,
          attempts: op.attempts + 1,
          status: 'failed',
          lastError: message,
        });
      }
    }
  }

  await persistQueue(scope, remaining, store);
  return { syncedCount, failedCount, remaining };
}

function stageForQueuedAction(action: DriverStopAction): DriverStopStage {
  switch (action) {
    case 'arrived':
      return 'arrived';
    case 'picked_up':
      return 'picked_up';
    case 'delivered':
      return 'delivered';
    case 'failed':
      return 'failed';
  }
}

/**
 * Pure projection applying queued offline stop actions & POD uploads on top of
 * the latest server/cached snapshot so the driver sees instant confirmation
 * with an honest "pending_sync" indicator until the server acknowledges.
 */
export function applyOfflineOverlay(
  response: DriverTasksResponse | null,
  queuedOps: readonly QueuedDriverOp[],
): DriverTasksResponse | null {
  if (!response) return null;
  if (queuedOps.length === 0) return response;

  const tasks: DriverTaskView[] = response.tasks.map((task) => {
    const opsForLoad = queuedOps.filter((op) => op.loadId === task.load_id);
    if (opsForLoad.length === 0) return task;

    const stops = task.stops.map((stop) => {
      const stopOps = opsForLoad.filter((op) => op.stopId === stop.id);
      if (stopOps.length === 0) return stop;

      let next = { ...stop, pending_sync: true };
      for (const op of stopOps) {
        if (op.kind === 'stop_action') {
          next = {
            ...next,
            stage: stageForQueuedAction(op.action),
            driver_note: op.note ?? next.driver_note,
            failure_reason: op.action === 'failed' ? (op.failureReason ?? 'other') : null,
            updated_at: op.clientRecordedAt,
          };
        } else {
          next = {
            ...next,
            stage: 'delivered',
            recipient_name: op.recipientName ?? next.recipient_name,
            driver_note: op.note ?? next.driver_note,
            signature_captured: Boolean(op.signatureDataUrl) || next.signature_captured,
            pod_uploaded_at: op.clientRecordedAt,
            updated_at: op.clientRecordedAt,
          };
        }
      }
      return next;
    });

    const allDone = stops.every((s) => s.stage === 'picked_up' || s.stage === 'delivered');
    const anyActive = stops.some((s) => s.stage === 'arrived' || s.stage === 'picked_up');
    const status = allDone ? 'delivered' : anyActive && task.status === 'assigned' ? 'in_transit' : task.status;
    return { ...task, status, stops };
  });

  let activeLoads = 0;
  let completedLoads = 0;
  let totalStops = 0;
  let completedStops = 0;
  let failedStops = 0;
  let nextLoadId: string | null = null;
  let nextStopId: string | null = null;

  for (const task of tasks) {
    if (task.status === 'delivered' || task.status === 'completed') completedLoads += 1;
    else activeLoads += 1;

    for (const stop of task.stops) {
      totalStops += 1;
      if (stop.stage === 'picked_up' || stop.stage === 'delivered') completedStops += 1;
      else if (stop.stage === 'failed') failedStops += 1;
      if (!nextStopId && stop.stage !== 'picked_up' && stop.stage !== 'delivered' && stop.stage !== 'failed') {
        nextLoadId = task.load_id;
        nextStopId = stop.id;
      }
    }
  }

  return {
    ...response,
    tasks,
    summary: {
      total_loads: tasks.length,
      active_loads: activeLoads,
      completed_loads: completedLoads,
      total_stops: totalStops,
      completed_stops: completedStops,
      failed_stops: failedStops,
      next_load_id: nextLoadId,
      next_stop_id: nextStopId,
    },
  };
}
