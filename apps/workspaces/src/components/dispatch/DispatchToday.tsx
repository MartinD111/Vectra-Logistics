'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, AlertTriangle, ArrowRight, Boxes, CheckCircle2, Loader2, Radio, ShieldAlert, Truck, Waypoints } from 'lucide-react';
import { VxBadge, VxButton, VxCard, VxStatusPill } from '@vectra/ui';
import { useDispatchToday } from '@/lib/hooks/useDispatchToday';
import { useCurrentWorkspace } from '@/lib/hooks/useTenantWorkspace';
import { useControlTower } from '@/lib/hooks/useControlTower';
import { LoadAssignmentModal } from '@/components/projectPage/LoadAssignmentModal';
import type { DispatchTodayLoad } from '@/lib/api/dispatch.api';

export function creditBlockLabel(load: DispatchTodayLoad): string | null {
  if (!load.credit.blocked) return null;
  switch (load.credit.reason) {
    case 'credit_limit_exceeded': return 'Credit limit reached';
    case 'credit_overdue': return 'Overdue payment history';
    case 'credit_data_unavailable': return 'Credit data unavailable';
    default: return 'Credit verification blocked';
  }
}

export function isAssignableTodayLoad(load: DispatchTodayLoad): boolean {
  return load.status === 'open' && !load.credit.blocked;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('button, a[href], input, textarea, select, [contenteditable="true"], [role="dialog"]'));
}

function formatCapacity(load: DispatchTodayLoad): string {
  const parts = [load.capacity.weight_kg ? `${Math.round(load.capacity.weight_kg).toLocaleString()} kg` : null, load.capacity.pallets ? `${load.capacity.pallets} pallets` : null, load.capacity.volume_m3 ? `${load.capacity.volume_m3} m³` : null].filter(Boolean);
  return parts.join(' · ') || 'Capacity pending';
}

export function DispatchToday({ slug }: { slug: string }) {
  const router = useRouter();
  const today = useDispatchToday();
  const { data: workspace } = useCurrentWorkspace();
  const tower = useControlTower(workspace?.company_id);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [assigningLoad, setAssigningLoad] = useState<DispatchTodayLoad | null>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const loads = useMemo(() => today.data?.loads ?? [], [today.data?.loads]);

  useEffect(() => setSelectedIndex((index) => Math.min(index, Math.max(loads.length - 1, 0))), [loads.length]);
  const selectedLoad = loads[selectedIndex];
  const openTower = useCallback((loadId?: string) => {
    const query = new URLSearchParams();
    if (loadId) query.set('load', loadId);
    router.push(`/w/${encodeURIComponent(slug)}/tower${query.size ? `?${query}` : ''}`);
  }, [router, slug]);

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
      if (assigningLoad || !loads.length || isInteractiveTarget(event.target)) return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'j' || event.key === 'ArrowDown') { event.preventDefault(); move(1); }
      else if (event.key === 'k' || event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
      else if (event.key === 'Enter' && selectedLoad) { event.preventDefault(); openTower(selectedLoad.id); }
      else if (event.key.toLowerCase() === 'a' && selectedLoad && isAssignableTodayLoad(selectedLoad)) { event.preventDefault(); setAssigningLoad(selectedLoad); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [loads, selectedLoad, assigningLoad, openTower]);

  const attention = useMemo(() => {
    const exceptions = loads.filter((load) => load.status === 'exception').map((load) => ({ id: load.id, label: load.load_number, detail: 'Active dispatch exception', tone: 'r' as const }));
    const pending = tower.funnel?.stages.pending_review ?? [];
    const exhausted = tower.funnel?.stages.exhausted ?? [];
    return [...exceptions, ...pending.map((load) => ({ id: load.id, label: load.load_number, detail: 'Margin review required', tone: 'a' as const })), ...exhausted.map((load) => ({ id: load.id, label: load.load_number, detail: 'Tender needs manual follow-up', tone: 'r' as const }))];
  }, [loads, tower.funnel]);

  if (today.isLoading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center bg-vx-canvas text-vx-body text-vx-ink-2">
        <Loader2 className="mr-2 h-5 w-5 animate-vx-spin" aria-hidden="true" /> Loading today&apos;s dispatch queue…
      </div>
    );
  }
  if (today.isError || !today.data) {
    return (
      <div role="alert" className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-vx-lg border border-vx-risk-r-dot bg-vx-risk-r-bg p-4 text-vx-body text-vx-risk-r-fg">
        <span>Today&apos;s dispatch queue could not be loaded.</span>
        <VxButton variant="secondary" size="sm" onClick={() => today.refetch()}>Try again</VxButton>
      </div>
    );
  }

  const { summary } = today.data;
  const cards = [
    { label: 'Open loads', value: summary.open, icon: Boxes, tone: 'text-vx-st-open-fg' },
    { label: 'Assigned', value: summary.assigned, icon: Truck, tone: 'text-vx-st-assigned-fg' },
    { label: 'In transit', value: summary.transit, icon: Waypoints, tone: 'text-vx-st-transit-fg' },
    { label: 'Needs attention', value: summary.exception + (tower.funnel?.metrics.pending_margin_review_count ?? 0), icon: AlertCircle, tone: 'text-vx-risk-r-fg' },
  ];
  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        <header className="flex flex-col justify-between gap-4 border-b border-vx-line pb-5 md:flex-row md:items-end">
          <div>
            <p className="text-vx-label font-semibold uppercase tracking-[0.18em] text-vx-accent">Dispatch workspace</p>
            <h1 className="mt-1 text-vx-display font-semibold tracking-tight text-vx-ink sm:text-3xl">Today</h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">Live queue, exceptions, and tender decisions for your team.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <VxButton variant="primary" size="lg" onClick={() => openTower()} leftIcon={<Radio className="h-4 w-4" />}>
              Control Tower
            </VxButton>
          </div>
        </header>
        <section aria-label="Today summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map(({ label, value, icon: Icon, tone }) => (
            <VxCard key={label} padding="md" variant="raised">
              <div className="flex items-start justify-between gap-2">
                <p className="text-vx-body text-vx-ink-2">{label}</p>
                <Icon className={`h-5 w-5 shrink-0 ${tone}`} aria-hidden="true" />
              </div>
              <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-vx-ink">{value}</p>
            </VxCard>
          ))}
        </section>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-labelledby="load-queue-title">
            <VxCard padding="md" variant="raised" className="overflow-hidden !p-0">
              <div className="flex flex-col gap-2 border-b border-vx-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 id="load-queue-title" className="text-vx-heading font-semibold text-vx-ink">Load queue</h2>
                  <p className="text-vx-label text-vx-ink-2">J/K or arrows to select · A assigns eligible loads · Enter opens Control Tower</p>
                </div>
                <VxBadge variant="neutral">{summary.total} active</VxBadge>
              </div>
              {loads.length === 0 ? (
                <div className="px-5 py-16 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-vx-risk-g-fg" aria-hidden="true" />
                  <h3 className="mt-3 text-vx-heading font-semibold text-vx-ink">No active loads today</h3>
                  <p className="mt-1 text-vx-body text-vx-ink-2">New dispatch work will appear here when it is ready.</p>
                </div>
              ) : (
                <div role="listbox" aria-label="Today load queue" className="divide-y divide-vx-line">
                  {loads.map((load, index) => {
                    const creditBlock = creditBlockLabel(load);
                    const assignable = isAssignableTodayLoad(load);
                    return (
                      <div
                        key={load.id}
                        ref={(element) => { rowRefs.current[index] = element; }}
                        role="option"
                        aria-selected={index === selectedIndex}
                        tabIndex={index === selectedIndex ? 0 : -1}
                        onFocus={() => setSelectedIndex(index)}
                        onClick={() => setSelectedIndex(index)}
                        onDoubleClick={() => openTower(load.id)}
                        className={`grid cursor-pointer gap-3 px-4 py-4 outline-none transition-colors sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center ${index === selectedIndex ? 'bg-vx-accent-soft' : 'hover:bg-vx-surface-2'} focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-vx-accent`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-vx-ink">{load.load_number}</span>
                            <VxStatusPill status={load.status} live={load.status === 'transit'} />
                            {creditBlock && (
                              <span role="status" className="inline-flex items-center gap-1.5 rounded-vx-full bg-vx-risk-r-bg px-2.5 py-0.5 text-vx-label font-semibold text-vx-risk-r-fg">
                                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-vx-risk-r-dot" aria-hidden="true" /> Credit blocked: {creditBlock}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 truncate text-vx-body text-vx-ink-2">{load.client || 'Client pending'} · {formatCapacity(load)}</p>
                        </div>
                        <p className="text-vx-body text-vx-ink-2">{load.driver || load.vehicle_plate || 'Unassigned'}</p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!assignable}
                            onClick={(event) => { event.stopPropagation(); if (assignable) setAssigningLoad(load); }}
                            aria-haspopup="dialog"
                            className="inline-flex min-h-11 items-center justify-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-label font-semibold text-vx-ink transition-colors hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Assign
                          </button>
                          <button
                            type="button"
                            aria-label={`Open ${load.load_number} in Control Tower`}
                            onClick={(event) => { event.stopPropagation(); openTower(load.id); }}
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md p-1.5 text-vx-ink-2 transition-colors hover:bg-vx-surface-2 hover:text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                          >
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </VxCard>
          </section>
          <aside className="space-y-5">
            <section aria-labelledby="needs-attention-title">
              <VxCard padding="md" variant="raised">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="needs-attention-title" className="text-vx-heading font-semibold text-vx-ink">Needs attention</h2>
                  <AlertTriangle className="h-4 w-4 text-vx-risk-a-fg" aria-hidden="true" />
                </div>
                {attention.length === 0 ? (
                  <p className="mt-5 text-vx-body text-vx-ink-2">Nothing needs intervention right now.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {attention.slice(0, 6).map((item) => (
                      <li key={`${item.detail}-${item.id}`}>
                        <button
                          type="button"
                          onClick={() => openTower(item.id)}
                          className="w-full rounded-vx-md border border-vx-line bg-vx-surface p-3 text-left transition-colors hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                        >
                          <p className={`text-vx-label font-semibold ${item.tone === 'r' ? 'text-vx-risk-r-fg' : 'text-vx-risk-a-fg'}`}>{item.detail}</p>
                          <p className="mt-1 text-vx-body font-medium text-vx-ink">{item.label}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </VxCard>
            </section>
            <section aria-labelledby="tender-summary-title">
              <VxCard padding="md" variant="raised">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="tender-summary-title" className="text-vx-heading font-semibold text-vx-ink">Tender summary</h2>
                  <Radio className="h-4 w-4 text-vx-accent" aria-hidden="true" />
                </div>
                {tower.isLoading ? (
                  <p className="mt-4 text-vx-body text-vx-ink-2">Loading tender status…</p>
                ) : (
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-vx-body">
                    <div>
                      <dt className="text-vx-label text-vx-ink-2">Active offers</dt>
                      <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-vx-ink">{tower.funnel?.metrics.active_tenders_count ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-vx-label text-vx-ink-2">Margin review</dt>
                      <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-vx-ink">{tower.funnel?.metrics.pending_margin_review_count ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-vx-label text-vx-ink-2">Win rate</dt>
                      <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-vx-ink">{tower.funnel ? `${tower.funnel.metrics.auto_tender_win_rate}%` : '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-vx-label text-vx-ink-2">Avg. acceptance</dt>
                      <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-vx-ink">{tower.funnel ? `${tower.funnel.metrics.avg_acceptance_minutes}m` : '—'}</dd>
                    </div>
                  </dl>
                )}
                <button
                  type="button"
                  onClick={() => openTower()}
                  className="mt-4 inline-flex min-h-11 items-center gap-1 rounded-vx-sm text-vx-body font-semibold text-vx-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                >
                  Open tender workflow <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </VxCard>
            </section>
          </aside>
        </div>
      </div>
      <LoadAssignmentModal isOpen={Boolean(assigningLoad)} onClose={() => setAssigningLoad(null)} onAssigned={() => { void today.refetch(); }} loadId={assigningLoad?.id} initialLoadNumber={assigningLoad?.load_number} />
    </div>
  );
}
