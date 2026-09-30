'use client';

import { useState, useEffect, useCallback } from 'react';
import { X, Play, Loader2, AlertCircle, CheckCircle2, ChevronRight, Award } from 'lucide-react';
import {
  RankingPreset,
  RankingWeights,
  RankedCandidateCarrier,
  tenderingApi,
} from '../../lib/api/tendering.api';
import { RankingPresetSelector, PRESET_CONFIGS } from './RankingPresetSelector';

export interface WaterfallInitiateModalProps {
  isOpen: boolean;
  onClose: () => void;
  loadId: string;
  loadNumber?: string;
  corridor?: string;
  equipmentRequired?: string;
  adrRequired?: boolean;
  onSuccess?: (tender: any) => void;
}

export function WaterfallInitiateModal({
  isOpen,
  onClose,
  loadId,
  loadNumber,
  corridor,
  equipmentRequired,
  adrRequired,
  onSuccess,
}: WaterfallInitiateModalProps) {
  const [selectedPreset, setSelectedPreset] = useState<RankingPreset>('balanced');
  const [selectedWeights, setSelectedWeights] = useState<RankingWeights>(
    PRESET_CONFIGS[0].weights
  );

  const [candidates, setCandidates] = useState<RankedCandidateCarrier[]>([]);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);
  const [candidateError, setCandidateError] = useState<string | null>(null);

  const [isLaunching, setIsLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Fetch candidate preview whenever load, preset, or weights change
  const fetchCandidatePreview = useCallback(
    async (preset: RankingPreset, weights: RankingWeights) => {
      if (!loadId) return;
      setIsLoadingCandidates(true);
      setCandidateError(null);
      try {
        const res = await tenderingApi.previewRanking(loadId, preset, weights);
        setCandidates(res.ranked_carriers || []);
      } catch (err) {
        setCandidateError((err as Error).message || 'Failed to fetch candidate preview');
      } finally {
        setIsLoadingCandidates(false);
      }
    },
    [loadId]
  );

  useEffect(() => {
    if (isOpen && loadId) {
      setLaunchError(null);
      setToastMessage(null);
      const timer = setTimeout(() => {
        fetchCandidatePreview(selectedPreset, selectedWeights);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [isOpen, loadId, selectedPreset, selectedWeights, fetchCandidatePreview]);

  if (!isOpen) return null;

  const handlePresetChange = (selection: { preset: RankingPreset; weights: RankingWeights }) => {
    setSelectedPreset(selection.preset);
    setSelectedWeights(selection.weights);
  };

  const handleLaunch = async () => {
    if (!loadId || candidates.length === 0) return;
    setIsLaunching(true);
    setLaunchError(null);

    try {
      const result = await tenderingApi.startWaterfall(loadId, {
        rankingPreset: selectedPreset,
        rankingWeights: selectedWeights,
        equipmentRequired,
        adrRequired,
      });

      const topCarrier = candidates[0];
      const carrierName =
        topCarrier?.carrier_name || result.carrier?.carrier_name || 'Carrier';
      const scac = topCarrier?.scac || result.carrier?.scac || 'N/A';

      setToastMessage(
        `Waterfall launched: Offer #1 dispatched to ${carrierName} (SCAC: ${scac})`
      );

      if (onSuccess) {
        onSuccess(result.tender || result);
      }

      // Close modal after brief success confirmation
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      setLaunchError(
        err.message || 'Failed to launch waterfall tendering sequence'
      );
    } finally {
      setIsLaunching(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 sm:p-6 md:p-8">
        <div
          className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between p-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  Configure & Preview Waterfall
                </h2>
                {loadNumber && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                    {loadNumber}
                  </span>
                )}
                {corridor && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    ({corridor})
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Select a ranking preset or customize criteria weights to generate the
                sequential carrier offering order.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Toast Notification Banner */}
            {toastMessage && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-3 text-emerald-800 dark:text-emerald-200 text-sm animate-in fade-in">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-medium">{toastMessage}</span>
              </div>
            )}

            {/* Error Banner */}
            {launchError && (
              <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-3 text-rose-800 dark:text-rose-200 text-sm">
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>{launchError}</span>
              </div>
            )}

            {/* Ranking Preset Selector */}
            <RankingPresetSelector
              value={selectedPreset}
              customWeights={selectedWeights}
              onChange={handlePresetChange}
            />

            {/* Live Candidate Ranking Section */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ranked Carrier Sequence ({candidates.length} Candidates)
                </h3>
                {isLoadingCandidates && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                    <span>Recalculating scores...</span>
                  </div>
                )}
              </div>

              {candidateError && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{candidateError}</span>
                </div>
              )}

              {/* Candidate List */}
              {candidates.length === 0 && !isLoadingCandidates ? (
                <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-2">
                  <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
                  <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No Eligible Carriers Found
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                    No active carriers matched the equipment and ADR requirements for this
                    load corridor. Please adjust load constraints or review carrier onboarding.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {candidates.map((cand, idx) => {
                    const isTop = idx === 0;
                    const composite = Math.round(cand.composite_score);
                    const scoreColor =
                      composite >= 90
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        : composite >= 80
                        ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                        : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30';

                    return (
                      <div
                        key={cand.carrier_id || idx}
                        className={`flex items-center justify-between p-3.5 rounded-xl border transition-all ${
                          isTop
                            ? 'border-blue-300 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {/* Rank badge */}
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                              isTop
                                ? 'bg-blue-600 text-white shadow-sm'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            #{cand.rank || idx + 1}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {cand.carrier_name || `Carrier ${cand.carrier_id.slice(0, 8)}`}
                              </span>
                              {cand.scac && (
                                <span className="px-1.5 py-0.5 rounded text-[11px] font-mono font-medium bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                                  {cand.scac}
                                </span>
                              )}
                              {isTop && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/50 px-2 py-0.5 rounded-full">
                                  <Award className="w-3 h-3" /> Offer #1
                                </span>
                              )}
                            </div>

                            {/* Sub-score Badges */}
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                OTD: {Math.round(cand.sub_scores?.on_time_score ?? 75)}%
                              </span>
                              <span className="text-slate-300 dark:text-slate-700">•</span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Accept: {Math.round(cand.sub_scores?.acceptance_score ?? 75)}%
                              </span>
                              <span className="text-slate-300 dark:text-slate-700">•</span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Cost: {Math.round(cand.sub_scores?.cost_score ?? 75)}%
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Composite score pill */}
                        <div className="text-right shrink-0 pl-3">
                          <div
                            className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-bold ${scoreColor}`}
                          >
                            Score: {composite}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
            <button
              type="button"
              onClick={onClose}
              disabled={isLaunching}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleLaunch}
              disabled={isLaunching || candidates.length === 0}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-semibold shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLaunching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Dispatching...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Launch Waterfall (Offer #1)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
