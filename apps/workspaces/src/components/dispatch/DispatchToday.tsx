'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, AlertTriangle, ArrowRight, Boxes, CheckCircle2, Loader2, Radio, ShieldAlert, Truck, Waypoints } from 'lucide-react';
import { useDispatchToday } from '@/lib/hooks/useDispatchToday';
import { useClients } from '@/lib/hooks/useCrm';
import { useCurrentWorkspace } from '@/lib/hooks/useTenantWorkspace';
import { useControlTower } from '@/lib/hooks/useControlTower';
import { LoadAssignmentModal } from '@/components/projectPage/LoadAssignmentModal';
import { ConsolidationHubDrawer } from '@/components/dispatch/ConsolidationHubDrawer';
import type { DispatchTodayLoad } from '@/lib/api/dispatch.api';
import type { CrmClient } from '@/lib/api/crm.api';

export function matchingClient(load: DispatchTodayLoad, clients: CrmClient[] | undefined): CrmClient | undefined {
  const name = load.client?.trim().toLocaleLowerCase();
  return name ? clients?.find((client) => client.name.trim().toLocaleLowerCase() === name) : undefined;
}

/** Visual shortcut only; the API remains the source of credit enforcement. */
export function isCreditBlocked(client: CrmClient | undefined): boolean {
  return Boolean(client && client.credit_limit > 0 && client.outstanding_balance >= client.credit_limit);
}

export function isAssignableTodayLoad(load: DispatchTodayLoad, client?: CrmClient): boolean {
  return load.status === 'open' && !isCreditBlocked(client);
}

function isTypingOrDialogTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]'));
}

function formatCapacity(load: DispatchTodayLoad): string {
  const parts = [load.capacity.weight_kg ? `${Math.round(load.capacity.weight_kg).toLocaleString()} kg` : null, load.capacity.pallets ? `${load.capacity.pallets} pallets` : null, load.capacity.volume_m3 ? `${load.capacity.volume_m3} m³` : null].filter(Boolean);
  return parts.join(' · ') || 'Capacity pending';
}

const statusStyle: Record<DispatchTodayLoad['status'], string> = {
  open: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:ring-sky-900',
  assigned: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-900',
  transit: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900',
  exception: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-900',
};

export function DispatchToday({ slug }: { slug: string }) {
  const router = useRouter();
  const today = useDispatchToday();
  const { data: clients } = useClients();
  const { data: workspace } = useCurrentWorkspace();
  const tower = useControlTower(workspace?.company_id);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [assigningLoad, setAssigningLoad] = useState<DispatchTodayLoad | null>(null);
  const [hubOpen, setHubOpen] = useState(false);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const loads = today.data?.loads ?? [];

  useEffect(() => setSelectedIndex((index) => Math.min(index, Math.max(loads.length - 1, 0))), [loads.length]);
  const selectedLoad = loads[selectedIndex];
  const selectedClient = selectedLoad ? matchingClient(selectedLoad, clients) : undefined;
  const openTower = (loadId?: string) => {
    const query = new URLSearchParams({ tab: 'control-tower' });
    if (loadId) query.set('load', loadId);
    router.push(`/w/${encodeURIComponent(slug)}/dispatch?${query}`);
  };

  useEffect(() => {
    const move = (delta: number) => {
      if (!loads.length) return;
      setSelectedIndex((index) => {
        const next = Math.min(Math.max(index + delta, 0), loads.length - 1);
        window.requestAnimationFrame(() => rowRefs.current[next]?.focus());
        return next;
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingOrDialogTarget(event.target) || !loads.length) return;
      if (event.key === 'j' || event.key === 'ArrowDown') { event.preventDefault(); move(1); }
      else if (event.key === 'k' || event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
      else if (event.key === 'Enter' && selectedLoad) { event.preventDefault(); openTower(selectedLoad.id); }
      else if (event.key.toLowerCase() === 'a' && selectedLoad && isAssignableTodayLoad(selectedLoad, selectedClient)) { event.preventDefault(); setAssigningLoad(selectedLoad); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [clients, loads, selectedClient, selectedLoad]);

  const attention = useMemo(() => {
    const exceptions = loads.filter((load) => load.status === 'exception').map((load) => ({ id: load.id, label: load.load_number, detail: 'Active dispatch exception', tone: 'rose' as const }));
    const pending = tower.funnel?.stages.pending_review ?? [];
    const exhausted = tower.funnel?.stages.exhausted ?? [];
    return [...exceptions, ...pending.map((load) => ({ id: load.id, label: load.load_number, detail: 'Margin review required', tone: 'amber' as const })), ...exhausted.map((load) => ({ id: load.id, label: load.load_number, detail: 'Tender needs manual follow-up', tone: 'rose' as const }))];
  }, [loads, tower.funnel]);

  if (today.isLoading) return <div className="flex min-h-[420px] items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading today&apos;s dispatch queue…</div>;
  if (today.isError || !today.data) return <div role="alert" className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">Today&apos;s dispatch queue could not be loaded. <button type="button" onClick={() => today.refetch()} className="font-semibold underline">Try again</button></div>;

  const { summary } = today.data;
  const cards = [
    { label: 'Open loads', value: summary.open, icon: Boxes, tone: 'text-sky-600' }, { label: 'Assigned', value: summary.assigned, icon: Truck, tone: 'text-violet-600' }, { label: 'In transit', value: summary.transit, icon: Waypoints, tone: 'text-emerald-600' }, { label: 'Needs attention', value: summary.exception + (tower.funnel?.metrics.pending_margin_review_count ?? 0), icon: AlertCircle, tone: 'text-rose-600' },
  ];
  return <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
    <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 md:flex-row md:items-end"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-600">Dispatch workspace</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Today</h1><p className="mt-1 text-sm text-muted-foreground">Live queue, exceptions, and tender decisions for your team.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setHubOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"><Boxes className="h-4 w-4" /> Review LTL</button><button type="button" onClick={() => openTower()} className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2"><Radio className="h-4 w-4" /> Control Tower</button></div></header>
    <section aria-label="Today summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(({ label, value, icon: Icon, tone }) => <article key={label} className="rounded-xl border border-border bg-card p-4 shadow-sm"><div className="flex items-start justify-between"><p className="text-sm text-muted-foreground">{label}</p><Icon className={`h-5 w-5 ${tone}`} /></div><p className="mt-3 text-3xl font-bold tabular-nums">{value}</p></article>)}</section>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]"><section aria-labelledby="load-queue-title" className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"><div className="flex flex-col gap-2 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 id="load-queue-title" className="font-semibold">Load queue</h2><p className="text-xs text-muted-foreground">J/K or arrows to select · A assigns eligible loads · Enter opens Control Tower</p></div><span className="text-xs text-muted-foreground">{summary.total} active</span></div>{loads.length === 0 ? <div className="px-5 py-16 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" /><h3 className="mt-3 font-semibold">No active loads today</h3><p className="mt-1 text-sm text-muted-foreground">New dispatch work will appear here when it is ready.</p></div> : <div role="listbox" aria-label="Today load queue" className="divide-y divide-border">{loads.map((load, index) => {
      const client = matchingClient(load, clients); const blocked = isCreditBlocked(client); const assignable = isAssignableTodayLoad(load, client);
      return <div key={load.id} ref={(element) => { rowRefs.current[index] = element; }} role="option" aria-selected={index === selectedIndex} tabIndex={index === selectedIndex ? 0 : -1} onFocus={() => setSelectedIndex(index)} onClick={() => setSelectedIndex(index)} onDoubleClick={() => openTower(load.id)} className={`grid cursor-pointer gap-3 px-4 py-4 outline-none transition-colors sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center ${index === selectedIndex ? 'bg-primary-50/70 dark:bg-primary-950/20' : 'hover:bg-muted/60'} focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-600`}><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{load.load_number}</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${statusStyle[load.status]}`}>{load.status}</span>{blocked && <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-200"><ShieldAlert className="h-3 w-3" /> Credit blocked</span>}</div><p className="mt-1 truncate text-sm text-muted-foreground">{load.client || 'Client pending'} · {formatCapacity(load)}</p></div><p className="text-sm text-muted-foreground">{load.driver || load.vehicle_plate || 'Unassigned'}</p><div className="flex items-center gap-2"><button type="button" disabled={!assignable} onClick={(event) => { event.stopPropagation(); if (assignable) setAssigningLoad(load); }} className="rounded-md border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45">Assign</button><button type="button" aria-label={`Open ${load.load_number} in Control Tower`} onClick={(event) => { event.stopPropagation(); openTower(load.id); }} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><ArrowRight className="h-4 w-4" /></button></div></div>;
    })}</div>}</section>
      <aside className="space-y-5"><section className="rounded-xl border border-border bg-card p-4 shadow-sm"><div className="flex items-center justify-between"><h2 className="font-semibold">Needs attention</h2><AlertTriangle className="h-4 w-4 text-amber-600" /></div>{attention.length === 0 ? <p className="mt-5 text-sm text-muted-foreground">Nothing needs intervention right now.</p> : <ul className="mt-3 space-y-2">{attention.slice(0, 6).map((item) => <li key={`${item.detail}-${item.id}`}><button type="button" onClick={() => openTower(item.id)} className="w-full rounded-lg border border-border p-3 text-left hover:bg-muted"><p className={`text-xs font-semibold ${item.tone === 'rose' ? 'text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300'}`}>{item.detail}</p><p className="mt-1 text-sm font-medium">{item.label}</p></button></li>)}</ul>}</section><section className="rounded-xl border border-border bg-card p-4 shadow-sm"><div className="flex items-center justify-between"><h2 className="font-semibold">Tender summary</h2><Radio className="h-4 w-4 text-primary-600" /></div>{tower.isLoading ? <p className="mt-4 text-sm text-muted-foreground">Loading tender status…</p> : <dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted-foreground">Active offers</dt><dd className="mt-1 text-xl font-bold">{tower.funnel?.metrics.active_tenders_count ?? '—'}</dd></div><div><dt className="text-muted-foreground">Margin review</dt><dd className="mt-1 text-xl font-bold">{tower.funnel?.metrics.pending_margin_review_count ?? '—'}</dd></div><div><dt className="text-muted-foreground">Win rate</dt><dd className="mt-1 text-xl font-bold">{tower.funnel ? `${tower.funnel.metrics.auto_tender_win_rate}%` : '—'}</dd></div><div><dt className="text-muted-foreground">Avg. acceptance</dt><dd className="mt-1 text-xl font-bold">{tower.funnel ? `${tower.funnel.metrics.avg_acceptance_minutes}m` : '—'}</dd></div></dl>}<button type="button" onClick={() => openTower()} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary-700 hover:underline dark:text-primary-300">Open tender workflow <ArrowRight className="h-4 w-4" /></button></section></aside></div>
    <LoadAssignmentModal isOpen={Boolean(assigningLoad)} onClose={() => setAssigningLoad(null)} onAssigned={() => { setAssigningLoad(null); void today.refetch(); }} loadId={assigningLoad?.id} initialClientId={assigningLoad ? matchingClient(assigningLoad, clients)?.id : undefined} initialLoadNumber={assigningLoad?.load_number} initialAmount={assigningLoad ? matchingClient(assigningLoad, clients)?.default_rate_eur ?? undefined : undefined} />
    <ConsolidationHubDrawer isOpen={hubOpen} onClose={() => setHubOpen(false)} onPreviewRoute={() => undefined} onClearPreview={() => undefined} onCommitSuccess={() => { void today.refetch(); }} />
  </main>;
}
