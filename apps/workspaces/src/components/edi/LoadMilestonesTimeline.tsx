'use client';

import React from 'react';
import {
  Clock,
  MapPin,
  AlertTriangle,
  CheckCircle2,
  Radio,
  Truck,
  ArrowRight,
  ShieldAlert,
  Calendar,
} from 'lucide-react';
import { useLoadMilestones } from '@/lib/hooks/useEdi';
import type { TrackingMilestone } from '@/lib/api/edi.api';

interface LoadMilestonesTimelineProps {
  loadId: string;
  milestones?: TrackingMilestone[];
  onSendStatusClick?: () => void;
}

function getBadgeStyle(code: string, isException: boolean) {
  if (isException || code === 'SD') {
    return {
      badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
      dot: 'bg-rose-500 ring-rose-500/20',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />,
    };
  }
  switch (code) {
    case 'D1':
      return {
        badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        dot: 'bg-emerald-500 ring-emerald-500/20',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
      };
    case 'AF':
      return {
        badge: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
        dot: 'bg-blue-500 ring-blue-500/20',
        icon: <Truck className="w-3.5 h-3.5 text-blue-400" />,
      };
    case 'X3':
      return {
        badge: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
        dot: 'bg-cyan-500 ring-cyan-500/20',
        icon: <MapPin className="w-3.5 h-3.5 text-cyan-400" />,
      };
    case 'X1':
      return {
        badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        dot: 'bg-amber-500 ring-amber-500/20',
        icon: <MapPin className="w-3.5 h-3.5 text-amber-400" />,
      };
    case 'X6':
      return {
        badge: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
        dot: 'bg-indigo-500 ring-indigo-500/20',
        icon: <Radio className="w-3.5 h-3.5 text-indigo-400" />,
      };
    default:
      return {
        badge: 'bg-zinc-800 text-zinc-300 border-zinc-700',
        dot: 'bg-zinc-500 ring-zinc-500/20',
        icon: <Clock className="w-3.5 h-3.5 text-zinc-400" />,
      };
  }
}

function formatTimestamp(isoStr?: string): { formatted: string; relative: string } {
  if (!isoStr) return { formatted: 'Unknown', relative: '' };
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return { formatted: isoStr, relative: '' };

    const formatted = d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    let relative = '';
    if (diffSec < 60) relative = 'just now';
    else if (diffSec < 3600) relative = `${Math.floor(diffSec / 60)}m ago`;
    else if (diffSec < 86400) relative = `${Math.floor(diffSec / 3600)}h ago`;
    else relative = `${Math.floor(diffSec / 86400)}d ago`;

    return { formatted, relative };
  } catch {
    return { formatted: isoStr, relative: '' };
  }
}

export function LoadMilestonesTimeline({
  loadId,
  milestones: initialMilestones,
  onSendStatusClick,
}: LoadMilestonesTimelineProps) {
  const { data: remoteData, isLoading } = useLoadMilestones(loadId);

  const milestones = initialMilestones || remoteData?.milestones || [];
  const exceptionFlag = remoteData?.exceptionFlag;
  const exceptionReason = remoteData?.exceptionReason;

  if (isLoading && milestones.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-border bg-card/50 text-xs text-muted-foreground flex items-center justify-center gap-2">
        <Clock className="w-4 h-4 animate-spin text-primary" />
        Loading tracking milestones...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Exception Banner if active */}
      {exceptionFlag && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-start gap-2.5 text-xs text-rose-300">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-semibold text-rose-400 block">Active Transit Exception</span>
            <span className="text-zinc-300">{exceptionReason || 'Carrier reported shipment delay'}</span>
          </div>
        </div>
      )}

      {/* Timeline List */}
      {milestones.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-border bg-muted/20 text-center space-y-2">
          <Radio className="w-8 h-8 mx-auto text-muted-foreground/50" />
          <div className="text-xs font-medium text-foreground">No tracking milestones recorded</div>
          <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
            Milestones update automatically when inbound carrier EDI 214 messages are received or when stop arrivals/departures are dispatched.
          </p>
          {onSendStatusClick && (
            <button
              type="button"
              onClick={onSendStatusClick}
              className="mt-2 text-xs text-blue-500 hover:text-blue-400 font-medium inline-flex items-center gap-1"
            >
              Send outbound status (EDI 214) <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      ) : (
        <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
          {milestones.map((m, idx) => {
            const style = getBadgeStyle(m.code, m.exception);
            const { formatted, relative } = formatTimestamp(m.timestamp);

            return (
              <div key={m.id || idx} className="relative group">
                {/* Dot */}
                <div
                  className={`absolute -left-6 top-1 w-3.5 h-3.5 rounded-full ring-4 ${style.dot} transition`}
                />

                {/* Card */}
                <div className="p-3.5 rounded-xl border border-border bg-card text-xs space-y-2 hover:border-zinc-700 transition shadow-sm">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wider ${style.badge}`}
                      >
                        {style.icon}
                        {m.code}
                      </span>
                      <span className="font-semibold text-foreground text-xs">{m.description}</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 font-mono">
                      <span>{formatted}</span>
                      {relative && <span className="text-zinc-500">({relative})</span>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                    {m.location ? (
                      <span className="flex items-center gap-1 text-zinc-300">
                        <MapPin className="w-3 h-3 text-zinc-400" />
                        {m.location}
                      </span>
                    ) : (
                      <span className="italic text-zinc-500">Location unspecified</span>
                    )}

                    <span className="text-[10px] text-zinc-500 font-mono">
                      Source: {m.source || 'EDI 214'}
                    </span>
                  </div>

                  {m.exception && m.reason && (
                    <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                      <span>{m.reason}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
