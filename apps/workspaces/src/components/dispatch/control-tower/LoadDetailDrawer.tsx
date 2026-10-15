'use client';

import { AlertTriangle, ExternalLink, MapPin, RefreshCw, ShieldAlert } from 'lucide-react';
import { VxDrawer, VxMeter, VxRiskBadge, VxStatusPill } from '@vectra/ui';
import { buildAssignmentErrorPresentation } from '@/components/projectPage/QuickAssignSafety';
import type { DispatchTowerLoad } from '@/lib/api/dispatch.api';

export interface LoadDetailDrawerProps {
  load: DispatchTowerLoad | null;
  open: boolean;
  stale: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onOpenConsolidation: () => void;
}

function reasonText(reason: string | null): string {
  if (reason === 'credit_limit_exceeded') return 'the client would exceed its credit limit.';
  if (reason === 'credit_overdue') return 'the client has overdue invoices.';
  if (reason === 'credit_data_unavailable') return 'credit data is unavailable.';
  return 'the server did not report a credit block.';
}

function capacityText(load: DispatchTowerLoad): string {
  const { weight_kg, pallets, volume_m3 } = load.capacity;
  return `${weight_kg.toLocaleString()} kg · ${pallets} pallets · ${volume_m3} m³`;
}

export function LoadDetailDrawer({ load, open, stale, onClose, onRefresh, onOpenConsolidation }: LoadDetailDrawerProps) {
  if (!load) return null;
  const blocked = load.credit.blocked;
  const creditPresentation = buildAssignmentErrorPresentation(load.credit.reason ?? undefined, null, reasonText(load.credit.reason), blocked ? 403 : undefined);
  const route = load.detail.stops.map((stop) => stop.label).filter(Boolean).join(' → ') || 'Route unavailable';
  return <VxDrawer open={open} onClose={onClose} title={`Load ${load.load_number}`} width="md">
    <div className="space-y-6">
      {stale ? <div role="status" className="flex items-start justify-between gap-3 rounded-vx-md border border-vx-risk-a-dot/40 bg-vx-risk-a-bg p-3 text-vx-body text-vx-risk-a-fg"><span>Last-known data is marked stale. Refresh before acting.</span><button type="button" onClick={onRefresh} className="inline-flex shrink-0 items-center gap-1 font-semibold underline"><RefreshCw size={14} /> Refresh</button></div> : null}
      <section><div className="flex flex-wrap items-center gap-2"><VxStatusPill status={load.status} /> <VxRiskBadge tier={blocked ? 'r' : load.exception ? 'a' : 'g'} reason={load.credit.reason ?? undefined} /></div><p className="mt-3 text-vx-heading font-semibold text-vx-ink">{route}</p><dl className="mt-3 grid grid-cols-2 gap-3 text-vx-body"><div><dt className="text-vx-label text-vx-ink-2">Client</dt><dd>{load.client ?? 'Client pending'}</dd></div><div><dt className="text-vx-label text-vx-ink-2">Assignment</dt><dd>{load.vehicle_plate ?? load.driver ?? 'Unassigned'}</dd></div><div><dt className="text-vx-label text-vx-ink-2">Created</dt><dd>{new Date(load.created_at).toLocaleString()}</dd></div><div><dt className="text-vx-label text-vx-ink-2">Location</dt><dd className="inline-flex items-center gap-1"><MapPin size={14} /> {load.location.freshness}</dd></div></dl></section>
      <section className={`rounded-vx-md border p-4 ${blocked ? 'border-vx-risk-r-dot bg-vx-risk-r-bg' : 'border-vx-line bg-vx-surface-2'}`}><div className="flex gap-2"><ShieldAlert className={blocked ? 'text-vx-risk-r-fg' : 'text-vx-risk-g-fg'} size={20} /><div><h3 className="text-vx-heading font-semibold">{blocked ? creditPresentation.title : 'Credit check clear'}</h3><p className="mt-1 text-vx-body">{blocked ? `Credit verification blocked this assignment: ${creditPresentation.reason}` : 'No credit block was returned by the dispatch read model.'}</p>{creditPresentation.facts.length ? <ul className="mt-2 list-disc pl-5 text-vx-label">{creditPresentation.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul> : null}{creditPresentation.nextStep ? <p className="mt-2 text-vx-label">{creditPresentation.nextStep}</p> : null}</div></div></section>
      <section><h3 className="text-vx-heading font-semibold">Capacity</h3><p className="mt-1 text-vx-body text-vx-ink-2">{capacityText(load)}</p><div className="mt-3 space-y-3"><VxMeter label="Weight" value={load.capacity.weight_kg} max={24000} variant="risk" valueText={`${load.capacity.weight_kg.toLocaleString()} kg`} /><VxMeter label="Pallets" value={load.capacity.pallets} max={33} variant="risk" valueText={`${load.capacity.pallets} pallets`} /><VxMeter label="Volume" value={load.capacity.volume_m3} max={90} variant="risk" valueText={`${load.capacity.volume_m3} m³`} /></div></section>
      <section><h3 className="text-vx-heading font-semibold">Timeline and exceptions</h3>{load.detail.exception ? <p className="mt-2 flex items-center gap-2 rounded-vx-sm bg-vx-risk-a-bg p-2 text-vx-body text-vx-risk-a-fg"><AlertTriangle size={16} /> {load.detail.exception.title}</p> : null}<ol className="mt-3 space-y-2 border-l border-vx-line pl-4">{load.detail.timeline.length ? load.detail.timeline.map((entry) => <li key={`${entry.at}-${entry.label}`} className="text-vx-body"><time className="mr-2 font-mono text-vx-label text-vx-ink-2">{new Date(entry.at).toLocaleString()}</time>{entry.label}</li>) : <li className="text-vx-body text-vx-ink-2">No timeline events are available.</li>}</ol></section>
      <section><h3 className="text-vx-heading font-semibold">LTL suggestions</h3>{load.detail.ltl_suggestions.length ? <ul className="mt-3 space-y-2">{load.detail.ltl_suggestions.map((suggestion) => <li key={suggestion.id} className="rounded-vx-md border border-vx-line p-3"><p className="font-semibold text-vx-body">{suggestion.route_label}</p><p className="mt-1 text-vx-label text-vx-ink-2">+{suggestion.detour_km} km · +{suggestion.detour_min} min · spare {suggestion.spare_after_kg ?? '—'} kg / {suggestion.spare_after_pallets ?? '—'} pallets</p></li>)}</ul> : <p className="mt-2 text-vx-body text-vx-ink-2">No active LTL suggestions for this load.</p>}<button type="button" onClick={onOpenConsolidation} className="mt-3 inline-flex items-center gap-1 text-vx-body font-semibold text-vx-accent hover:underline">Review consolidation <ExternalLink size={15} /></button></section>
      <section className="border-t border-vx-line pt-4"><h3 className="text-vx-heading font-semibold">Actions</h3><p className="mt-1 text-vx-body text-vx-ink-2">This action is not available for this load.</p>{blocked ? <p className="mt-2 text-vx-label text-vx-risk-r-fg">Assignment is disabled because the authoritative credit check blocked it. No local success state is shown.</p> : null}</section>
    </div>
  </VxDrawer>;
}
