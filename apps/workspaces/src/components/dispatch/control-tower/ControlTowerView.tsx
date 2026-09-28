'use client';

import React, { useState } from 'react';
import { Search, RefreshCw, Radio, Loader2, Globe } from 'lucide-react';
import { useCurrentWorkspace } from '@/lib/hooks/useTenantWorkspace';
import { useControlTower } from '@/lib/hooks/useControlTower';
import type { TenderStageLoad } from '@/lib/api/tendering.api';
import { ControlTowerMetrics } from './ControlTowerMetrics';
import { ControlTowerFunnel } from './ControlTowerFunnel';
import { TenderDetailDrawer } from './TenderDetailDrawer';

export function ControlTowerView() {
  const { data: workspace } = useCurrentWorkspace();
  const companyId = workspace?.company_id;

  const {
    funnel,
    isLoading,
    isError,
    error,
    refetch,
    forceTimeout,
    withdrawTender,
    extendTimeout,
    approveMargin,
    startWaterfall,
  } = useControlTower(companyId);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLoad, setSelectedLoad] = useState<TenderStageLoad | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const handleCardClick = (load: TenderStageLoad) => {
    setSelectedLoad(load);
    setIsDrawerOpen(true);
  };

  const handleCloseDrawer = () => {
    setIsDrawerOpen(false);
    setSelectedLoad(null);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-transparent">
      {/* Action Bar: Title, Search, Refresh, Realtime Status */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-200 dark:border-dark-border">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40">
            <Radio className="w-5 h-5 text-indigo-600 dark:text-indigo-400 animate-pulse" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span>Autonomous Tendering Control Tower</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                Live
              </span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Real-time monitoring and manual intervention for waterfall tenders
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* Search Box */}
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search load, route, carrier..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Refresh Button */}
          <button
            onClick={() => refetch()}
            disabled={isLoading}
            title="Refresh Control Tower Funnel"
            className="p-2 rounded-lg border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          {/* Spot Market Exchanges Shortcut Link */}
          <a
            href="/integrations"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-sm whitespace-nowrap"
            title="Manage Freight Exchange Credentials & Rate Settings"
          >
            <Globe className="w-3.5 h-3.5 text-indigo-500" />
            <span className="hidden sm:inline">Spot Exchanges</span>
          </a>
        </div>
      </div>

      {isError && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-950/40 dark:border-rose-800/40 dark:text-rose-300">
          Failed to load control tower data: {(error as any)?.message || 'Unknown error'}. Please retry.
        </div>
      )}

      {/* Top Metrics Cards */}
      <ControlTowerMetrics metrics={funnel?.metrics} isLoading={isLoading} />

      {/* Funnel Board */}
      {isLoading && !funnel ? (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400 text-xs gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
          <span>Synchronizing autonomous tendering pipeline...</span>
        </div>
      ) : (
        <ControlTowerFunnel
          stages={funnel?.stages}
          searchQuery={searchQuery}
          onCardClick={handleCardClick}
          onForceTimeout={forceTimeout}
          onExtendTimeout={extendTimeout}
          onWithdraw={withdrawTender}
          onApproveMargin={approveMargin}
          onStartWaterfall={startWaterfall}
        />
      )}

      {/* Slide-over Detail & Override Drawer */}
      <TenderDetailDrawer
        load={selectedLoad}
        isOpen={isDrawerOpen}
        onClose={handleCloseDrawer}
        onForceTimeout={forceTimeout}
        onExtendTimeout={extendTimeout}
        onWithdraw={withdrawTender}
        onApproveMargin={approveMargin}
        onStartWaterfall={startWaterfall}
      />
    </div>
  );
}
