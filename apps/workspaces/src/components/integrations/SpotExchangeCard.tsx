'use client';

import React, { useState } from 'react';
import {
  Server,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Settings,
  Zap,
  Loader2,
  Lock,
  ShieldCheck,
  Radio,
  FlaskConical,
} from 'lucide-react';
import {
  SpotProvider,
  SpotMarketConfigSummary,
} from '@/lib/api/spot-market.api';
import {
  useSpotMarketConfig,
  useTestSpotMarketConnection,
} from '@/lib/hooks/useSpotMarket';
import SpotExchangeModal from './SpotExchangeModal';

function formatTimestamp(value: string | null): string {
  if (!value) return 'Never tested';
  const d = new Date(value);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' on ' + d.toLocaleDateString();
}

interface SpotExchangeCardProps {
  provider: SpotProvider;
}

export default function SpotExchangeCard({ provider }: SpotExchangeCardProps) {
  const { data: config, isLoading, isError } = useSpotMarketConfig(provider);
  const testMutation = useTestSpotMarketConnection();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [inlineFeedback, setInlineFeedback] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const isTimocom = provider === 'timocom';
  const title = isTimocom ? 'Timocom Freight Exchange' : 'Transporeon Network';
  const description = isTimocom
    ? 'Access European road freight capacity, spot market rate intelligence, and order publishing.'
    : 'Real-time spot rate benchmarks and automated overflow carrier tendering on Transporeon.';

  const handleQuickTest = async () => {
    setInlineFeedback(null);
    try {
      const res = await testMutation.mutateAsync(provider);
      setInlineFeedback({
        success: res.success,
        message: res.success
          ? `Connection verified (${res.latency_ms}ms)`
          : res.message,
      });
    } catch (err: any) {
      setInlineFeedback({
        success: false,
        message: err?.message || 'Connection test failed',
      });
    }
  };

  if (isLoading) {
    return (
      <div className="saas-card flex items-center justify-center p-8 text-gray-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2 text-indigo-500" />
        Loading exchange integration...
      </div>
    );
  }

  const isConfigured = Boolean(config?.is_configured);
  const status = config?.status || 'unconfigured';
  const environment = config?.environment || 'mock';

  return (
    <>
      <div className="saas-card flex flex-col justify-between gap-4 border border-gray-200 dark:border-dark-border hover:border-indigo-300 dark:hover:border-indigo-800/60 transition-all duration-200">
        <div>
          {/* Header Row */}
          <div className="flex items-start justify-between gap-3 mb-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40 flex items-center justify-center shrink-0">
                <Server className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white text-base leading-snug">
                  {title}
                </h3>
                <span className="text-[10px] font-mono text-gray-400 dark:text-gray-500 uppercase tracking-wider">
                  Provider: {provider}
                </span>
              </div>
            </div>
            <span className="shrink-0 text-[9px] font-bold tracking-widest uppercase text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40 px-2 py-1 rounded-lg">
              Exchange API
            </span>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 mb-4 leading-relaxed">
            {description}
          </p>

          {/* Badges Row */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            {/* Status Badge */}
            {status === 'connected' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/40">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Connected
              </span>
            )}
            {status === 'error' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/40">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                Error
              </span>
            )}
            {status === 'unconfigured' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600 border border-gray-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                <Clock className="w-3.5 h-3.5 text-gray-400" />
                Unconfigured
              </span>
            )}

            {/* Environment Badge */}
            {environment === 'mock' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/40">
                <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                Simulation Mode
              </span>
            )}
            {environment === 'sandbox' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800/40">
                Sandbox / Test
              </span>
            )}
            {environment === 'production' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/40">
                Live Production
              </span>
            )}

            {/* Security Badge */}
            {isConfigured && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                <ShieldCheck className="w-3 h-3 text-indigo-500" />
                AES-256
              </span>
            )}
          </div>

          {/* Health check info */}
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mb-2">
            Last verified: <span className="font-mono text-gray-700 dark:text-gray-300">{formatTimestamp(config?.last_health_check_at ?? null)}</span>
          </div>

          {/* Inline Feedback or Last Error */}
          {inlineFeedback && (
            <div
              className={`p-2 rounded-lg text-xs mb-3 flex items-center gap-1.5 ${
                inlineFeedback.success
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300'
              }`}
            >
              {inlineFeedback.success ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{inlineFeedback.message}</span>
            </div>
          )}
          {!inlineFeedback && config?.last_error && (
            <div className="p-2 rounded-lg text-xs mb-3 bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{config.last_error}</span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-3 border-t border-gray-100 dark:border-dark-border mt-auto">
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold border border-gray-200 dark:border-dark-border bg-white dark:bg-slate-800 text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors shadow-sm"
          >
            <Settings className="w-3.5 h-3.5 text-gray-500" />
            Configure
          </button>

          <button
            onClick={handleQuickTest}
            disabled={testMutation.isPending}
            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold border border-gray-200 dark:border-dark-border bg-gray-50 dark:bg-slate-900/50 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
            title="Test Exchange Connection"
          >
            {testMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
            ) : (
              <Zap className="w-3.5 h-3.5 text-amber-500" />
            )}
            Test
          </button>
        </div>
      </div>

      {/* Configuration Modal */}
      <SpotExchangeModal
        provider={provider}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        config={config}
      />
    </>
  );
}
