'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  CloudOff,
  Download,
  ExternalLink,
  FileCheck2,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Package,
  PackageCheck,
  Phone,
  RefreshCw,
  Truck,
  X,
} from 'lucide-react';
import type {
  DriverFailureReason,
  DriverStopAction,
  DriverStopStage,
  DriverStopType,
  DriverStopView,
  DriverTaskView,
} from '../../lib/api/driver.api';
import { useDriverTasks } from '../../lib/hooks/useDriverTasks';
import { DriverIssueSheet, FAILURE_REASON_OPTIONS } from './DriverIssueSheet';
import { DriverPodSheet } from './DriverPodSheet';
import { DriverQueueSheet } from './DriverQueueSheet';

const API_BASE =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) || 'http://localhost:8080';

export interface DriverCockpitProps {
  slug: string;
}

type TimelineFilter = 'active' | 'done' | 'all';

interface FlattenedStop {
  task: DriverTaskView;
  stop: DriverStopView;
  indexInLoad: number;
  totalInLoad: number;
}

export function stopTypeLabel(type: DriverStopType): string {
  switch (type) {
    case 'pickup':
      return 'Prevzem';
    case 'delivery':
      return 'Dostava';
    case 'relay':
      return 'Preklad';
  }
}

export function stopStageMeta(stage: DriverStopStage): {
  label: string;
  tone: 'pending' | 'arrived' | 'done' | 'failed';
} {
  switch (stage) {
    case 'pending':
      return { label: 'Čaka', tone: 'pending' };
    case 'arrived':
      return { label: 'Na lokaciji', tone: 'arrived' };
    case 'picked_up':
      return { label: 'Prevzeto', tone: 'done' };
    case 'delivered':
      return { label: 'Dostavljeno', tone: 'done' };
    case 'failed':
      return { label: 'Težava', tone: 'failed' };
  }
}

export function primaryActionForStop(stop: DriverStopView): {
  kind: 'action' | 'pod' | 'done';
  action?: DriverStopAction;
  label: string;
} {
  if (stop.stage === 'delivered' || stop.stage === 'picked_up') {
    return { kind: 'done', label: stop.stage === 'picked_up' ? 'Prevzem zaključen' : 'Dostava zaključena' };
  }
  if (stop.stage === 'pending' || stop.stage === 'failed') {
    return {
      kind: 'action',
      action: 'arrived',
      label: stop.stage === 'failed' ? 'Poskusi znova — potrdi prihod' : 'Potrdi prihod',
    };
  }
  // stage === 'arrived'
  if (stop.stop_type === 'pickup') {
    return { kind: 'action', action: 'picked_up', label: 'Potrdi prevzem tovora' };
  }
  return { kind: 'pod', label: 'Zajemi POD in zaključi dostavo' };
}

function failureReasonLabel(reason: DriverFailureReason | null): string | null {
  if (!reason) return null;
  return FAILURE_REASON_OPTIONS.find((opt) => opt.value === reason)?.label ?? reason;
}

function formatClock(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' });
}

function pluralSl(count: number, one: string, two: string, few: string, many: string): string {
  const mod100 = Math.abs(count) % 100;
  if (mod100 === 1) return one;
  if (mod100 === 2) return two;
  if (mod100 === 3 || mod100 === 4) return few;
  return many;
}

function formatTodayDate(): string {
  try {
    const raw = new Date().toLocaleDateString('sl-SI', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Danes';
  } catch {
    return 'Danes';
  }
}

function mapsHrefFor(stop: DriverStopView): string {
  const query = [stop.address, stop.location_name].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function fullAssetUrl(url: string): string {
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return `${API_BASE.replace(/\/$/, '')}${url.startsWith('/') ? url : `/${url}`}`;
}

export function DriverCockpit({ slug: _slug }: DriverCockpitProps) {
  const {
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
    clearFeedback,
    refresh,
    syncQueueNow,
    submitStopAction,
    submitPod,
    discardQueuedOp,
    canInstallPwa,
    isIosInstallHint,
    dismissInstallHint,
    promptInstallPwa,
  } = useDriverTasks();

  const [filter, setFilter] = useState<TimelineFilter>('active');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [busyStopKey, setBusyStopKey] = useState<string | null>(null);
  const [podTarget, setPodTarget] = useState<FlattenedStop | null>(null);
  const [issueTarget, setIssueTarget] = useState<FlattenedStop | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [previewPod, setPreviewPod] = useState<{ url: string; label: string; recipient: string | null } | null>(null);

  // Auto-dismiss transient success toast after 4.5s.
  useEffect(() => {
    if (!feedback || feedback.tone === 'error') return;
    const timer = window.setTimeout(() => clearFeedback(), 4500);
    return () => window.clearTimeout(timer);
  }, [feedback, clearFeedback]);

  useEffect(() => {
    if (!previewPod) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewPod(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewPod]);

  const flattenedStops = useMemo<FlattenedStop[]>(() => {
    if (!data) return [];
    const list: FlattenedStop[] = [];
    for (const task of data.tasks) {
      task.stops.forEach((stop, idx) => {
        list.push({
          task,
          stop,
          indexInLoad: idx + 1,
          totalInLoad: task.stops.length,
        });
      });
    }
    return list;
  }, [data]);

  const defaultNextEntry = useMemo<FlattenedStop | null>(() => {
    if (flattenedStops.length === 0) return null;
    if (data?.summary.next_load_id && data?.summary.next_stop_id) {
      const exact = flattenedStops.find(
        (entry) =>
          entry.task.load_id === data.summary.next_load_id &&
          entry.stop.id === data.summary.next_stop_id,
      );
      if (exact) return exact;
    }
    return (
      flattenedStops.find(
        (entry) => entry.stop.stage !== 'delivered' && entry.stop.stage !== 'picked_up',
      ) ?? flattenedStops[0]
    );
  }, [flattenedStops, data?.summary.next_load_id, data?.summary.next_stop_id]);

  const activeEntry = useMemo<FlattenedStop | null>(() => {
    if (!selectedKey) return defaultNextEntry;
    return (
      flattenedStops.find((entry) => `${entry.task.load_id}:${entry.stop.id}` === selectedKey) ??
      defaultNextEntry
    );
  }, [selectedKey, flattenedStops, defaultNextEntry]);

  const isInspectingOtherStop =
    Boolean(selectedKey) &&
    Boolean(defaultNextEntry) &&
    selectedKey !== `${defaultNextEntry?.task.load_id}:${defaultNextEntry?.stop.id}`;

  const activeStopsCount = flattenedStops.filter(
    (entry) => entry.stop.stage !== 'delivered' && entry.stop.stage !== 'picked_up',
  ).length;
  const doneStopsCount = flattenedStops.length - activeStopsCount;

  const visibleStops = useMemo(() => {
    if (filter === 'all') return flattenedStops;
    if (filter === 'done') {
      return flattenedStops.filter(
        (entry) => entry.stop.stage === 'delivered' || entry.stop.stage === 'picked_up',
      );
    }
    return flattenedStops.filter(
      (entry) => entry.stop.stage !== 'delivered' && entry.stop.stage !== 'picked_up',
    );
  }, [flattenedStops, filter]);

  const vehiclePlates = useMemo(() => {
    const firstWithPlate = data?.tasks.find((task) => task.tractor_plate || task.trailer_plate);
    if (!firstWithPlate) return null;
    return [firstWithPlate.tractor_plate, firstWithPlate.trailer_plate].filter(Boolean).join(' · ');
  }, [data?.tasks]);

  const failedQueueCount = queuedOps.filter((op) => op.status === 'failed').length;
  const syncState: 'online' | 'offline' | 'queued' | 'failed' = failedQueueCount > 0
    ? 'failed'
    : isOffline
      ? 'offline'
      : queuedOps.length > 0
        ? 'queued'
        : 'online';

  const progressPct =
    data && data.summary.total_stops > 0
      ? Math.round((data.summary.completed_stops / data.summary.total_stops) * 100)
      : 0;

  const runStopAction = async (entry: FlattenedStop, action: DriverStopAction) => {
    const key = `${entry.task.load_id}:${entry.stop.id}`;
    setBusyStopKey(key);
    try {
      await submitStopAction({
        loadId: entry.task.load_id,
        loadNumber: entry.task.load_number,
        stopId: entry.stop.id,
        stopLabel: entry.stop.location_name,
        action,
      });
    } finally {
      setBusyStopKey(null);
    }
  };

  const handlePrimaryCta = (entry: FlattenedStop) => {
    const cta = primaryActionForStop(entry.stop);
    if (cta.kind === 'pod') {
      setPodTarget(entry);
    } else if (cta.kind === 'action' && cta.action) {
      void runStopAction(entry, cta.action);
    }
  };

  const selectTimelineEntry = (entry: FlattenedStop) => {
    setSelectedKey(`${entry.task.load_id}:${entry.stop.id}`);
    const spotlight = document.getElementById('driver-spotlight-card');
    if (spotlight) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      spotlight.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
  };

  return (
    <div data-ws="delivery" className="drv-root">
      <div className="drv-container">
        {/* Top Command Header */}
        <header className="drv-header">
          <div className="min-w-0">
            <p className="drv-eyebrow">Vectra Voznik</p>
            <h1 className="drv-title">Moje današnje naloge</h1>
            <div className="drv-meta-row">
              <span>{formatTodayDate()}</span>
              {data?.driver.name ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-vx-ink">{data.driver.name}</span>
                </>
              ) : null}
              {vehiclePlates ? (
                <span className="drv-plate-chip">
                  <Truck className="h-3.5 w-3.5 text-vx-accent" aria-hidden="true" />
                  {vehiclePlates}
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            aria-label="Osveži naloge"
            onClick={() => void refresh()}
            disabled={isRefreshing || isOffline}
            className="drv-icon-btn"
          >
            <RefreshCw
              className={`h-5 w-5 ${isRefreshing ? 'animate-spin text-vx-accent' : ''}`}
              aria-hidden="true"
            />
          </button>
        </header>

        {/* Live Connectivity + Day Progress Strip */}
        <div className="drv-status-strip">
          <section
            aria-label="Stanje povezave in sinhronizacije"
            className="drv-sync-bar"
            data-state={syncState}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="drv-sync-dot" aria-hidden="true" />
              <div className="min-w-0">
                {syncState === 'failed' ? (
                  <p className="font-semibold text-vx-risk-r-fg">
                    {failedQueueCount === 1
                      ? '1 shranjena posodobitev zahteva pregled'
                      : `${failedQueueCount} shranjenih posodobitev zahteva pregled`}
                  </p>
                ) : syncState === 'offline' ? (
                  <p className="flex items-center gap-1.5 font-semibold text-vx-risk-a-fg">
                    <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Brez povezave · Shranjujem lokalno
                      {queuedOps.length > 0 ? ` (${queuedOps.length} v vrsti)` : ''}
                    </span>
                  </p>
                ) : syncState === 'queued' ? (
                  <p className="font-semibold text-vx-ink">
                    {isSyncingQueue
                      ? 'Sinhroniziram lokalne posodobitve…'
                      : `${queuedOps.length} ${pluralSl(queuedOps.length, 'posodobitev čaka', 'posodobitvi čakata', 'posodobitve čakajo', 'posodobitev čaka')} na prenos`}
                  </p>
                ) : (
                  <div>
                    <p className="font-semibold text-vx-ink">
                      Povezano
                      {lastSyncedAt ? ` · Osveženo ob ${formatClock(lastSyncedAt)}` : ''}
                      {isFromCache ? ' (predpomnilnik)' : ''}
                    </p>
                    <p className="hidden text-xs text-vx-ink-2 lg:block">
                      Vse spremembe in POD posnetki se sinhronizirajo sproti ali ob vrnitvi signala.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {queuedOps.length > 0 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQueueOpen(true)}
                  className="vx-touch inline-flex min-h-[40px] items-center rounded-vx-sm border border-vx-line-strong bg-vx-surface px-3 text-xs font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                >
                  Vrsta ({queuedOps.length})
                </button>
                {!isOffline ? (
                  <button
                    type="button"
                    disabled={isSyncingQueue}
                    onClick={() => void syncQueueNow()}
                    className="vx-touch inline-flex min-h-[40px] items-center gap-1.5 rounded-vx-sm bg-vx-accent px-3 text-xs font-semibold text-vx-accent-fg hover:brightness-95 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                  >
                    {isSyncingQueue ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Sinhroniziraj
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>

          {!isLoading && data && flattenedStops.length > 0 ? (
            <section aria-label="Napredek dneva" className="drv-progress-card">
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-semibold tabular-nums tracking-tight text-vx-ink">
                    {data.summary.completed_stops} / {data.summary.total_stops}
                  </span>
                  <span className="text-xs font-medium text-vx-ink-2">opravljenih postankov</span>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-vx-accent">
                  {progressPct} %
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Odstotek opravljenih postankov"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="drv-progress-track"
              >
                <div className="drv-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-vx-ink-2">
                <span>
                  Aktivnih nalog: <strong className="font-semibold tabular-nums text-vx-ink">{data.summary.active_loads}</strong>
                </span>
                {data.summary.failed_stops > 0 ? (
                  <span className="font-semibold text-vx-risk-r-fg">
                    Težave na postankih: {data.summary.failed_stops}
                  </span>
                ) : data.summary.completed_stops === data.summary.total_stops ? (
                  <span className="font-semibold text-vx-st-delivered-fg">Vsi današnji postanki opravljeni</span>
                ) : (
                  <span>
                    Preostalo: <strong className="font-semibold tabular-nums text-vx-ink">{activeStopsCount}</strong>
                  </span>
                )}
              </div>
            </section>
          ) : null}
        </div>

        {/* Optional Install PWA Strip (only when browser supports install or iOS Safari non-standalone) */}
        {canInstallPwa || isIosInstallHint ? (
          <div className="flex items-center justify-between gap-3 rounded-vx-lg border border-vx-line bg-vx-surface px-4 py-3 shadow-vx-1">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-vx-md bg-vx-accent-soft text-vx-accent">
                <Download className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-vx-ink">Namesti Vectra Voznik na telefon</p>
                <p className="text-[11px] text-vx-ink-2">
                  {canInstallPwa
                    ? 'Hiter dostop z začetnega zaslona in zanesljivo delovanje brez signala.'
                    : 'V Safariju tapnite Deli → Dodaj na začetni zaslon.'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {canInstallPwa ? (
                <button
                  type="button"
                  onClick={() => void promptInstallPwa()}
                  className="vx-touch inline-flex min-h-[38px] items-center rounded-vx-sm bg-vx-accent px-3 text-xs font-semibold text-vx-accent-fg"
                >
                  Namesti
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Skrij predlog za namestitev"
                onClick={dismissInstallHint}
                className="vx-touch grid h-9 w-9 place-items-center rounded-vx-sm text-vx-ink-2 hover:bg-vx-surface-2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Non-blocking Error Banner (keeps cached offline data visible underneath) */}
        {error && !isOffline ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-vx-lg border border-vx-line bg-vx-risk-r-bg px-4 py-3 text-sm text-vx-risk-r-fg"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="vx-touch inline-flex min-h-[38px] items-center rounded-vx-sm border border-current px-3 text-xs font-semibold"
            >
              Poskusi ponovno
            </button>
          </div>
        ) : null}

        {/* Loading Skeletons (exact layout geometry -> zero CLS) */}
        {isLoading ? (
          <div aria-busy="true" aria-label="Nalaganje voznikovih nalog" className="space-y-4">
            <div className="h-20 animate-pulse rounded-vx-lg bg-vx-surface-2" />
            <div className="h-64 animate-pulse rounded-vx-xl bg-vx-surface-2" />
            <div className="h-24 animate-pulse rounded-vx-lg bg-vx-surface-2" />
          </div>
        ) : !data || flattenedStops.length === 0 ? (
          /* Truthful Empty State */
          <section className="rounded-vx-xl border border-vx-line bg-vx-surface px-6 py-12 text-center shadow-vx-1">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-vx-xl bg-vx-accent-soft text-vx-accent">
              <Package className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg font-semibold tracking-tight text-vx-ink">
              Trenutno nimate dodeljenih nalog
            </h2>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-vx-ink-2">
              Ko vam dispečer dodeli prevoz na vaš voznikov profil
              {data?.driver.email ? ` (${data.driver.email})` : ''}, se bodo postanki in POD zajem samodejno pojavili tukaj.
            </p>
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={isRefreshing || isOffline}
                className="drv-btn-secondary"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                Osveži seznam nalog
              </button>
            </div>
          </section>
        ) : (
          <div className="drv-main-grid">
            {/* Hero Spotlight: Active / Next Stop */}
            {activeEntry ? (
              <section
                id="driver-spotlight-card"
                aria-labelledby="driver-spotlight-heading"
                className="drv-hero-card drv-spotlight-col"
                data-stage={activeEntry.stop.stage}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2
                      id="driver-spotlight-heading"
                      className="text-xs font-semibold uppercase tracking-[0.09em] text-vx-ink-2"
                    >
                      {isInspectingOtherStop ? 'Izbrani postanek' : 'Naslednji postanek'}
                    </h2>
                    <span className="font-mono text-xs font-semibold text-vx-ink-2 tabular-nums">
                      · {activeEntry.indexInLoad}/{activeEntry.totalInLoad}
                    </span>
                  </div>

                  {isInspectingOtherStop ? (
                    <button
                      type="button"
                      onClick={() => setSelectedKey(null)}
                      className="text-xs font-semibold text-vx-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                    >
                      Nazaj na aktivni
                    </button>
                  ) : null}
                </div>

                {/* Type + Stage + Offline Pending Badges */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="drv-pill" data-tone={activeEntry.stop.stop_type}>
                    {stopTypeLabel(activeEntry.stop.stop_type)}
                  </span>
                  <span
                    className="drv-pill"
                    data-tone={stopStageMeta(activeEntry.stop.stage).tone}
                  >
                    {stopStageMeta(activeEntry.stop.stage).label}
                  </span>
                  {activeEntry.stop.pending_sync ? (
                    <span className="drv-pill" data-tone="queued">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Čaka sinhronizacijo
                    </span>
                  ) : null}
                  {activeEntry.stop.eta ? (
                    <span className="ml-auto inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-vx-ink-2">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      ETA {formatClock(activeEntry.stop.eta)}
                    </span>
                  ) : null}
                </div>

                {/* Location & Load Info */}
                <div>
                  <h3 className="drv-stop-title">{activeEntry.stop.location_name}</h3>
                  {activeEntry.stop.address ? (
                    <p className="drv-stop-address flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-vx-ink-3" aria-hidden="true" />
                      <span>{activeEntry.stop.address}</span>
                    </p>
                  ) : null}
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-vx-ink-2">
                    <span className="font-mono font-semibold text-vx-ink">
                      {activeEntry.task.load_number}
                    </span>
                    {activeEntry.task.client_name ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{activeEntry.task.client_name}</span>
                      </>
                    ) : null}
                  </p>
                </div>

                {/* Ramp / Gate Instructions */}
                {activeEntry.stop.instructions ? (
                  <div className="drv-instructions">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-vx-accent" aria-hidden="true" />
                    <span>{activeEntry.stop.instructions}</span>
                  </div>
                ) : null}

                {/* Failure Reason Callout (if previously failed) */}
                {activeEntry.stop.stage === 'failed' ? (
                  <div className="rounded-vx-md border border-vx-line bg-vx-risk-r-bg px-3 py-2.5 text-xs text-vx-risk-r-fg">
                    <p className="font-semibold">
                      Prijavljena težava: {failureReasonLabel(activeEntry.stop.failure_reason) ?? 'Neuspela dostava'}
                    </p>
                    {activeEntry.stop.driver_note ? (
                      <p className="mt-0.5 opacity-90">{activeEntry.stop.driver_note}</p>
                    ) : null}
                  </div>
                ) : null}

                {/* Cab Utility Row: Navigation + Contact Call */}
                <div
                  className={`grid gap-2.5 ${
                    activeEntry.stop.contact_phone ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  <a
                    href={mapsHrefFor(activeEntry.stop)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="drv-btn-secondary"
                  >
                    <Navigation className="h-4 w-4 text-vx-accent" aria-hidden="true" />
                    <span>Navigacija</span>
                    <ExternalLink className="h-3.5 w-3.5 text-vx-ink-3" aria-hidden="true" />
                  </a>
                  {activeEntry.stop.contact_phone ? (
                    <a
                      href={`tel:${activeEntry.stop.contact_phone.replace(/\s+/g, '')}`}
                      className="drv-btn-secondary"
                    >
                      <Phone className="h-4 w-4 text-vx-accent" aria-hidden="true" />
                      <span className="truncate">
                        {activeEntry.stop.contact_name || 'Pokliči kontakt'}
                      </span>
                    </a>
                  ) : null}
                </div>

                {/* Primary Single-Thumb CTA */}
                {(() => {
                  const cta = primaryActionForStop(activeEntry.stop);
                  const stopKey = `${activeEntry.task.load_id}:${activeEntry.stop.id}`;
                  const isBusy = busyStopKey === stopKey;

                  if (cta.kind === 'done') {
                    return (
                      <div className="space-y-3 rounded-vx-lg border border-vx-line bg-vx-st-delivered-bg p-3.5 text-vx-st-delivered-fg">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-semibold text-sm">
                            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                            <span>{cta.label}</span>
                          </div>
                          {activeEntry.stop.updated_at ? (
                            <span className="font-mono text-xs tabular-nums">
                              {formatClock(activeEntry.stop.updated_at)}
                            </span>
                          ) : null}
                        </div>
                        {activeEntry.stop.recipient_name ? (
                          <p className="text-xs">
                            Prejemnik: <strong>{activeEntry.stop.recipient_name}</strong>
                            {activeEntry.stop.signature_captured ? ' · Digitalni podpis zabeležen' : ''}
                          </p>
                        ) : null}
                        {activeEntry.stop.pod_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPod({
                                url: fullAssetUrl(activeEntry.stop.pod_url!),
                                label: `${activeEntry.task.load_number} · ${activeEntry.stop.location_name}`,
                                recipient: activeEntry.stop.recipient_name,
                              })
                            }
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-vx-md border border-current/25 bg-vx-surface px-3 text-xs font-semibold text-vx-ink hover:bg-vx-surface-2"
                          >
                            <FileCheck2 className="h-4 w-4 text-vx-st-delivered-fg" aria-hidden="true" />
                            Prikaži naloženo POD fotografijo
                          </button>
                        ) : activeEntry.stop.stop_type !== 'pickup' ? (
                          <button
                            type="button"
                            onClick={() => setPodTarget(activeEntry)}
                            className="drv-btn-secondary w-full"
                          >
                            <Camera className="h-4 w-4 text-vx-accent" aria-hidden="true" />
                            Dodaj POD fotografijo
                          </button>
                        ) : null}
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handlePrimaryCta(activeEntry)}
                        className="drv-btn-primary"
                      >
                        {isBusy ? (
                          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                        ) : cta.kind === 'pod' ? (
                          <Camera className="h-5 w-5" aria-hidden="true" />
                        ) : cta.action === 'picked_up' ? (
                          <PackageCheck className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                        )}
                        <span>{isBusy ? 'Shranjujem…' : cta.label}</span>
                      </button>

                      {/* Secondary Actions: Direct POD & Issue Report */}
                      <div
                        className={`grid gap-2.5 ${
                          activeEntry.stop.stop_type !== 'pickup' && cta.kind !== 'pod'
                            ? 'grid-cols-2'
                            : 'grid-cols-1'
                        }`}
                      >
                        {activeEntry.stop.stop_type !== 'pickup' && cta.kind !== 'pod' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPodTarget(activeEntry)}
                            className="drv-btn-secondary"
                          >
                            <Camera className="h-4 w-4 text-vx-accent" aria-hidden="true" />
                            <span>POD fotografija</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setIssueTarget(activeEntry)}
                          className="drv-btn-danger-ghost"
                        >
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          <span>Težava na postanku</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </section>
            ) : null}

            {/* Route Timeline */}
            <section aria-labelledby="driver-timeline-heading" className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2">
                <h2 id="driver-timeline-heading" className="text-base font-semibold tracking-tight text-vx-ink">
                  Današnja pot
                </h2>
                <span className="font-mono text-xs tabular-nums text-vx-ink-2">
                  {data.summary.total_loads}{' '}
                  {pluralSl(data.summary.total_loads, 'nalog', 'naloga', 'nalogi', 'nalogov')}
                </span>
              </div>

              <div role="tablist" aria-label="Filter postankov" className="drv-tabs">
                {(
                  [
                    { key: 'active', label: 'Aktivni', count: activeStopsCount },
                    { key: 'done', label: 'Zaključeni', count: doneStopsCount },
                    { key: 'all', label: 'Vsi', count: flattenedStops.length },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.key}
                    onClick={() => setFilter(tab.key)}
                    className="drv-tab"
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-xs tabular-nums opacity-75">{tab.count}</span>
                  </button>
                ))}
              </div>

              {visibleStops.length === 0 ? (
                <div className="rounded-vx-lg border border-vx-line bg-vx-surface px-4 py-8 text-center text-sm text-vx-ink-2">
                  {filter === 'active'
                    ? 'Vsi današnji postanki so že zaključeni.'
                    : 'Noben postanek še ni zaključen.'}
                </div>
              ) : (
                <ol className="drv-timeline">
                  {visibleStops.map((entry, idx) => {
                    const entryKey = `${entry.task.load_id}:${entry.stop.id}`;
                    const isSelected =
                      activeEntry &&
                      `${activeEntry.task.load_id}:${activeEntry.stop.id}` === entryKey;
                    const isDone =
                      entry.stop.stage === 'delivered' || entry.stop.stage === 'picked_up';
                    const isFailed = entry.stop.stage === 'failed';
                    const isDefaultNext =
                      defaultNextEntry &&
                      `${defaultNextEntry.task.load_id}:${defaultNextEntry.stop.id}` === entryKey;
                    const nodeState = isDone
                      ? 'done'
                      : isFailed
                        ? 'failed'
                        : isDefaultNext
                          ? 'active'
                          : 'upcoming';
                    const stageMeta = stopStageMeta(entry.stop.stage);

                    return (
                      <li key={entryKey} className="drv-stop-row">
                        <div className="drv-timeline-rail" aria-hidden="true">
                          <span className="drv-timeline-node" data-state={nodeState}>
                            {isDone ? (
                              <Check className="h-4 w-4 stroke-[2.5]" />
                            ) : isFailed ? (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            ) : (
                              entry.indexInLoad
                            )}
                          </span>
                          {idx < visibleStops.length - 1 ? <span className="drv-timeline-line" /> : null}
                        </div>

                        <button
                          type="button"
                          onClick={() => selectTimelineEntry(entry)}
                          data-selected={isSelected ? 'true' : undefined}
                          className="drv-timeline-card"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="drv-pill" data-tone={entry.stop.stop_type}>
                                {stopTypeLabel(entry.stop.stop_type)}
                              </span>
                              <span className="drv-pill" data-tone={stageMeta.tone}>
                                {stageMeta.label}
                              </span>
                              {entry.stop.pending_sync ? (
                                <span className="drv-pill" data-tone="queued">
                                  Lokalno
                                </span>
                              ) : null}
                            </div>
                            {entry.stop.eta ? (
                              <span className="font-mono text-xs font-semibold tabular-nums text-vx-ink-2">
                                {formatClock(entry.stop.eta)}
                              </span>
                            ) : null}
                          </div>

                          <p className="mt-2 text-[15px] font-semibold leading-snug text-vx-ink">
                            {entry.stop.location_name}
                          </p>
                          {entry.stop.address ? (
                            <p className="mt-0.5 truncate text-xs text-vx-ink-2">
                              {entry.stop.address}
                            </p>
                          ) : null}

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-vx-ink-2">
                            <span className="font-mono font-medium">
                              {entry.task.load_number}
                              {entry.task.client_name ? ` · ${entry.task.client_name}` : ''}
                            </span>
                            {entry.stop.pod_url ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-vx-st-delivered-fg">
                                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                                POD
                              </span>
                            ) : null}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </div>
        )}

        {/* Live Feedback Toast (hidden when any sheet is open so modals never clash) */}
        {feedback && !podTarget && !issueTarget && !queueOpen && !previewPod ? (
          <div role="status" aria-live="polite" className="drv-toast">
            <span className="min-w-0 flex-1">{feedback.message}</span>
            <button
              type="button"
              aria-label="Zapri obvestilo"
              onClick={clearFeedback}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-vx-sm hover:bg-white/15"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {/* POD Capture Sheet */}
      <DriverPodSheet
        open={Boolean(podTarget)}
        task={podTarget?.task ?? null}
        stop={podTarget?.stop ?? null}
        isOffline={isOffline}
        onClose={() => setPodTarget(null)}
        onSubmit={submitPod}
      />

      {/* Delivery Issue Sheet */}
      <DriverIssueSheet
        open={Boolean(issueTarget)}
        task={issueTarget?.task ?? null}
        stop={issueTarget?.stop ?? null}
        isOffline={isOffline}
        onClose={() => setIssueTarget(null)}
        onSubmit={(input) =>
          submitStopAction({
            loadId: input.loadId,
            loadNumber: input.loadNumber,
            stopId: input.stopId,
            stopLabel: input.stopLabel,
            action: 'failed',
            failureReason: input.failureReason,
            note: input.note || null,
          })
        }
      />

      {/* Offline Queue Drawer */}
      <DriverQueueSheet
        open={queueOpen}
        ops={queuedOps}
        isOffline={isOffline}
        isSyncing={isSyncingQueue}
        onClose={() => setQueueOpen(false)}
        onSyncNow={() => void syncQueueNow()}
        onDiscard={(opId) => void discardQueuedOp(opId)}
      />

      {/* POD Photo Preview Modal (portaled above shell chrome) */}
      {previewPod && typeof document !== 'undefined'
        ? createPortal(
            <div
              data-ws="delivery"
              className="drv-sheet-backdrop"
              onClick={(event) => {
                if (event.target === event.currentTarget) setPreviewPod(null);
              }}
            >
              <div role="dialog" aria-modal="true" aria-label="Predogled POD fotografije" className="drv-sheet">
                <div className="drv-sheet-header">
                  <div className="drv-sheet-handle" aria-hidden="true" />
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-vx-ink">Potrdilo dostave (POD)</h2>
                      <p className="truncate text-xs text-vx-ink-2">{previewPod.label}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Zapri predogled POD"
                      onClick={() => setPreviewPod(null)}
                      className="drv-icon-btn"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="drv-sheet-body">
                  {/* Server-uploaded POD photo URL */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewPod.url}
                    alt={`POD fotografija za ${previewPod.label}`}
                    className="max-h-[60dvh] w-full rounded-vx-lg border border-vx-line bg-vx-canvas object-contain"
                  />
                  {previewPod.recipient ? (
                    <p className="text-xs text-vx-ink-2">
                      Prejemnik: <strong className="text-vx-ink">{previewPod.recipient}</strong>
                    </p>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
