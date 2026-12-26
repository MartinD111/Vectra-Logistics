'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Globe, Map, Radio, RefreshCw, Search } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useCurrentWorkspace } from '@/lib/hooks/useTenantWorkspace';
import { useControlTower } from '@/lib/hooks/useControlTower';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import type { TenderStageLoad } from '@/lib/api/tendering.api';
import { ControlTowerFunnel } from './ControlTowerFunnel';
import { ControlTowerMap } from './ControlTowerMap';
import { ControlTowerMetrics } from './ControlTowerMetrics';
import { TenderDetailDrawer } from './TenderDetailDrawer';

type TowerSurface = 'map' | 'tenders';

function TenderMonitoring() {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const integrationsHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/integrations') : '/integrations';
  const { data: workspace } = useCurrentWorkspace();
  const { funnel, isLoading, isError, error, refetch, forceTimeout, withdrawTender, extendTimeout, approveMargin, startWaterfall } = useControlTower(workspace?.company_id);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLoad, setSelectedLoad] = useState<TenderStageLoad | null>(null);

  return (
    <section aria-labelledby="tender-monitoring-title" className="mt-5">
      <div className="flex flex-col items-start justify-between gap-3 border-b border-vx-line pb-4 sm:flex-row sm:items-center">
        <div><h2 id="tender-monitoring-title" className="text-vx-heading font-semibold text-vx-ink">Tender monitoring</h2><p className="mt-1 text-vx-body text-vx-ink-2">Monitor waterfall tenders and make supported operational interventions.</p></div>
        <div className="flex w-full items-center gap-2 sm:w-auto"><label className="relative flex-1 sm:w-64"><Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-vx-ink-2" size={16} /><input type="search" aria-label="Search tenders" placeholder="Load, route, carrier" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} className="h-9 w-full rounded-vx-sm border border-vx-line bg-vx-canvas pl-9 pr-3 text-vx-body" /></label><button type="button" aria-label="Refresh tender monitoring" onClick={() => refetch()} disabled={isLoading} className="rounded-vx-sm border border-vx-line bg-vx-surface p-2 hover:bg-vx-surface-2 disabled:opacity-50"><RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} /></button><Link href={integrationsHref} className="inline-flex items-center gap-1 rounded-vx-sm border border-vx-line bg-vx-surface px-3 py-2 text-vx-label font-semibold hover:bg-vx-surface-2"><Globe size={15} aria-hidden="true" /><span className="hidden sm:inline">Spot exchanges</span></Link></div>
      </div>
      {isError ? <div role="alert" className="mt-4 rounded-vx-md border border-vx-risk-r-dot bg-vx-risk-r-bg p-3 text-vx-body text-vx-risk-r-fg">Tender monitoring could not be refreshed: {error instanceof Error ? error.message : 'Unknown error'}. <button type="button" onClick={() => refetch()} className="font-semibold underline">Retry</button></div> : null}
      <div className="mt-5"><ControlTowerMetrics metrics={funnel?.metrics} isLoading={isLoading} /></div>
      {isLoading && !funnel ? <p role="status" className="py-16 text-center text-vx-body text-vx-ink-2">Loading tender monitoring…</p> : <ControlTowerFunnel stages={funnel?.stages} searchQuery={searchQuery} onCardClick={setSelectedLoad} onForceTimeout={forceTimeout} onExtendTimeout={extendTimeout} onWithdraw={withdrawTender} onApproveMargin={approveMargin} onStartWaterfall={startWaterfall} />}
      <TenderDetailDrawer load={selectedLoad} isOpen={Boolean(selectedLoad)} onClose={() => setSelectedLoad(null)} onForceTimeout={forceTimeout} onExtendTimeout={extendTimeout} onWithdraw={withdrawTender} onApproveMargin={approveMargin} onStartWaterfall={startWaterfall} />
    </section>
  );
}

/** Map-first Tower route with the established tender workflow intentionally retained as a peer surface. */
export function ControlTowerView({ defaultSurface = 'tenders' }: { defaultSurface?: TowerSurface }) {
  const router = useRouter();
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const selectedSurface: TowerSurface = searchParams.get('view') === 'tenders' ? 'tenders' : defaultSurface;

  const selectSurface = (surface: TowerSurface) => {
    const next = new URLSearchParams(searchParams.toString());
    if (surface === defaultSurface) next.delete('view');
    else next.set('view', surface);
    router.replace(`/w/${encodeURIComponent(params.slug)}/tower${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vx-line pb-3">
        <h1 className="text-vx-heading font-semibold text-vx-ink">Control Tower</h1>
        <div role="tablist" aria-label="Control Tower surfaces" className="flex gap-2">
          <button type="button" role="tab" aria-selected={selectedSurface === 'map'} onClick={() => selectSurface('map')} className={`inline-flex min-h-11 items-center gap-2 rounded-vx-sm px-3 text-vx-body font-semibold ${selectedSurface === 'map' ? 'bg-vx-accent-soft text-vx-accent' : 'text-vx-ink-2 hover:bg-vx-surface-2'}`}><Map size={16} aria-hidden="true" /> Load map</button>
          <button type="button" role="tab" aria-selected={selectedSurface === 'tenders'} onClick={() => selectSurface('tenders')} className={`inline-flex min-h-11 items-center gap-2 rounded-vx-sm px-3 text-vx-body font-semibold ${selectedSurface === 'tenders' ? 'bg-vx-accent-soft text-vx-accent' : 'text-vx-ink-2 hover:bg-vx-surface-2'}`}><Radio size={16} aria-hidden="true" /> Tender monitoring</button>
        </div>
      </div>
      {selectedSurface === 'map' ? <div role="tabpanel" aria-label="Load map" className="mt-5"><ControlTowerMap /></div> : <div role="tabpanel" aria-label="Tender monitoring"><TenderMonitoring /></div>}
    </div>
  );
}
