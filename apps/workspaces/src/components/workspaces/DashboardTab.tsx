'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import { AlertCircle, ArrowRight, Clock3, FileSpreadsheet, LayoutTemplate, Loader2, RefreshCw, Truck } from 'lucide-react';
import { fleetApi } from '@/lib/api/fleet.api';
import type { FleetVehicle } from '@/lib/api/fleet.api';
import { summarizeFleetVehicles } from '@/lib/workspaces/dashboardSummary';

type WorkspaceTabId = 'templates' | 'excel-tool' | 'fleet';

export default function DashboardTab({ onNavigateToTab }: { onNavigateToTab: (tab: WorkspaceTabId) => void }) {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const automationsHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/automations') : '/automations';
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [loadingFleet, setLoadingFleet] = useState(true);
  const [fleetError, setFleetError] = useState(false);

  const loadFleet = useCallback(async () => {
    setLoadingFleet(true);
    setFleetError(false);
    try {
      setVehicles(await fleetApi.listVehicles());
    } catch {
      setFleetError(true);
    } finally {
      setLoadingFleet(false);
    }
  }, []);

  useEffect(() => {
    void loadFleet();
  }, [loadFleet]);

  const fleetSummary = summarizeFleetVehicles(vehicles);

  return (
    <div className="space-y-7 pb-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600 dark:text-primary-400">Workspace</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">Dashboard</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Jump back into the tools and records you use here.</p>
        </div>
        <Link href={automationsHref} className="saas-button !w-auto inline-flex items-center justify-center gap-2 px-4">
          Automations <ArrowRight size={16} />
        </Link>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(290px,1fr)]">
        <div className="space-y-6">
          <section aria-labelledby="workspace-shortcuts-heading" className="saas-card">
            <div className="mb-4">
              <h3 id="workspace-shortcuts-heading" className="text-base font-semibold text-gray-900 dark:text-white">Quick access</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Open a workspace area.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <button type="button" onClick={() => onNavigateToTab('excel-tool')} className="group rounded-xl border border-gray-200 p-4 text-left transition hover:border-primary-300 hover:bg-primary-50/50 dark:border-slate-700 dark:hover:border-primary-700 dark:hover:bg-primary-900/10">
                <span className="inline-flex rounded-lg bg-blue-50 p-2 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300"><FileSpreadsheet size={18} /></span>
                <span className="mt-3 block text-sm font-semibold text-gray-900 group-hover:text-primary-700 dark:text-white dark:group-hover:text-primary-300">Excel Automation</span>
                <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">Transform spreadsheet data</span>
              </button>
              <button type="button" onClick={() => onNavigateToTab('templates')} className="group rounded-xl border border-gray-200 p-4 text-left transition hover:border-primary-300 hover:bg-primary-50/50 dark:border-slate-700 dark:hover:border-primary-700 dark:hover:bg-primary-900/10">
                <span className="inline-flex rounded-lg bg-violet-50 p-2 text-violet-700 dark:bg-violet-900/20 dark:text-violet-300"><LayoutTemplate size={18} /></span>
                <span className="mt-3 block text-sm font-semibold text-gray-900 group-hover:text-primary-700 dark:text-white dark:group-hover:text-primary-300">Templates</span>
                <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">Browse saved workflow templates</span>
              </button>
              <button type="button" onClick={() => onNavigateToTab('fleet')} className="group rounded-xl border border-gray-200 p-4 text-left transition hover:border-primary-300 hover:bg-primary-50/50 dark:border-slate-700 dark:hover:border-primary-700 dark:hover:bg-primary-900/10">
                <span className="inline-flex rounded-lg bg-emerald-50 p-2 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300"><Truck size={18} /></span>
                <span className="mt-3 block text-sm font-semibold text-gray-900 group-hover:text-primary-700 dark:text-white dark:group-hover:text-primary-300">My Fleet</span>
                <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">View saved vehicle inventory</span>
              </button>
            </div>
          </section>

          <section aria-labelledby="recent-activity-heading" className="saas-card">
            <div className="flex items-center gap-2">
              <Clock3 size={17} className="text-gray-400" aria-hidden="true" />
              <h3 id="recent-activity-heading" className="text-base font-semibold text-gray-900 dark:text-white">Recent activity</h3>
            </div>
            <p className="mt-3 rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-500 dark:bg-slate-800 dark:text-gray-400">
              Recent tool usage is not tracked in this workspace yet.
            </p>
          </section>
        </div>

        <section aria-labelledby="fleet-snapshot-heading" className="saas-card h-fit">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id="fleet-snapshot-heading" className="text-base font-semibold text-gray-900 dark:text-white">Fleet snapshot</h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">From saved vehicle records</p>
            </div>
            <button type="button" onClick={() => void loadFleet()} disabled={loadingFleet} aria-label="Refresh fleet summary" className="rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
              <RefreshCw size={16} className={loadingFleet ? 'animate-spin' : ''} />
            </button>
          </div>

          {loadingFleet ? (
            <div role="status" className="mt-6 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
              <Loader2 size={17} className="animate-spin" /> Loading fleet…
            </div>
          ) : fleetError ? (
            <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
              <p className="flex items-center gap-2"><AlertCircle size={16} /> Fleet summary could not be loaded.</p>
              <button type="button" onClick={() => void loadFleet()} className="mt-2 font-semibold underline">Try again</button>
            </div>
          ) : (
            <dl className="mt-5 divide-y divide-gray-100 dark:divide-slate-700">
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-gray-600 dark:text-gray-400">Vehicles</dt>
                <dd className="text-lg font-semibold tabular-nums text-gray-900 dark:text-white">{fleetSummary.vehicleCount}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-gray-600 dark:text-gray-400">Payload capacity</dt>
                <dd className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{fleetSummary.payloadCapacityKg.toLocaleString()} kg</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-gray-600 dark:text-gray-400">Volume capacity</dt>
                <dd className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{fleetSummary.volumeCapacityM3.toLocaleString()} m³</dd>
              </div>
            </dl>
          )}

          <button type="button" onClick={() => onNavigateToTab('fleet')} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary-600 hover:underline dark:text-primary-400">
            Open My Fleet <ArrowRight size={15} />
          </button>
        </section>
      </div>
    </div>
  );
}
