'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { VxSheet } from '@vectra/ui';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { useDispatchTower } from '@/lib/hooks/useDispatchTower';
import type { DispatchTowerFilters } from '@/lib/api/dispatch.api';
import { LiveLoadsPanel } from './LiveLoadsPanel';
import { LoadDetailDrawer } from './LoadDetailDrawer';

const LiveTrackingMap = dynamic(
  () => import('@/components/maps/LiveTrackingMap'),
  { ssr: false, loading: () => <div className="h-full min-h-[560px] animate-pulse rounded-vx-md bg-vx-surface-2" /> },
);

function filtersFromUrl(searchParams: ReturnType<typeof useSearchParams>): DispatchTowerFilters {
  const bool = (key: string): boolean | undefined => {
    const value = searchParams.get(key);
    return value === 'true' ? true : value === 'false' ? false : undefined;
  };
  const status = searchParams.get('status');
  const assignment = searchParams.get('assignment');
  return {
    status: status === 'open' || status === 'assigned' || status === 'transit' || status === 'exception' ? status : undefined,
    credit_blocked: bool('credit_blocked'),
    exception: bool('exception'),
    assignment: assignment === 'assigned' || assignment === 'unassigned' ? assignment : undefined,
    search: searchParams.get('search') || undefined,
  };
}

export function ControlTowerMap() {
  const router = useRouter();
  const routeParams = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [focused, setFocused] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);
  const mobilePanelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const filters = useMemo(() => filtersFromUrl(searchParams), [searchParams]);
  const selectedLoadId = searchParams.get('load');
  const tower = useDispatchTower(filters, focused);
  const selectedLoad = tower.data?.loads.find((load) => load.id === selectedLoadId) ?? null;

  useEffect(() => {
    const update = () => setFocused(document.visibilityState === 'visible');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  const updateUrl = (next: DispatchTowerFilters, loadId: string | null = selectedLoadId) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    ['status', 'credit_blocked', 'exception', 'assignment', 'search', 'load'].forEach((key) => nextParams.delete(key));
    Object.entries(next).forEach(([key, value]) => {
      if (value !== undefined && value !== '') nextParams.set(key, String(value));
    });
    if (loadId) nextParams.set('load', loadId);
    router.replace(`/w/${encodeURIComponent(routeParams.slug)}/tower${nextParams.size ? `?${nextParams}` : ''}`, { scroll: false });
  };

  const select = (loadId: string, trigger: HTMLElement) => {
    triggerRef.current = trigger;
    setPanelOpen(false);
    updateUrl(filters, loadId);
  };
  const close = () => {
    updateUrl(filters, null);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };
  const closeMobilePanel = () => {
    setPanelOpen(false);
    requestAnimationFrame(() => mobilePanelTriggerRef.current?.focus());
  };

  const mapLoads = (tower.data?.loads ?? []).map((load) => ({
    id: load.id,
    props: { status: load.status, plate: load.vehicle_plate ?? undefined, load_number: load.load_number, stops: load.detail.stops.map((stop) => stop.id) },
  }));
  const mapStops = (selectedLoad?.detail.stops ?? []).map((stop) => ({
    id: stop.id,
    props: { load: selectedLoad?.id, location_name: stop.label ?? undefined, sequence_index: stop.sequence_index ?? undefined, status: stop.status ?? undefined },
  }));
  const panel = <LiveLoadsPanel loads={tower.data?.loads ?? []} selectedLoadId={selectedLoadId} filters={filters} collapsed={false} onSelect={select} onFiltersChange={(next) => updateUrl(next)} onClearFilters={() => updateUrl({})} onToggle={() => setDesktopCollapsed(true)} />;

  return (
    <div className="relative h-[calc(100dvh-9rem)] min-h-[560px] overflow-hidden rounded-vx-md border border-vx-line bg-vx-canvas">
      <div className="absolute inset-0"><LiveTrackingMap loads={mapLoads} stops={mapStops} selectedLoadId={selectedLoadId} onSelectLoad={(loadId) => select(loadId, document.body)} focusLocation={selectedLoad?.location.coordinates ?? null} className="h-full rounded-none border-0" /></div>
      <div className="absolute right-3 top-3 z-[1001] flex items-center gap-2 rounded-vx-md border border-vx-line bg-vx-surface p-2 shadow-vx-1"><span className="text-vx-label text-vx-ink-2">{tower.isFetching ? 'Refreshing…' : tower.isError ? 'Last refresh failed' : `Updated ${tower.data ? new Date(tower.data.generated_at).toLocaleTimeString() : '—'}`}</span><button type="button" aria-label="Refresh" onClick={() => tower.refresh()} className="rounded-vx-sm p-2 hover:bg-vx-surface-2"><RefreshCw size={16} className={tower.isFetching ? 'animate-spin' : ''} /></button></div>
      {tower.isLoading && !tower.data ? <div role="status" className="absolute left-4 right-4 top-16 z-[1001] rounded-vx-md border border-vx-line bg-vx-surface p-3 text-vx-body text-vx-ink-2">Loading dispatch queue…</div> : null}
      {tower.isError ? <div role="alert" className="absolute left-4 right-4 top-16 z-[1001] rounded-vx-md border border-vx-risk-r-dot bg-vx-risk-r-bg p-3 text-vx-body text-vx-risk-r-fg">Control Tower data could not be refreshed. Retry or keep reviewing the clearly marked last-known data. <button type="button" onClick={() => tower.refresh()} className="font-semibold underline">Retry</button></div> : null}
      {desktop ? <div className="absolute inset-y-0 left-0 z-[1000]">{desktopCollapsed ? <LiveLoadsPanel loads={[]} selectedLoadId={null} filters={{}} collapsed onSelect={select} onFiltersChange={() => undefined} onClearFilters={() => undefined} onToggle={() => setDesktopCollapsed(false)} /> : panel}</div> : <><button ref={mobilePanelTriggerRef} type="button" onClick={() => setPanelOpen(true)} className="absolute bottom-4 left-4 z-[1001] min-h-11 rounded-vx-md bg-vx-surface px-4 py-3 text-vx-body font-semibold shadow-vx-2">Live loads ({tower.data?.loads.length ?? 0})</button><VxSheet open={panelOpen} onClose={closeMobilePanel} title="Live loads" className="max-h-[72dvh]">{panel}</VxSheet></>}
      <LoadDetailDrawer load={selectedLoad} open={Boolean(selectedLoad)} stale={Boolean(tower.isError || selectedLoad?.location.freshness === 'stale')} onClose={close} onRefresh={() => tower.refresh()} onOpenConsolidation={() => router.push(`/w/${encodeURIComponent(routeParams.slug)}/dispatch`)} />
    </div>
  );
}
