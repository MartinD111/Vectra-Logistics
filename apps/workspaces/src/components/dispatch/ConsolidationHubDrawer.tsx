'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  RefreshCw,
  X,
  Layers,
  Route,
  TrendingUp,
  Gauge,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Eye,
  EyeOff,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Search,
} from 'lucide-react';
import {
  ltlApi,
  LtlSuggestion,
  LtlBundle,
  LtlBundleStop,
  PartialLoad,
  RoutePreviewData,
  calculateCapacityPercent,
  getCapacityColor,
  buildPreviewRouteFromBundle,
  buildPreviewRouteFromSuggestion,
} from '@/lib/api/ltl.api';
import { StopSequenceEditor } from './StopSequenceEditor';

export interface ConsolidationHubDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activePreviewId?: string | null;
  onPreviewRoute: (preview: RoutePreviewData) => void;
  onClearPreview: () => void;
  onCommitSuccess?: () => void;
}

export function ConsolidationHubDrawer({
  isOpen,
  onClose,
  activePreviewId,
  onPreviewRoute,
  onClearPreview,
  onCommitSuccess,
}: ConsolidationHubDrawerProps) {
  const [activeTab, setActiveTab] = useState<'insertions' | 'bundles'>('insertions');
  const [searchQuery, setSearchQuery] = useState('');
  const [minMarginFilter, setMinMarginFilter] = useState<number>(0);

  const [suggestions, setSuggestions] = useState<LtlSuggestion[]>([]);
  const [bundles, setBundles] = useState<LtlBundle[]>([]);
  const [partials, setPartials] = useState<PartialLoad[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isBundling, setIsBundling] = useState(false);

  const [committingId, setCommittingId] = useState<string | null>(null);
  const [commitError, setCommitError] = useState<{
    id: string;
    message: string;
    isCreditRisk: boolean;
  } | null>(null);
  const [commitSuccess, setCommitSuccess] = useState<string | null>(null);

  const [expandedBundleId, setExpandedBundleId] = useState<string | null>(null);
  const [customBundleStops, setCustomBundleStops] = useState<Record<string, LtlBundleStop[]>>({});

  // Load initial suggestions and partials
  const loadData = async () => {
    setIsLoading(true);
    setCommitError(null);
    try {
      const [suggs, parts] = await Promise.all([
        ltlApi.listSuggestions().catch(() => []),
        ltlApi.listPartials().catch(() => []),
      ]);
      setSuggestions(suggs);
      setPartials(parts);
    } catch (err) {
      console.error('Failed to load LTL consolidation data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen]);

  const handleScanInsertions = async () => {
    setIsScanning(true);
    setCommitError(null);
    try {
      const updated = await ltlApi.scan();
      setSuggestions(updated);
    } catch (err) {
      console.error('Failed to scan corridor insertions:', err);
    } finally {
      setIsScanning(false);
    }
  };

  const handleRunBundler = async () => {
    setIsBundling(true);
    setCommitError(null);
    try {
      const createdBundles = await ltlApi.bundle({
        max_detour_pct: 30,
        max_shipments_per_bundle: 5,
      });
      setBundles(createdBundles);
    } catch (err) {
      console.error('Failed to generate freight bundles:', err);
    } finally {
      setIsBundling(false);
    }
  };

  const handleBundleStopsReorder = (bundleId: string, reordered: LtlBundleStop[]) => {
    setCustomBundleStops((prev) => ({
      ...prev,
      [bundleId]: reordered,
    }));

    // If currently previewing this bundle, sync update immediately to map
    const targetBundle = bundles.find((b) => b.bundle_id === bundleId);
    if (targetBundle && activePreviewId === `bundle-${bundleId}`) {
      const updatedPreview = buildPreviewRouteFromBundle({
        ...targetBundle,
        stops: reordered,
      });
      onPreviewRoute(updatedPreview);
    }
  };

  const handleCommitSuggestion = async (s: LtlSuggestion) => {
    setCommittingId(s.id);
    setCommitError(null);
    setCommitSuccess(null);
    try {
      await ltlApi.applySuggestion(s.id);
      setCommitSuccess(`Consolidation confirmed. Multi-stop load dispatched for ${s.route_label}.`);
      onCommitSuccess?.();
      if (activePreviewId === `suggestion-${s.id}`) {
        onClearPreview();
      }
      setTimeout(() => {
        setSuggestions((prev) => prev.filter((item) => item.id !== s.id));
        setCommitSuccess(null);
      }, 2000);
    } catch (err: any) {
      const is403 =
        err?.status === 403 ||
        String(err).includes('403') ||
        String(err?.message || '').toLowerCase().includes('credit');

      setCommitError({
        id: s.id,
        message: is403
          ? 'Dispatch assignment blocked. Client credit limit exceeded (403). Clear balance or obtain financial override to commit this consolidation.'
          : err instanceof Error
          ? err.message
          : 'Failed to commit consolidation.',
        isCreditRisk: is403,
      });
    } finally {
      setCommittingId(null);
    }
  };

  const handleCommitBundle = async (b: LtlBundle) => {
    setCommittingId(b.bundle_id);
    setCommitError(null);
    setCommitSuccess(null);
    const stopsToApply = customBundleStops[b.bundle_id] || b.stops;
    try {
      await ltlApi.applyBundle({
        shipment_ids: b.shipment_ids,
        stops: stopsToApply,
        metrics: b.metrics,
      });
      setCommitSuccess(
        `Bundle confirmed. New consolidated load dispatched for ${b.shipment_ids.length} shipments.`
      );
      onCommitSuccess?.();
      if (activePreviewId === `bundle-${b.bundle_id}`) {
        onClearPreview();
      }
      setTimeout(() => {
        setBundles((prev) => prev.filter((item) => item.bundle_id !== b.bundle_id));
        setCommitSuccess(null);
      }, 2000);
    } catch (err: any) {
      const is403 =
        err?.status === 403 ||
        String(err).includes('403') ||
        String(err?.message || '').toLowerCase().includes('credit');

      setCommitError({
        id: b.bundle_id,
        message: is403
          ? 'Dispatch assignment blocked. Client credit limit exceeded (403). Clear balance or obtain financial override to commit this consolidation.'
          : err instanceof Error
          ? err.message
          : 'Failed to commit freight bundle.',
        isCreditRisk: is403,
      });
    } finally {
      setCommittingId(null);
    }
  };

  // Filtered views
  const filteredSuggestions = useMemo(() => {
    return suggestions.filter((s) => {
      if (s.status !== 'suggested') return false;
      if (s.margin_eur < minMarginFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesRoute = s.route_label.toLowerCase().includes(q);
        const matchesCargo = s.partial_label.toLowerCase().includes(q);
        return matchesRoute || matchesCargo;
      }
      return true;
    });
  }, [suggestions, minMarginFilter, searchQuery]);

  const filteredBundles = useMemo(() => {
    return bundles.filter((b) => {
      if (b.metrics.margin_eur < minMarginFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesId = b.bundle_id.toLowerCase().includes(q);
        const matchesStops = b.stops.some((st) =>
          st.location_name.toLowerCase().includes(q)
        );
        return matchesId || matchesStops;
      }
      return true;
    });
  }, [bundles, minMarginFilter, searchQuery]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-background/80 backdrop-blur-sm flex justify-end transition-all">
      <div className="relative w-full max-w-2xl bg-card border-l border-border shadow-2xl h-full flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-card shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <span>LTL Consolidation Hub</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                  AI Optimization
                </span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Real-time corridor optimization, detour heuristics & freight bundling
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition disabled:opacity-50"
              title="Refresh Opportunities"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition"
              title="Close Drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-6 pt-3 pb-2 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center p-1 rounded-lg bg-muted/60 border border-border/80 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('insertions')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md font-medium transition ${
                  activeTab === 'insertions'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Route className="w-3.5 h-3.5 text-indigo-500" />
                <span>Ranked Insertions</span>
                <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                  {filteredSuggestions.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('bundles');
                  if (bundles.length === 0 && !isBundling) {
                    handleRunBundler();
                  }
                }}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md font-medium transition ${
                  activeTab === 'bundles'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-indigo-500" />
                <span>Freight Bundles</span>
                <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                  {filteredBundles.length}
                </span>
              </button>
            </div>

            {/* Quick Trigger Action Button */}
            {activeTab === 'insertions' ? (
              <button
                type="button"
                onClick={handleScanInsertions}
                disabled={isScanning}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition disabled:opacity-50"
              >
                {isScanning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Scan Corridors</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunBundler}
                disabled={isBundling}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition disabled:opacity-50"
              >
                {isBundling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Run Freight Bundler</span>
              </button>
            )}
          </div>

          {/* Search & Filter Row */}
          <div className="flex items-center gap-3 mt-3">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search routes or cargo..."
                className="w-full pl-8 pr-3 py-1.5 rounded-md border border-border bg-background text-foreground text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <select
              value={minMarginFilter}
              onChange={(e) => setMinMarginFilter(Number(e.target.value))}
              aria-label="Filter opportunities by minimum margin"
              className="px-2.5 py-1.5 rounded-md border border-border bg-background text-foreground text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value={0}>All Margins</option>
              <option value={200}>&gt; €200 Net Margin</option>
              <option value={500}>&gt; €500 Net Margin</option>
              <option value={1000}>&gt; €1,000 Net Margin</option>
            </select>
          </div>
        </div>

        {/* Global Feedback Messages */}
        {commitSuccess && (
          <div className="mx-6 mt-4 p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2 animate-in fade-in shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="font-medium">{commitSuccess}</span>
          </div>
        )}

        {/* Card Content List */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              <p className="text-xs">Analyzing live corridors and capacity...</p>
            </div>
          ) : activeTab === 'insertions' ? (
            filteredSuggestions.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-border rounded-xl bg-muted/20">
                <Route className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
                <h4 className="text-sm font-semibold text-foreground">No Ranked Insertions Available</h4>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1">
                  Click &ldquo;Scan Corridors&rdquo; above to run heuristic LTL matching across all active loads and unassigned shipments.
                </p>
              </div>
            ) : (
              filteredSuggestions.map((s) => {
                const isCommitting = committingId === s.id;
                const partialRecord = partials.find((p) => p.id === s.partial_load_id);
                const previewData = buildPreviewRouteFromSuggestion(s, [], partialRecord);
                const isPreviewActive = activePreviewId === previewData.id;

                // Multi-dimensional capacity calculations (Max: 24,000 kg, 33 EUR pallets, 90.0 m³)
                const usedWeight = Math.max(0, 24000 - (s.spare_after_kg ?? 5600));
                const usedPallets = Math.max(0, 33 - (s.spare_after_pallets ?? 7));
                const usedVolume = Math.max(0, 90.0 - (s.spare_after_volume_m3 ?? 21.5));

                const weightPct = calculateCapacityPercent(usedWeight, 24000);
                const palletsPct = calculateCapacityPercent(usedPallets, 33);
                const volumePct = calculateCapacityPercent(usedVolume, 90);

                const weightColor = getCapacityColor(weightPct);
                const palletsColor = getCapacityColor(palletsPct);
                const volumeColor = getCapacityColor(volumePct);

                return (
                  <div
                    key={s.id}
                    className={`p-4 rounded-xl border transition-all space-y-3 bg-card ${
                      isPreviewActive
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-lg'
                        : 'border-border hover:border-border/80 shadow-sm'
                    }`}
                  >
                    {/* Error Banner (403 Credit-Risk or General) */}
                    {commitError && commitError.id === s.id && (
                      <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2 animate-in fade-in">
                        <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 flex-1">
                          <p className="font-semibold">
                            {commitError.isCreditRisk ? 'Credit Limit Enforcement (403)' : 'Assignment Error'}
                          </p>
                          <p className="text-[11px] leading-relaxed">{commitError.message}</p>
                        </div>
                      </div>
                    )}

                    {/* Card Top: Route, Cargo, Score */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-foreground">{s.route_label}</h4>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                            Score: {s.score}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Co-load Cargo: <span className="font-medium text-foreground">{s.partial_label}</span>
                        </p>
                      </div>

                      {/* Net Margin Pill */}
                      <div className="text-right shrink-0">
                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold font-mono">
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>+€{s.margin_eur.toLocaleString()}</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">
                          Net Profit Margin
                        </p>
                      </div>
                    </div>

                    {/* Financial & Detour Breakdown */}
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-muted/40 border border-border/60 text-xs">
                      <div>
                        <span className="text-[10px] text-muted-foreground block">Revenue & Detour Cost</span>
                        <div className="flex items-center gap-2 mt-0.5 font-mono text-[11px]">
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            +€{s.added_revenue_eur.toLocaleString()}
                          </span>
                          <span className="text-muted-foreground">·</span>
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">
                            -€{(s.detour_cost_eur ?? 0).toLocaleString()}
                          </span>
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block">Detour Deviation</span>
                        <p className="font-semibold text-foreground mt-0.5 text-[11px] font-mono">
                          +{s.detour_km} km (+{s.detour_min}m, +{s.detour_pct ?? 0}%)
                        </p>
                      </div>
                    </div>

                    {/* Multi-Dimensional Capacity Utilization Gauges (D-03) */}
                    <div className="space-y-1.5 py-1 border-t border-border/60">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground font-medium flex items-center gap-1">
                          <Gauge className="w-3 h-3 text-muted-foreground/70" />
                          Capacity Utilization
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          Max: 24t · 33 EUR · 90m³
                        </span>
                      </div>

                      {/* Weight Progress Bar */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-muted-foreground">Weight ({weightPct.toFixed(0)}%)</span>
                          <span className={`font-semibold ${weightColor.text}`}>
                            {usedWeight.toLocaleString()} / 24,000 kg
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${weightColor.bg}`}
                            style={{ width: `${Math.min(weightPct, 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Pallets Progress Bar */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-muted-foreground">Pallets ({palletsPct.toFixed(0)}%)</span>
                          <span className={`font-semibold ${palletsColor.text}`}>
                            {usedPallets} / 33 EUR
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${palletsColor.bg}`}
                            style={{ width: `${Math.min(palletsPct, 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Volume Progress Bar */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-muted-foreground">Volume ({volumePct.toFixed(0)}%)</span>
                          <span className={`font-semibold ${volumeColor.text}`}>
                            {usedVolume.toFixed(1)} / 90.0 m³
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${volumeColor.bg}`}
                            style={{ width: `${Math.min(volumePct, 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center justify-between pt-2 border-t border-border/60">
                      <button
                        type="button"
                        onClick={() => {
                          if (isPreviewActive) {
                            onClearPreview();
                          } else {
                            onPreviewRoute(previewData);
                          }
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                          isPreviewActive
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {isPreviewActive ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Hide Preview</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview on Map</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isCommitting}
                        onClick={() => handleCommitSuggestion(s)}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition disabled:opacity-50"
                      >
                        {isCommitting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Zap className="w-3.5 h-3.5" />
                        )}
                        <span>Commit to Dispatch Queue</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : (
            // Freight Bundles Tab
            filteredBundles.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-border rounded-xl bg-muted/20">
                <Layers className="w-8 h-8 mx-auto text-muted-foreground/50 mb-2" />
                <h4 className="text-sm font-semibold text-foreground">No Freight Bundles Generated</h4>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1">
                  Click &ldquo;Run Freight Bundler&rdquo; to group compatible partials into high-density consolidated loads.
                </p>
              </div>
            ) : (
              filteredBundles.map((b) => {
                const isCommitting = committingId === b.bundle_id;
                const isExpanded = expandedBundleId === b.bundle_id;
                const currentStops = customBundleStops[b.bundle_id] || b.stops;
                const previewData = buildPreviewRouteFromBundle({
                  ...b,
                  stops: currentStops,
                });
                const isPreviewActive = activePreviewId === previewData.id;

                // Multi-dimensional capacity for bundle
                const usedWeight = 24000 - (b.legs?.[0]?.spare_weight_kg ?? 6000);
                const usedPallets = 33 - (b.legs?.[0]?.spare_pallets ?? 8);
                const usedVolume = 90.0 - (b.legs?.[0]?.spare_volume_m3 ?? 24.0);

                const weightPct = calculateCapacityPercent(usedWeight, 24000);
                const palletsPct = calculateCapacityPercent(usedPallets, 33);
                const volumePct = calculateCapacityPercent(usedVolume, 90);

                const weightColor = getCapacityColor(weightPct);
                const palletsColor = getCapacityColor(palletsPct);
                const volumeColor = getCapacityColor(volumePct);

                return (
                  <div
                    key={b.bundle_id}
                    className={`p-4 rounded-xl border transition-all space-y-3 bg-card ${
                      isPreviewActive
                        ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-lg'
                        : 'border-border hover:border-border/80 shadow-sm'
                    }`}
                  >
                    {/* Error Banner */}
                    {commitError && commitError.id === b.bundle_id && (
                      <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2 animate-in fade-in">
                        <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 flex-1">
                          <p className="font-semibold">
                            {commitError.isCreditRisk ? 'Credit Limit Enforcement (403)' : 'Bundle Error'}
                          </p>
                          <p className="text-[11px] leading-relaxed">{commitError.message}</p>
                        </div>
                      </div>
                    )}

                    {/* Card Header: Bundle Reference, Partials Count, Net Margin */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-foreground">
                            Bundle #{b.bundle_id.slice(0, 8)}
                          </h4>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                            {b.shipment_ids.length} shipments bundled
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Consolidated corridor: {currentStops.length} stops sequenced
                        </p>
                      </div>

                      {/* Net Margin Pill */}
                      <div className="text-right shrink-0">
                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold font-mono">
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>+€{b.metrics.margin_eur.toLocaleString()}</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">
                          Net Profit Margin
                        </p>
                      </div>
                    </div>

                    {/* Financials & Detour Stats */}
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-muted/40 border border-border/60 text-xs">
                      <div>
                        <span className="text-[10px] text-muted-foreground block">Total Revenue & Operating Cost</span>
                        <div className="flex items-center gap-2 mt-0.5 font-mono text-[11px]">
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            +€{b.metrics.total_revenue.toLocaleString()}
                          </span>
                          <span className="text-muted-foreground">·</span>
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">
                            -€{b.metrics.operating_cost.toLocaleString()}
                          </span>
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted-foreground block">Distance & Detour</span>
                        <p className="font-semibold text-foreground mt-0.5 text-[11px] font-mono">
                          {b.metrics.total_distance} km · +{b.metrics.detour_pct}% detour
                        </p>
                      </div>
                    </div>

                    {/* Capacity Gauges */}
                    <div className="space-y-1.5 py-1 border-t border-border/60">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground font-medium flex items-center gap-1">
                          <Gauge className="w-3 h-3 text-muted-foreground/70" />
                          Capacity Utilization
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          Max: 24t · 33 EUR · 90m³
                        </span>
                      </div>

                      {/* Weight Progress Bar */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-muted-foreground">Weight ({weightPct.toFixed(0)}%)</span>
                          <span className={`font-semibold ${weightColor.text}`}>
                            {usedWeight.toLocaleString()} / 24,000 kg
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${weightColor.bg}`}
                            style={{ width: `${Math.min(weightPct, 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Pallets Progress Bar */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-muted-foreground">Pallets ({palletsPct.toFixed(0)}%)</span>
                          <span className={`font-semibold ${palletsColor.text}`}>
                            {usedPallets} / 33 EUR
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${palletsColor.bg}`}
                            style={{ width: `${Math.min(palletsPct, 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Volume Progress Bar */}
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-muted-foreground">Volume ({volumePct.toFixed(0)}%)</span>
                          <span className={`font-semibold ${volumeColor.text}`}>
                            {usedVolume.toFixed(1)} / 90.0 m³
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${volumeColor.bg}`}
                            style={{ width: `${Math.min(volumePct, 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Accordion: Adjust Stop Sequence (D-04) */}
                    <div className="border-t border-border/60 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBundleId(isExpanded ? null : b.bundle_id)
                        }
                        className="flex items-center justify-between w-full py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition"
                      >
                        <span className="flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
                          Adjust Stop Sequence ({currentStops.length} stops)
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="pt-2 pb-1">
                          <StopSequenceEditor
                            stops={currentStops}
                            isDraftMode
                            onReorder={(reordered) =>
                              handleBundleStopsReorder(b.bundle_id, reordered)
                            }
                          />
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center justify-between pt-2 border-t border-border/60">
                      <button
                        type="button"
                        onClick={() => {
                          if (isPreviewActive) {
                            onClearPreview();
                          } else {
                            onPreviewRoute(previewData);
                          }
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                          isPreviewActive
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {isPreviewActive ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Hide Preview</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview on Map</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isCommitting}
                        onClick={() => handleCommitBundle(b)}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition disabled:opacity-50"
                      >
                        {isCommitting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Zap className="w-3.5 h-3.5" />
                        )}
                        <span>Commit to Dispatch Queue</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )
          )}
        </div>
      </div>
    </div>
  );
}

export default ConsolidationHubDrawer;
