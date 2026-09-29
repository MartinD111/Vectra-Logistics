'use client';

import React, { useState } from 'react';
import {
  X,
  Clock,
  ArrowRight,
  FastForward,
  PlusCircle,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Mail,
  RotateCcw,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import type { TenderStageLoad } from '@/lib/api/tendering.api';
import { useLoadTenders, useDispatchPacket } from '@/lib/hooks/useControlTower';
import { RateIntelligenceCard } from './RateIntelligenceCard';
import { SpotExchangePostingsCard } from './SpotExchangePostingsCard';

interface TenderDetailDrawerProps {
  load: TenderStageLoad | null;
  isOpen: boolean;
  onClose: () => void;
  onForceTimeout?: (tenderId: string) => Promise<any>;
  onExtendTimeout?: (tenderId: string, minutes: number) => Promise<any>;
  onWithdraw?: (loadId: string) => Promise<any>;
  onApproveMargin?: (loadId: string) => Promise<any>;
  onStartWaterfall?: (loadId: string) => Promise<any>;
}

export function TenderDetailDrawer({
  load,
  isOpen,
  onClose,
  onForceTimeout,
  onExtendTimeout,
  onWithdraw,
  onApproveMargin,
  onStartWaterfall,
}: TenderDetailDrawerProps) {
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: tenders, isLoading: isTendersLoading } = useLoadTenders(load?.id);
  const { data: packet, isLoading: isPacketLoading } = useDispatchPacket(load?.id);

  if (!isOpen || !load) return null;

  const activeTender = tenders?.find((t) => t.status === 'offered') || load.active_tender;

  const handleForceTimeout = async () => {
    if (!activeTender || !onForceTimeout) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      await onForceTimeout(activeTender.id);
    } catch (err: any) {
      setActionError(err.message || 'Failed to force timeout');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleExtend = async (minutes = 15) => {
    if (!activeTender || !onExtendTimeout) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      await onExtendTimeout(activeTender.id, minutes);
    } catch (err: any) {
      setActionError(err.message || 'Failed to extend timeout');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleWithdraw = async () => {
    if (!onWithdraw) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      await onWithdraw(load.id);
    } catch (err: any) {
      setActionError(err.message || 'Failed to withdraw tender');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleApproveMargin = async () => {
    if (!onApproveMargin) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      await onApproveMargin(load.id);
    } catch (err: any) {
      setActionError(err.message || 'Failed to approve margin');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleStartWaterfall = async () => {
    if (!onStartWaterfall) return;
    setIsActionLoading(true);
    setActionError(null);
    try {
      await onStartWaterfall(load.id);
    } catch (err: any) {
      setActionError(err.message || 'Failed to start waterfall');
    } finally {
      setIsActionLoading(false);
    }
  };

  // Helper to generate plain-language explanations of tender events
  const renderPlainLanguageAudit = (t: any) => {
    const carrierName = t.carrier_name || t.carrier_scac || 'Carrier';
    const offeredTime = new Date(t.offered_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    const respondedTime = t.responded_at
      ? new Date(t.responded_at).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

    if (t.status === 'offered') {
      const deadline = new Date(t.expires_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `Offer #${t.rank_order} dispatched to ${carrierName} (Rank ${t.rank_order}). Active ${t.timeout_minutes}-minute response window started at ${offeredTime} (expires ${deadline}).`;
    }

    if (t.status === 'accepted') {
      return `Tender accepted by ${carrierName} at ${respondedTime}. Rate Confirmation PDF & EDI 204 automatically dispatched to carrier.`;
    }

    if (t.status === 'expired') {
      if (t.error_message === 'FORCE_TIMEOUT_DISPATCHER_OVERRIDE') {
        return `Dispatcher manually triggered timeout override at ${respondedTime}. Offer to ${carrierName} expired and waterfall advanced immediately.`;
      }
      return `Timeout expired without response after ${t.timeout_minutes} minutes at ${respondedTime}. Offer to ${carrierName} closed and cascaded to next ranked carrier.`;
    }

    if (t.status === 'rejected') {
      const reasonText = t.error_message ? ` (Reason: "${t.error_message}")` : '';
      return `Offer declined by ${carrierName} at ${respondedTime}${reasonText}. Immediate waterfall cascade triggered.`;
    }

    if (t.status === 'cancelled' || t.status === 'withdrawn') {
      return `Tender offer to ${carrierName} manually withdrawn by dispatcher at ${respondedTime}. Routed to manual review queue.`;
    }

    if (t.status === 'spot_published') {
      const provider = t.carrier_name || 'Exchange';
      return `Published to Spot Market (${provider}) at ${offeredTime}.`;
    }

    if (t.status === 'spot_withdrawn') {
      const provider = t.carrier_name || 'Exchange';
      return `Withdrawn from Spot Market (${provider}) at ${offeredTime}.`;
    }

    return `Tender status updated to '${t.status}' at ${offeredTime}.`;
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-lg bg-white dark:bg-dark-card border-l border-slate-200 dark:border-dark-border shadow-2xl flex flex-col transform transition-transform duration-300">
      {/* Header */}
      <div className="p-4 border-b border-slate-200 dark:border-dark-border flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {load.load_number}
            </h2>
            <span
              className={`px-2 py-0.5 rounded text-xs font-semibold ${
                load.approval_status === 'pending_review'
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                  : load.tender_status === 'accepted'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300'
              }`}
            >
              {load.tender_status.toUpperCase()}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1">
            <span>{load.origin}</span>
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{load.destination}</span>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {actionError && (
        <div className="mx-4 mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 dark:bg-rose-950/40 dark:border-rose-800/40 dark:text-rose-300">
          {actionError}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Financial & Operational Summary */}
        <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/80 dark:border-dark-border">
          <div>
            <span className="text-[11px] font-medium text-slate-500">Margin</span>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
              <span>{load.margin_percent.toFixed(1)}%</span>
              {load.margin_percent < 15 && (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              )}
            </div>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500">Rate (Agreed / Target)</span>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              €{load.agreed_rate || load.target_rate || 0}
            </div>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500">Cargo Weight</span>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {load.cargo_weight ? `${load.cargo_weight.toLocaleString()} kg` : 'FTL'}
            </div>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500">Approval Status</span>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 capitalize">
              {load.approval_status}
            </div>
          </div>
        </div>

        {/* Live Rate Intelligence (SPOT-02) */}
        <RateIntelligenceCard
          loadId={load.id}
          agreedRevenue={load.agreed_rate}
          targetRate={load.target_rate}
        />

        {/* Spot Exchanges */}
        <SpotExchangePostingsCard load={load} />

        {/* Operational Intervention Actions Section */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-dark-border bg-white dark:bg-dark-card shadow-sm space-y-2.5">
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
            Operational Manual Overrides
          </span>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {activeTender && (
              <>
                <button
                  onClick={handleForceTimeout}
                  disabled={isActionLoading}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/40 transition-colors disabled:opacity-50"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>Skip to Next Carrier</span>
                </button>
                <button
                  onClick={() => handleExtend(15)}
                  disabled={isActionLoading}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900/40 transition-colors disabled:opacity-50"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Extend (+15m)</span>
                </button>
                <button
                  onClick={handleWithdraw}
                  disabled={isActionLoading}
                  className="col-span-2 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Withdraw Active Tender</span>
                </button>
              </>
            )}

            {load.approval_status === 'pending_review' && (
              <button
                onClick={handleApproveMargin}
                disabled={isActionLoading}
                className="col-span-2 flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-600 text-white shadow-sm transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Approve Margin & Start Waterfall</span>
              </button>
            )}

            {(load.tender_status === 'manual_review' ||
              load.tender_status === 'withdrawn' ||
              load.approval_reason === 'WATERFALL_EXHAUSTED' ||
              load.tender_status === 'unoffered') && (
              <button
                onClick={handleStartWaterfall}
                disabled={isActionLoading}
                className="col-span-2 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-primary hover:bg-primary-600 text-white shadow-sm transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restart Waterfall Tendering</span>
              </button>
            )}
          </div>
        </div>

        {/* Dispatch Packet Info (Rate Con + BOL) */}
        {packet && (
          <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <FileText className="w-4 h-4" />
                <span>Rate Confirmation Packet ({packet.rate_con_number})</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                {packet.status.toUpperCase()}
              </span>
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <Mail className="w-3.5 h-3.5" />
              <span>Transmitted to carrier via Microsoft Graph API Outlook Sent Sync</span>
            </div>
          </div>
        )}

        {/* Plain-Language Audit Trail Timeline */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
              Autonomous Tendering Audit Trail
            </span>
            <span className="text-[11px] text-slate-400">
              {tenders?.length || 0} recorded event{tenders?.length === 1 ? '' : 's'}
            </span>
          </div>

          {isTendersLoading ? (
            <div className="flex items-center justify-center py-8 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
              Loading audit timeline...
            </div>
          ) : tenders && tenders.length > 0 ? (
            <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
              {tenders.map((t, index) => {
                const isAccepted = t.status === 'accepted';
                const isOffered = t.status === 'offered';
                const isExpired = t.status === 'expired';
                const isRejected = t.status === 'rejected';
                const isSpotPublish = t.status === 'spot_published';
                const isSpotWithdraw = t.status === 'spot_withdrawn';

                let dotColor = 'bg-slate-400';
                if (isAccepted) dotColor = 'bg-emerald-500 ring-4 ring-emerald-100 dark:ring-emerald-950';
                else if (isOffered) dotColor = 'bg-indigo-500 animate-pulse ring-4 ring-indigo-100 dark:ring-indigo-950';
                else if (isExpired) dotColor = 'bg-amber-500';
                else if (isRejected) dotColor = 'bg-rose-500';
                else if (isSpotPublish) dotColor = 'bg-purple-500 ring-4 ring-purple-100 dark:ring-purple-950';
                else if (isSpotWithdraw) dotColor = 'bg-purple-300';

                return (
                  <div key={t.id} className="relative text-xs">
                    <span
                      className={`absolute -left-6 top-1.5 w-2.5 h-2.5 rounded-full flex items-center justify-center ${dotColor}`}
                    >
                      {(isSpotPublish || isSpotWithdraw) && (
                        <div className="absolute inset-0 m-auto w-1 h-1 bg-white rounded-full"></div>
                      )}
                    </span>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {renderPlainLanguageAudit(t)}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {new Date(t.offered_at).toLocaleString()}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-900/30 rounded-xl border border-dashed border-slate-200 dark:border-dark-border">
              No tender offers dispatched yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
