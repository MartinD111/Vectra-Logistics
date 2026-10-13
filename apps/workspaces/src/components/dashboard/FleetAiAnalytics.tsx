'use client';

import { useState } from 'react';
import {
  BarChart2, ChevronDown, ChevronUp, Download, LineChart as LineIcon, Loader2, PieChart as PieIcon,
  Send, Sparkles,
} from 'lucide-react';
import {
  Bar, BarChart, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis,
  YAxis,
} from 'recharts';
import { useAiComplete } from '@/lib/hooks/useAi';
import { useTelematics } from '@/lib/hooks/useFleet';
import {
  getFleetAnalyticsState, isAiConfigured, runFleetAiAnalysis, type AiChartResponse,
} from '@/lib/fleet/fleetAiAnalytics';
import { StatusNotice } from './FleetAiAnalyticsStatus';

const DEFAULT_PALETTE = ['#10b981', '#6366f1', '#f59e0b', '#f43f5e', '#0ea5e9', '#8b5cf6'];
const PROMPT_PILLS = [
  'Summarize the current vehicle readings',
  'Compare reported fuel levels and speeds',
  'Which vehicles are currently idling?',
];

export function FleetAiAnalytics() {
  const [expanded, setExpanded] = useState(true);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiChartResponse | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const {
    data: snapshot,
    isLoading: telemetryLoading,
    isError: telemetryError,
    refetch: refetchTelematics,
  } = useTelematics();
  const {
    complete,
    config: aiConfig,
    isLoading: aiConfigLoading,
    error: aiConfigError,
    refetch: refetchAiConfig,
  } = useAiComplete();

  const telemetryState = getFleetAnalyticsState(telemetryLoading, telemetryError, snapshot);
  const aiReady = isAiConfigured(aiConfig);

  const handleQuery = async (queryText?: string) => {
    const question = (queryText ?? query).trim();
    if (!question || telemetryState !== 'live' || !snapshot || !aiReady) return;
    if (queryText) setQuery(queryText);

    setLoading(true);
    setResult(null);
    setAnalysisError(null);
    try {
      setResult(await runFleetAiAnalysis(question, snapshot, complete));
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : 'Fleet analysis failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `fleet-ai-analysis-${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const aiStatus = telemetryState === 'demo'
    ? 'Demo data'
    : telemetryState === 'loading' || aiConfigLoading
      ? 'Checking availability'
      : telemetryState === 'error' || telemetryState === 'unavailable' || aiConfigError
        ? 'Unavailable'
        : telemetryState === 'empty'
          ? 'No live readings'
          : aiReady ? 'AI ready' : 'AI not configured';

  return (
    <section className="w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition dark:border-dark-border dark:bg-dark-card">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full select-none items-center justify-between bg-gray-50/60 px-5 py-3.5 text-left transition hover:bg-gray-100/60 dark:bg-slate-800/40 dark:hover:bg-slate-800/80"
      >
        <span className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 font-bold text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <Sparkles className="h-4 w-4" />
          </span>
          <span>
            <span className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
              Fleet AI Analytics
              <span className="rounded-full border border-gray-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-gray-600 dark:border-slate-700 dark:bg-slate-900 dark:text-gray-300">
                {aiStatus}
              </span>
            </span>
            <span className="block text-xs text-gray-500 dark:text-gray-400">
              Analyze confirmed current vehicle readings
            </span>
          </span>
        </span>
        {expanded ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
      </button>

      {expanded && (
        <div className="space-y-4 p-5">
          {telemetryState !== 'live' ? (
            <StatusNotice state={telemetryState} onRetry={() => { void refetchTelematics(); }} />
          ) : aiConfigLoading ? (
            <div role="status" className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-gray-300">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking AI configuration…
            </div>
          ) : aiConfigError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
              <span>AI availability could not be checked.</span>
              <button type="button" onClick={() => { void refetchAiConfig(); }} className="rounded-md border border-current/20 bg-white px-3 py-1.5 text-xs font-semibold dark:bg-slate-900">Retry</button>
            </div>
          ) : !aiReady ? (
            <div role="status" className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700 dark:border-slate-800 dark:bg-slate-900/40 dark:text-gray-300">
              AI is not configured for this workspace. Ask an administrator to enable a provider.
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') void handleQuery(); }}
                    placeholder="Ask about the current live vehicle readings…"
                    aria-label="Ask AI about live fleet readings"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/50 px-4 py-2.5 text-sm text-gray-900 transition placeholder:text-gray-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-dark-border dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleQuery()}
                  disabled={loading || !query.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-40"
                >
                  {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  <span>{loading ? 'Analyzing…' : 'Analyze'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="mr-1 text-[11px] font-medium text-gray-400">Suggested queries:</span>
                {PROMPT_PILLS.map((pill) => (
                  <button
                    key={pill}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleQuery(pill)}
                    className="rounded-lg border border-gray-200/60 bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700 transition hover:bg-gray-200 disabled:opacity-50 dark:border-dark-border/60 dark:bg-slate-800 dark:text-gray-300 dark:hover:bg-slate-700"
                  >
                    {pill}
                  </button>
                ))}
              </div>

              {analysisError && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/20 dark:text-red-300">
                  <span>{analysisError}</span>
                  <button type="button" onClick={() => void handleQuery()} className="rounded-md border border-current/20 px-3 py-1.5 font-semibold">Retry analysis</button>
                </div>
              )}

              {result && (
                <div className="mt-4 space-y-4 border-t border-gray-100 pt-4 dark:border-dark-border">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
                        {result.chartType === 'bar' && <BarChart2 className="h-4 w-4 text-emerald-500" />}
                        {result.chartType === 'line' && <LineIcon className="h-4 w-4 text-indigo-500" />}
                        {result.chartType === 'pie' && <PieIcon className="h-4 w-4 text-amber-500" />}
                        {result.title}
                      </h4>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{result.summary}</p>
                    </div>
                    <button type="button" onClick={handleExport} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-600 transition hover:bg-gray-50 dark:border-dark-border dark:text-gray-300 dark:hover:bg-slate-800">
                      <Download className="h-3.5 w-3.5" /> Export
                    </button>
                  </div>

                  <div className="h-64 w-full rounded-xl border border-gray-100 bg-gray-50/50 p-2 dark:border-dark-border/40 dark:bg-slate-900/40">
                    <ResponsiveContainer width="100%" height="100%">
                      {result.chartType === 'bar' ? (
                        <BarChart data={result.data}>
                          <XAxis dataKey={result.xAxisKey || 'name'} stroke="#888888" fontSize={11} />
                          <YAxis stroke="#888888" fontSize={11} />
                          <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '12px' }} />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          {result.dataKeys.map((entry, index) => <Bar key={entry.key} dataKey={entry.key} name={entry.label} fill={entry.color || DEFAULT_PALETTE[index % DEFAULT_PALETTE.length]} radius={[4, 4, 0, 0]} />)}
                        </BarChart>
                      ) : result.chartType === 'line' ? (
                        <LineChart data={result.data}>
                          <XAxis dataKey={result.xAxisKey || 'name'} stroke="#888888" fontSize={11} />
                          <YAxis stroke="#888888" fontSize={11} />
                          <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '12px' }} />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          {result.dataKeys.map((entry, index) => <Line key={entry.key} type="monotone" dataKey={entry.key} name={entry.label} stroke={entry.color || DEFAULT_PALETTE[index % DEFAULT_PALETTE.length]} strokeWidth={2} dot={{ r: 3 }} />)}
                        </LineChart>
                      ) : (
                        <PieChart>
                          <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '12px' }} />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          <Pie data={result.data} dataKey={result.dataKeys[0].key} nameKey={result.xAxisKey || 'name'} cx="50%" cy="50%" outerRadius={80} label>
                            {result.data.map((entry, index) => <Cell key={`cell-${index}`} fill={(entry.color as string) || DEFAULT_PALETTE[index % DEFAULT_PALETTE.length]} />)}
                          </Pie>
                        </PieChart>
                      )}
                    </ResponsiveContainer>
                  </div>

                  {result.insights.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-gray-100 bg-gray-50/70 p-3.5 dark:border-dark-border/40 dark:bg-slate-800/50">
                      <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">Key dispatcher insights</div>
                      <ul className="list-inside list-disc space-y-1 text-xs text-gray-600 dark:text-gray-400">
                        {result.insights.map((insight, index) => <li key={index}>{insight}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
