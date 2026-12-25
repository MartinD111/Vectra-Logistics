'use client';

import { AlertTriangle, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { VxRiskBadge, VxSelect, VxStatusPill } from '@vectra/ui';
import type { DispatchTowerFilters, DispatchTowerLoad } from '@/lib/api/dispatch.api';

export interface LiveLoadsPanelProps {
  loads: DispatchTowerLoad[];
  selectedLoadId: string | null;
  filters: DispatchTowerFilters;
  collapsed: boolean;
  onSelect: (loadId: string, trigger: HTMLElement) => void;
  onFiltersChange: (filters: DispatchTowerFilters) => void;
  onClearFilters: () => void;
  onToggle: () => void;
}

function routeFor(load: DispatchTowerLoad): string {
  const stops = load.detail.stops.map((stop) => stop.label).filter(Boolean);
  return stops.length ? stops.join(' → ') : 'Route unavailable';
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function LiveLoadsPanel({ loads, selectedLoadId, filters, collapsed, onSelect, onFiltersChange, onClearFilters, onToggle }: LiveLoadsPanelProps) {
  const activeFilterCount = Object.values(filters).filter((value) => value !== undefined && value !== '').length;
  if (collapsed) return <button type="button" aria-label="Expand live loads" onClick={onToggle} className="absolute left-3 top-3 z-[1001] rounded-vx-md border border-vx-line bg-vx-surface p-3 shadow-vx-1"><ChevronRight size={20} /></button>;
  const set = <K extends keyof DispatchTowerFilters>(key: K, value: DispatchTowerFilters[K] | undefined) => onFiltersChange({ ...filters, [key]: value });
  return <aside aria-label="Live loads" className="flex h-full w-[360px] max-w-full flex-col border-r border-vx-line bg-vx-surface shadow-vx-1">
    <header className="flex items-center justify-between px-4 py-3 border-b border-vx-line"><div><h2 className="text-vx-heading font-semibold text-vx-ink">Live loads</h2><p className="text-vx-label text-vx-ink-2">{loads.length} shown{activeFilterCount ? ` · ${activeFilterCount} filters` : ''}</p></div><button type="button" aria-label="Collapse live loads" onClick={onToggle} className="rounded-vx-sm p-2 hover:bg-vx-surface-2"><ChevronLeft size={18} aria-hidden="true" /></button></header>
    <div className="space-y-2 border-b border-vx-line p-3"><label className="relative block"><Search aria-hidden="true" className="absolute left-2 top-2.5 text-vx-ink-2" size={15} /><input aria-label="Search loads, clients, or vehicles" value={filters.search ?? ''} onChange={(event) => set('search', event.target.value || undefined)} placeholder="Load, client, vehicle" className="h-9 w-full rounded-vx-sm border border-vx-line bg-vx-canvas pl-8 pr-2 text-vx-body" /></label><div className="grid grid-cols-2 gap-2"><VxSelect aria-label="Status filter" value={filters.status ?? ''} onChange={(event) => set('status', (event.target.value || undefined) as DispatchTowerFilters['status'])}><option value="">Any status</option><option value="open">Open</option><option value="assigned">Assigned</option><option value="transit">In transit</option><option value="exception">Exception</option></VxSelect><VxSelect aria-label="Credit filter" value={filters.credit_blocked === undefined ? '' : String(filters.credit_blocked)} onChange={(event) => set('credit_blocked', event.target.value === '' ? undefined : event.target.value === 'true')}><option value="">Any credit</option><option value="true">Credit blocked</option><option value="false">Credit clear</option></VxSelect><VxSelect aria-label="Exception filter" value={filters.exception === undefined ? '' : String(filters.exception)} onChange={(event) => set('exception', event.target.value === '' ? undefined : event.target.value === 'true')}><option value="">Any exception</option><option value="true">With exception</option><option value="false">No exception</option></VxSelect><VxSelect aria-label="Assignment filter" value={filters.assignment ?? ''} onChange={(event) => set('assignment', (event.target.value || undefined) as DispatchTowerFilters['assignment'])}><option value="">Any assignment</option><option value="assigned">Assigned</option><option value="unassigned">Unassigned</option></VxSelect></div>{activeFilterCount ? <button type="button" onClick={onClearFilters} className="text-vx-label font-semibold text-vx-accent hover:underline">Clear filters</button> : null}</div>
    <div role="listbox" aria-label="Live loads" className="min-h-0 flex-1 overflow-y-auto">{loads.length === 0 ? <div className="p-5 text-center"><h3 className="text-vx-heading font-semibold">No loads match these filters</h3><p className="mt-2 text-vx-body text-vx-ink-2">Clear a filter or refresh the dispatch queue to see current work.</p></div> : loads.map((load) => { const selected = selectedLoadId === load.id; const risk = load.credit.blocked ? 'r' : load.exception ? 'a' : 'g'; return <button key={load.id} type="button" role="option" aria-selected={selected} onClick={(event) => onSelect(load.id, event.currentTarget)} className={`min-h-16 w-full border-b border-vx-line px-4 py-3 text-left hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent ${selected ? 'bg-vx-accent-soft' : ''}`}><div className="flex items-center justify-between gap-2"><span className="font-mono text-vx-label font-semibold">{load.load_number}</span><div className="flex items-center gap-1"><VxStatusPill status={load.status} /><VxRiskBadge tier={risk} size="sm" reason={load.credit.reason ?? (load.exception ? 'Exception needs review.' : undefined)} /></div></div><p className="mt-1 truncate text-vx-body text-vx-ink">{routeFor(load)}</p><div className="mt-1 flex items-center justify-between gap-2 text-vx-label text-vx-ink-2"><span className="truncate">{load.vehicle_plate ?? load.driver ?? 'Unassigned'}</span><span>{formatTime(load.created_at)}</span></div>{load.exception ? <span className="mt-1 inline-flex items-center gap-1 text-vx-label text-vx-risk-a-fg"><AlertTriangle size={12} /> {load.detail.exception?.title ?? 'Exception'}</span> : null}</button>; })}</div>
  </aside>;
}
