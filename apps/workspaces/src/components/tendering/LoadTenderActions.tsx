'use client';

import { useState } from 'react';
import { Play, Settings2, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { tenderingApi, RankingPreset } from '../../lib/api/tendering.api';
import { WaterfallInitiateModal } from './WaterfallInitiateModal';

export interface LoadTenderActionsProps {
  loadId: string;
  loadNumber?: string;
  corridor?: string;
  equipmentRequired?: string;
  adrRequired?: boolean;
  savedPreset?: RankingPreset;
  onSuccess?: (tender: any) => void;
  className?: string;
}

export function LoadTenderActions({
  loadId,
  loadNumber,
  corridor,
  equipmentRequired,
  adrRequired,
  savedPreset = 'balanced',
  onSuccess,
  className = '',
}: LoadTenderActionsProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isQuickLaunching, setIsQuickLaunching] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const handleQuickLaunch = async () => {
    setIsQuickLaunching(true);
    setStatusMessage(null);
    setIsError(false);
    try {
      const result = await tenderingApi.startWaterfall(loadId, {
        rankingPreset: savedPreset,
        equipmentRequired,
        adrRequired,
      });
      setIsError(false);
      setStatusMessage(`Quick Launch Waterfall succeeded: Offer #1 dispatched (${savedPreset} preset).`);
      if (onSuccess) {
        onSuccess(result.tender || result);
      }
    } catch (err: any) {
      setIsError(true);
      setStatusMessage(err.message || 'Quick launch failed');
    } finally {
      setIsQuickLaunching(false);
    }
  };

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleQuickLaunch}
          disabled={isQuickLaunching}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
        >
          {isQuickLaunching ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Launching...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Quick Launch Waterfall</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
          title="Configure & Preview Waterfall"
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>Configure Waterfall</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`flex items-center gap-1.5 text-xs p-2 rounded-lg ${
            isError
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200'
          }`}
        >
          {isError ? (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{statusMessage}</span>
        </div>
      )}

      {isModalOpen && (
        <WaterfallInitiateModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          loadId={loadId}
          loadNumber={loadNumber}
          corridor={corridor}
          equipmentRequired={equipmentRequired}
          adrRequired={adrRequired}
          onSuccess={onSuccess}
        />
      )}
    </div>
  );
}
