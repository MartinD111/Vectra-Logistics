'use client';

import React, { useState } from 'react';
import { useLoadSpotPostings, usePublishLoadToSpot, useWithdrawLoadFromSpot } from '@/lib/hooks/useSpotMarket';
import { Globe, Plus, CheckCircle, RotateCcw, XCircle, AlertTriangle, ExternalLink, Loader2, Play } from 'lucide-react';
import type { TenderStageLoad } from '@/lib/api/tendering.api';

interface SpotExchangePostingsCardProps {
  load: TenderStageLoad;
}

export function SpotExchangePostingsCard({ load }: SpotExchangePostingsCardProps) {
  const { data: postings, isLoading, isError, refetch } = useLoadSpotPostings(load.id);
  const publishMutation = usePublishLoadToSpot();
  const withdrawMutation = useWithdrawLoadFromSpot();

  const [isPublishing, setIsPublishing] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<'timocom' | 'transporeon'>('timocom');
  const [customRate, setCustomRate] = useState<string>(load.target_rate?.toString() || '');

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPublishing(true);
    try {
      await publishMutation.mutateAsync({
        loadId: load.id,
        payload: { provider: selectedProvider, rate_eur: parseFloat(customRate) }
      });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleWithdraw = async (provider: string) => {
    try {
      await withdrawMutation.mutateAsync({ loadId: load.id, provider });
    } catch (err) {
      console.error(err);
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 rounded-xl border border-slate-200 bg-white flex justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin text-purple-600 mr-2" />
        <span className="text-xs text-slate-500 font-medium">Loading Spot Exchanges...</span>
      </div>
    );
  }

  return (
    <div id="spot-exchanges-section" className="p-4 rounded-xl border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card shadow-sm space-y-4">
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 flex items-center justify-center">
          <Globe className="w-4 h-4 text-purple-600 dark:text-purple-400" />
        </div>
        <div>
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider block">Spot Exchanges</span>
          <span className="text-[11px] text-slate-400">Manage external spot postings</span>
        </div>
      </div>

      {postings && postings.length > 0 ? (
        <div className="space-y-3">
          {postings.map(p => (
            <div key={p.id} className="p-3 rounded-lg border border-slate-200 dark:border-dark-border bg-slate-50 dark:bg-slate-900/50 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase">
                  <span>{p.provider}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    p.status === 'published' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-slate-200 text-slate-800 border border-slate-300'
                  }`}>
                    {p.status}
                  </span>
                </div>
                {p.status === 'published' && (
                  <button onClick={() => handleWithdraw(p.provider)} className="text-[10px] text-rose-600 hover:underline font-semibold flex items-center gap-1">
                    <XCircle className="w-3 h-3" /> Withdraw
                  </button>
                )}
              </div>
              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mt-1">
                <span className="font-mono">Posted Rate: €{p.posted_rate_eur || 'N/A'}</span>
                <span className="text-[10px]">ID: {p.external_posting_id}</span>
              </div>
              {p.error_message && (
                <div className="text-xs text-rose-600 p-2 bg-rose-50 rounded mt-1 border border-rose-100">
                  <AlertTriangle className="w-3 h-3 inline mr-1" />{p.error_message}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="text-xs text-slate-500 bg-slate-50 p-4 rounded-lg text-center border border-dashed border-slate-200">
          No active spot postings.
        </div>
      )}

      <form onSubmit={handlePublish} className="pt-3 border-t border-slate-100 flex flex-col gap-2">
        <span className="text-[11px] font-bold text-slate-700">Publish New Posting</span>
        <div className="flex gap-2 text-xs">
          <select value={selectedProvider} onChange={e => setSelectedProvider(e.target.value as any)} className="border p-1.5 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-purple-500">
            <option value="timocom">TIMOCOM</option>
            <option value="transporeon">TRANSPOREON</option>
          </select>
          <input type="number" placeholder="Rate €" value={customRate} onChange={e => setCustomRate(e.target.value)} className="border p-1.5 rounded-lg w-24 flex-1 bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-purple-500" required step="any" min="0" />
          <button type="submit" disabled={isPublishing} className="bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg font-medium flex items-center gap-1 shadow-sm transition-colors disabled:opacity-50">
            {isPublishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />} Publish
          </button>
        </div>
      </form>
    </div>
  );
}
