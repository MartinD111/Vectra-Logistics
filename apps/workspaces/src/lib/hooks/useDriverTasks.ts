'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSocket } from '@vectra/data';
import { useAuth } from '../../context/AuthContext';
import {
  driverApi,
  type DriverFailureReason,
  type DriverStopAction,
  type DriverTasksResponse,
} from '../api/driver.api';
import {
  applyOfflineOverlay,
  createDriverIdempotencyKey,
  enqueueDriverPodUpload,
  enqueueDriverStopAction,
  flushDriverOfflineQueue,
  isRetriableError,
  listQueuedDriverOps,
  loadDriverSnapshot,
  removeQueuedDriverOp,
  saveDriverSnapshot,
  type DriverOfflineScope,
  type QueuedDriverOp,
} from '../driver/offlineQueue';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface DriverActionFeedback {
  tone: 'success' | 'queued' | 'error';
  message: string;
}

export function useDriverTasks() {
  const { user } = useAuth();
  const scope = useMemo<DriverOfflineScope | null>(() => {
    if (!user?.company_id || !user?.id) return null;
    return { companyId: user.company_id, userId: user.id };
  }, [user?.company_id, user?.id]);

  const [rawResponse, setRawResponse] = useState<DriverTasksResponse | null>(null);
  const [queuedOps, setQueuedOps] = useState<QueuedDriverOp[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [isFromCache, setIsFromCache] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [feedback, setFeedback] = useState<DriverActionFeedback | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosInstallHint, setIsIosInstallHint] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);
  const flushingRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const ua = navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (isIos && !standalone) setIsIosInstallHint(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
    };
  }, []);

  const refresh = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!scope) return;
      if (!opts.silent) setIsRefreshing(true);
      setError(null);
      try {
        const fresh = await driverApi.listTasks();
        setRawResponse(fresh);
        setIsFromCache(false);
        setLastSyncedAt(fresh.generated_at);
        await saveDriverSnapshot(scope, fresh);
      } catch (err) {
        const cached = await loadDriverSnapshot(scope);
        if (cached) {
          setRawResponse(cached.response);
          setIsFromCache(true);
          setLastSyncedAt(cached.cachedAt);
        }
        const message = err instanceof Error ? err.message : 'Nalaganje nalog ni uspelo.';
        setError(message);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [scope],
  );

  const syncQueueNow = useCallback(async () => {
    if (!scope || flushingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const current = await listQueuedDriverOps(scope);
    if (current.length === 0) {
      setQueuedOps([]);
      return;
    }

    flushingRef.current = true;
    setIsSyncingQueue(true);
    try {
      const result = await flushDriverOfflineQueue(scope);
      setQueuedOps(result.remaining);
      if (result.syncedCount > 0) {
        await refresh({ silent: true });
        setFeedback({
          tone: result.failedCount > 0 ? 'error' : 'success',
          message:
            result.failedCount > 0
              ? `Sinhronizirano: ${result.syncedCount}. ${result.failedCount} elementov zahteva pregled.`
              : result.syncedCount === 1
                ? '1 lokalna posodobitev je bila uspešno sinhronizirana.'
                : `Sinhroniziranih posodobitev: ${result.syncedCount}.`,
        });
      } else if (result.failedCount > 0) {
        setFeedback({
          tone: 'error',
          message: 'Nekatere shranjene posodobitve je strežnik zavrnil. Preverite čakalno vrsto.',
        });
      }
    } finally {
      flushingRef.current = false;
      setIsSyncingQueue(false);
    }
  }, [refresh, scope]);

  // Initial hydrate from IndexedDB snapshot + queue, then live fetch + drain.
  useEffect(() => {
    if (!scope) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    void (async () => {
      const [cached, ops] = await Promise.all([
        loadDriverSnapshot(scope),
        listQueuedDriverOps(scope),
      ]);
      if (cancelled) return;
      setQueuedOps(ops);
      if (cached) {
        setRawResponse(cached.response);
        setIsFromCache(true);
        setLastSyncedAt(cached.cachedAt);
        setIsLoading(false);
      }
      if (typeof navigator === 'undefined' || navigator.onLine) {
        await refresh({ silent: Boolean(cached) });
        if (!cancelled && ops.length > 0) {
          await syncQueueNow();
        }
      } else {
        setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scope, refresh, syncQueueNow]);

  // Auto-flush queue when browser reconnects or tab becomes visible again.
  useEffect(() => {
    if (!isOffline && scope && queuedOps.some((op) => op.status === 'pending')) {
      void syncQueueNow();
    }
  }, [isOffline, scope, queuedOps, syncQueueNow]);

  useEffect(() => {
    if (typeof document === 'undefined' || !scope) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void syncQueueNow();
        void refresh({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [scope, refresh, syncQueueNow]);

  // Live Socket.IO updates from dispatch or POD confirmations.
  useEffect(() => {
    if (!scope) return;
    const socket = getSocket();
    if (!socket) return;
    const onUpdate = () => {
      void refresh({ silent: true });
    };
    socket.on('driver:task_updated', onUpdate);
    socket.on('pod:delivered', onUpdate);
    return () => {
      socket.off('driver:task_updated', onUpdate);
      socket.off('pod:delivered', onUpdate);
    };
  }, [scope, refresh]);

  const submitStopAction = useCallback(
    async (input: {
      loadId: string;
      loadNumber: string;
      stopId: string;
      stopLabel: string;
      action: DriverStopAction;
      note?: string | null;
      failureReason?: DriverFailureReason | null;
    }): Promise<{ queued: boolean; ok: boolean; error?: string }> => {
      if (!scope) return { queued: false, ok: false, error: 'Seja ni aktivna.' };
      const idempotencyKey = createDriverIdempotencyKey(`stop-${input.action}`);
      const clientRecordedAt = new Date().toISOString();

      const queueLocally = async () => {
        const nextOps = await enqueueDriverStopAction(scope, {
          idempotencyKey,
          loadId: input.loadId,
          loadNumber: input.loadNumber,
          stopId: input.stopId,
          stopLabel: input.stopLabel,
          action: input.action,
          note: input.note ?? null,
          failureReason: input.failureReason ?? null,
          clientRecordedAt,
        });
        setQueuedOps(nextOps);
        setFeedback({
          tone: 'queued',
          message: 'Shranjeno lokalno — samodejni prenos ob vrnitvi signala.',
        });
        return { queued: true, ok: true };
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return queueLocally();
      }

      try {
        await driverApi.recordStopAction(input.loadId, input.stopId, {
          action: input.action,
          idempotency_key: idempotencyKey,
          note: input.note ?? null,
          failure_reason: input.failureReason ?? null,
          client_recorded_at: clientRecordedAt,
        });
        await refresh({ silent: true });
        const labels: Record<DriverStopAction, string> = {
          arrived: 'Prihod na postanek zabeležen.',
          picked_up: 'Prevzem tovora potrjen.',
          delivered: 'Dostava uspešno zaključena.',
          failed: 'Težava je bila prijavljena dispečerju.',
        };
        setFeedback({ tone: 'success', message: labels[input.action] });
        return { queued: false, ok: true };
      } catch (err) {
        if (isRetriableError(err)) {
          return queueLocally();
        }
        const message = err instanceof Error ? err.message : 'Posodobitev postanka ni uspela.';
        setFeedback({ tone: 'error', message });
        return { queued: false, ok: false, error: message };
      }
    },
    [refresh, scope],
  );

  const submitPod = useCallback(
    async (input: {
      loadId: string;
      loadNumber: string;
      stopId: string;
      stopLabel: string;
      file: Blob;
      fileName: string;
      recipientName?: string | null;
      note?: string | null;
      signatureDataUrl?: string | null;
    }): Promise<{ queued: boolean; ok: boolean; error?: string }> => {
      if (!scope) return { queued: false, ok: false, error: 'Seja ni aktivna.' };
      const idempotencyKey = createDriverIdempotencyKey('pod');
      const clientRecordedAt = new Date().toISOString();

      const queueLocally = async () => {
        const nextOps = await enqueueDriverPodUpload(scope, {
          idempotencyKey,
          loadId: input.loadId,
          loadNumber: input.loadNumber,
          stopId: input.stopId,
          stopLabel: input.stopLabel,
          file: input.file,
          fileName: input.fileName,
          recipientName: input.recipientName ?? null,
          note: input.note ?? null,
          signatureDataUrl: input.signatureDataUrl ?? null,
          clientRecordedAt,
        });
        setQueuedOps(nextOps);
        setFeedback({
          tone: 'queued',
          message: 'POD fotografija shranjena lokalno — prenesla se bo takoj ob signalu.',
        });
        return { queued: true, ok: true };
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return queueLocally();
      }

      try {
        await driverApi.uploadPod(input.loadId, {
          file: input.file,
          fileName: input.fileName,
          stopId: input.stopId,
          idempotencyKey,
          recipientName: input.recipientName ?? null,
          note: input.note ?? null,
          signatureDataUrl: input.signatureDataUrl ?? null,
          clientRecordedAt,
        });
        await refresh({ silent: true });
        setFeedback({ tone: 'success', message: 'POD uspešno naložen in dostava potrjena.' });
        return { queued: false, ok: true };
      } catch (err) {
        if (isRetriableError(err)) {
          return queueLocally();
        }
        const message = err instanceof Error ? err.message : 'Prenos POD fotografije ni uspel.';
        setFeedback({ tone: 'error', message });
        return { queued: false, ok: false, error: message };
      }
    },
    [refresh, scope],
  );

  const discardQueuedOp = useCallback(
    async (opId: string) => {
      if (!scope) return;
      const remaining = await removeQueuedDriverOp(scope, opId);
      setQueuedOps(remaining);
    },
    [scope],
  );

  const promptInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      setInstallDismissed(true);
    }
  }, [installPrompt]);

  const data = useMemo(
    () => applyOfflineOverlay(rawResponse, queuedOps),
    [rawResponse, queuedOps],
  );

  return {
    data,
    isLoading,
    isRefreshing,
    isSyncingQueue,
    isFromCache,
    lastSyncedAt,
    error,
    isOffline,
    queuedOps,
    feedback,
    clearFeedback: () => setFeedback(null),
    refresh,
    syncQueueNow,
    submitStopAction,
    submitPod,
    discardQueuedOp,
    canInstallPwa: Boolean(installPrompt) && !installDismissed,
    isIosInstallHint: isIosInstallHint && !installDismissed,
    dismissInstallHint: () => setInstallDismissed(true),
    promptInstallPwa,
  };
}
