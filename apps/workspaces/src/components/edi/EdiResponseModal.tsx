'use client';

import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  FileCode,
  Sparkles,
  Truck,
} from 'lucide-react';
import type { CollectionRecord } from '@/lib/api/records.api';
import { useProcess990 } from '@/lib/hooks/useEdi';

interface EdiResponseModalProps {
  isOpen: boolean;
  onClose: () => void;
  load: CollectionRecord | null;
  onProcessed?: () => void;
}

export function EdiResponseModal({
  isOpen,
  onClose,
  load,
  onProcessed,
}: EdiResponseModalProps) {
  const [activeTab, setActiveTab] = useState<'simulate' | 'raw'>('simulate');
  const [rawEdi, setRawEdi] = useState('');
  const [action, setAction] = useState<'A' | 'D'>('A');
  const [declineReason, setDeclineReason] = useState('No available tractors for requested schedule');
  const [carrierNotes, setCarrierNotes] = useState('Confirmed driver and trailer reservation');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const processMutation = useProcess990();

  if (!isOpen || !load) return null;

  const loadProps = load.props || {};
  const loadNumber = (loadProps.load_number as string) || `LD-${load.id.slice(0, 8).toUpperCase()}`;
  const scac = (loadProps.tender_carrier_scac as string) || (loadProps.carrier as string) || 'VECT';

  const handleSimulate = async () => {
    setErrorMessage(null);
    try {
      const now = new Date();
      const yyyymmdd = now.toISOString().slice(0, 10).replace(/-/g, '');
      const ctrlNum = String(Date.now()).slice(-4);
      const isaCtrl = ctrlNum.padStart(9, '0');

      const remarks = action === 'A' ? carrierNotes : declineReason;

      // Construct compliant ANSI X12 990
      const generated990 = [
        `ISA*00*          *00*          *ZZ*${scac.padEnd(15, ' ')}*ZZ*VECTRAPLATFORM *${now.toISOString().slice(2, 10).replace(/-/g, '')}*1200*U*00401*${isaCtrl}*0*P*:~`,
        `GS*GF*${scac}*VECTRAPLATFORM*${yyyymmdd}*1200*${ctrlNum}*X*004010~`,
        `ST*990*${ctrlNum}~`,
        `B1*${scac}*${loadNumber}*${yyyymmdd}*${action}~`,
        `N9*CN*CR-${loadNumber}~`,
        remarks ? `K1*${remarks}~` : '',
        `SE*${remarks ? '6' : '5'}*${ctrlNum}~`,
        `GE*1*${ctrlNum}~`,
        `IEA*1*${isaCtrl}~`,
      ]
        .filter(Boolean)
        .join('\n');

      await processMutation.mutateAsync(generated990);
      if (onProcessed) onProcessed();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to process carrier 990 response');
    }
  };

  const handleRawSubmit = async () => {
    setErrorMessage(null);
    if (!rawEdi.trim()) {
      setErrorMessage('Please enter raw EDI 990 text');
      return;
    }
    try {
      await processMutation.mutateAsync(rawEdi);
      if (onProcessed) onProcessed();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to process carrier 990 response');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                Process Carrier Response (EDI 990)
              </h2>
              <p className="text-xs text-muted-foreground">
                Load #{loadNumber} • Carrier SCAC: {scac}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-border bg-muted/10 px-6 pt-2">
          <button
            onClick={() => setActiveTab('simulate')}
            className={`flex items-center gap-1.5 pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'simulate'
                ? 'border-primary text-primary font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Simulate Response
          </button>
          <button
            onClick={() => setActiveTab('raw')}
            className={`flex items-center gap-1.5 pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors ${
              activeTab === 'raw'
                ? 'border-primary text-primary font-semibold'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <FileCode className="h-3.5 w-3.5" />
            Paste Raw EDI 990
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {errorMessage && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 flex items-start gap-2.5 text-destructive text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeTab === 'simulate' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-foreground mb-2">
                  Carrier Tender Decision (B104)
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setAction('A')}
                    className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold transition-all ${
                      action === 'A'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500 shadow-sm'
                        : 'border-border bg-card text-muted-foreground hover:border-border/80'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Accept Tender (990-A)
                  </button>

                  <button
                    type="button"
                    onClick={() => setAction('D')}
                    className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold transition-all ${
                      action === 'D'
                        ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500 shadow-sm'
                        : 'border-border bg-card text-muted-foreground hover:border-border/80'
                    }`}
                  >
                    <XCircle className="h-4 w-4" />
                    Decline Tender (990-D)
                  </button>
                </div>
              </div>

              {action === 'A' ? (
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Acceptance Notes (K1 Remarks)
                  </label>
                  <input
                    type="text"
                    value={carrierNotes}
                    onChange={(e) => setCarrierNotes(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    placeholder="e.g. Confirmed driver assignment"
                  />
                  <span className="text-[10px] text-muted-foreground mt-1 block">
                    Accepting advances draft loads to <span className="font-semibold text-foreground">assigned</span>.
                  </span>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Rejection Reason (K1 Remarks)
                  </label>
                  <input
                    type="text"
                    value={declineReason}
                    onChange={(e) => setDeclineReason(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                    placeholder="e.g. Capacity unavailable"
                  />
                  <span className="text-[10px] text-muted-foreground mt-1 block">
                    Declining marks load as <span className="font-semibold text-rose-500">declined</span> so dispatchers can re-tender.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-foreground">
                Raw ANSI ASC X12 990 Message
              </label>
              <textarea
                value={rawEdi}
                onChange={(e) => setRawEdi(e.target.value)}
                rows={7}
                placeholder="ISA*...~ST*990*...~B1*SCAC*LOAD*DATE*A~SE*...~"
                className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-inner"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-6 py-4 bg-muted/30">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={processMutation.isPending}
            onClick={activeTab === 'simulate' ? handleSimulate : handleRawSubmit}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white transition-colors shadow disabled:opacity-50 ${
              action === 'A' || activeTab === 'raw'
                ? 'bg-primary hover:bg-primary/90'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {processMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : action === 'A' || activeTab === 'raw' ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <XCircle className="h-3.5 w-3.5" />
            )}
            <span>
              {activeTab === 'simulate'
                ? action === 'A'
                  ? 'Submit Acceptance (990-A)'
                  : 'Submit Decline (990-D)'
                : 'Process Inbound 990'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
