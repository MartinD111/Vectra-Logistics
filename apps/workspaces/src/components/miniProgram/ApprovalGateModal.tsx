'use client';

import React from 'react';
import { AlertTriangle, CheckCircle, XCircle } from 'lucide-react';

export interface ApprovalGateModalProps {
  isOpen: boolean;
  blockName: string;
  approvalReason: string;
  actionPayload?: Record<string, unknown>;
  onApprove: () => void;
  onReject: () => void;
}

export function ApprovalGateModal({
  isOpen,
  blockName,
  approvalReason,
  actionPayload = {},
  onApprove,
  onReject,
}: ApprovalGateModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-xl border border-amber-500/30 bg-slate-900 text-slate-100 shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-white">Human Approval Required</h3>
            <p className="text-sm text-slate-400 mt-1">
              Step <span className="font-mono text-amber-300 font-medium">{blockName}</span> involves an external or high-risk action.
            </p>
          </div>
        </div>

        {/* Reason Box */}
        <div className="rounded-lg border border-amber-500/20 bg-amber-950/20 p-4 text-sm text-amber-200 space-y-1">
          <div className="font-semibold text-xs uppercase tracking-wider text-amber-400">Approval Reason</div>
          <div>{approvalReason || 'This step modifies external system state or performs data deletion/external API calls.'}</div>
        </div>

        {/* Payload Preview */}
        {Object.keys(actionPayload).length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Action Payload Preview</div>
            <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-400 overflow-x-auto max-h-40">
              {JSON.stringify(actionPayload, null, 2)}
            </pre>
          </div>
        )}

        {/* Action Controls */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onReject}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-rose-300 bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/50 rounded-lg transition-colors"
          >
            <XCircle className="w-4 h-4" />
            Reject & Halt Run
          </button>
          <button
            type="button"
            onClick={onApprove}
            className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-lg shadow-emerald-950/50 transition-colors"
          >
            <CheckCircle className="w-4 h-4" />
            Approve & Continue
          </button>
        </div>
      </div>
    </div>
  );
}
