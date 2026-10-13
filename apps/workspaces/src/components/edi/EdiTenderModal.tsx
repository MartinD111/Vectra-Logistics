'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Send,
  Copy,
  Check,
  Download,
  Truck,
  AlertCircle,
  Loader2,
  FileCode,
  ShieldCheck,
} from 'lucide-react';
import type { CollectionRecord } from '@/lib/api/records.api';
import { useGenerate204 } from '@/lib/hooks/useEdi';

interface EdiTenderModalProps {
  isOpen: boolean;
  onClose: () => void;
  load: CollectionRecord | null;
  onTendered?: () => void;
}

export function EdiTenderModal({
  isOpen,
  onClose,
  load,
  onTendered,
}: EdiTenderModalProps) {
  const loadProps = load?.props || {};
  const initialScac =
    (loadProps.tender_carrier_scac as string) ||
    (loadProps.carrier as string) ||
    'VECT';

  const [scac, setScac] = useState<string>(initialScac);
  const [paymentMethod, setPaymentMethod] = useState<'PP' | 'CC' | 'TP'>('PP');
  const [senderId, setSenderId] = useState<string>('VECTRAPLATFORM');
  const [receiverId, setReceiverId] = useState<string>(initialScac);
  const [copied, setCopied] = useState<boolean>(false);
  const [generatedEdi, setGeneratedEdi] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const generateMutation = useGenerate204();

  useEffect(() => {
    if (load) {
      const loadScac =
        (loadProps.tender_carrier_scac as string) ||
        (loadProps.carrier as string) ||
        'VECT';
      setScac(loadScac);
      setReceiverId(loadScac);
      setGeneratedEdi(null);
      setErrorMsg(null);
    }
  }, [load]);

  if (!isOpen || !load) return null;

  const loadNumber = (loadProps.load_number as string) || `LD-${load.id.slice(0, 8).toUpperCase()}`;

  const handlePreviewOrGenerate = async (transmit = false) => {
    setErrorMsg(null);
    try {
      const result = await generateMutation.mutateAsync({
        loadId: load.id,
        options: {
          carrierScac: scac.trim().toUpperCase(),
          senderId: senderId.trim(),
          receiverId: receiverId.trim(),
          paymentMethod,
        },
      });

      setGeneratedEdi(result.raw_edi);
      if (transmit) {
        if (onTendered) onTendered();
        setTimeout(() => {
          onClose();
        }, 800);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to generate EDI 204 load tender');
    }
  };

  const handleCopy = () => {
    if (!generatedEdi) return;
    navigator.clipboard.writeText(generatedEdi);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!generatedEdi) return;
    const blob = new Blob([generatedEdi], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `EDI_204_${loadNumber}.x12`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                Tender Load via Carrier EDI 204
              </h2>
              <p className="text-xs text-muted-foreground">
                Load #{loadNumber} • ANSI ASC X12 Release 004010 Motor Carrier Tender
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

        {/* Content */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {errorMsg && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 flex items-start gap-3 text-destructive text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Form Options */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                Carrier SCAC
              </label>
              <input
                type="text"
                value={scac}
                onChange={(e) => {
                  setScac(e.target.value);
                  setReceiverId(e.target.value);
                }}
                maxLength={4}
                placeholder="e.g. VECT, KNIN"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono uppercase focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="text-[10px] text-muted-foreground">
                Standard Carrier Alpha Code (2-4 characters)
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                Payment Method (B206)
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="PP">PP - Prepaid</option>
                <option value="CC">CC - Collect</option>
                <option value="TP">TP - Third Party</option>
              </select>
              <span className="text-[10px] text-muted-foreground">
                Freight charge settlement term
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                ISA Sender ID (ISA06)
              </label>
              <input
                type="text"
                value={senderId}
                onChange={(e) => setSenderId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1">
                ISA Receiver ID (ISA08)
              </label>
              <input
                type="text"
                value={receiverId}
                onChange={(e) => setReceiverId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          {/* EDI Preview Section */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <FileCode className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-medium">ANSI ASC X12 Preview</span>
              </div>
              {generatedEdi && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-muted/60 hover:bg-muted transition-colors"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-muted/60 hover:bg-muted transition-colors"
                  >
                    <Download className="h-3 w-3" />
                    .x12
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border/80 bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-300 overflow-x-auto max-h-56 select-all shadow-inner">
              {generatedEdi ? (
                <pre className="whitespace-pre">{generatedEdi}</pre>
              ) : (
                <div className="text-zinc-500 italic py-6 text-center">
                  Click &quot;Generate Preview&quot; below to build ANSI X12 segments from load specification.
                </div>
              )}
            </div>
          </div>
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

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={generateMutation.isPending}
              onClick={() => handlePreviewOrGenerate(false)}
              className="rounded-lg border border-border bg-background px-4 py-2 text-xs font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              {generateMutation.isPending && !generatedEdi ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Generating...
                </span>
              ) : (
                'Generate Preview'
              )}
            </button>

            <button
              type="button"
              disabled={generateMutation.isPending}
              onClick={() => handlePreviewOrGenerate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors shadow disabled:opacity-50"
            >
              {generateMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Transmit Tender (EDI 204)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
