'use client';

import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  FileUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Package,
  MapPin,
  Calendar,
} from 'lucide-react';
import { useImport204, useValidate204 } from '@/lib/hooks/useEdi';
import type { Validate204Response } from '@/lib/api/edi.api';

interface EdiImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: (loadId: string) => void;
}

export function EdiImportModal({
  isOpen,
  onClose,
  onImported,
}: EdiImportModalProps) {
  const [rawEdi, setRawEdi] = useState('');
  const [validationResult, setValidationResult] = useState<Validate204Response | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateMutation = useValidate204();
  const importMutation = useImport204();

  if (!isOpen) return null;

  const handleValidate = async (text: string) => {
    if (!text.trim()) {
      setValidationResult(null);
      return;
    }
    try {
      const result = await validateMutation.mutateAsync(text);
      setValidationResult(result);
    } catch (err: any) {
      setErrorMessage(err.message || 'Validation request failed');
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setRawEdi(val);
    setErrorMessage(null);
    if (val.trim().length > 30) {
      handleValidate(val);
    } else {
      setValidationResult(null);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setRawEdi(content);
        handleValidate(content);
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setErrorMessage(null);
    if (!rawEdi.trim()) {
      setErrorMessage('Please paste or upload an EDI 204 document');
      return;
    }

    try {
      const result = await importMutation.mutateAsync(rawEdi);
      if (onImported) {
        onImported(result.load_id);
      }
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to import EDI 204 document');
    }
  };

  const summary = validationResult?.summary;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <FileUp className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                Import Inbound EDI 204 Load Tender
              </h2>
              <p className="text-xs text-muted-foreground">
                Parse ANSI ASC X12 tender from shipper into Load and Stops records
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
          {errorMessage && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 flex items-start gap-3 text-destructive text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Upload and Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">
                Raw ANSI ASC X12 EDI Text
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-medium"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload .x12 / .edi File
              </button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                accept=".x12,.edi,.txt"
                className="hidden"
              />
            </div>

            <textarea
              value={rawEdi}
              onChange={handleTextChange}
              rows={6}
              placeholder="Paste raw ANSI X12 204 starting with ISA* or ST*204*..."
              className="w-full rounded-xl border border-border bg-background p-3.5 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-inner"
            />
          </div>

          {/* Live Syntax Validation Preview */}
          {validationResult && (
            <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {validationResult.valid ? (
                    <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Valid ANSI X12 204 Document</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 text-xs font-semibold">
                      <AlertCircle className="h-4 w-4" />
                      <span>Validation Issues Detected</span>
                    </div>
                  )}
                </div>
                <span className="text-[11px] text-muted-foreground font-mono">
                  {validationResult.validation.segmentCount} segments
                </span>
              </div>

              {/* Errors & Warnings */}
              {validationResult.validation.errors.length > 0 && (
                <div className="text-xs text-destructive space-y-1 bg-destructive/10 p-2.5 rounded-lg">
                  {validationResult.validation.errors.map((e, idx) => (
                    <p key={idx}>• {e}</p>
                  ))}
                </div>
              )}

              {/* Parsed Summary Card */}
              {summary && (
                <div className="grid grid-cols-3 gap-3 pt-2">
                  <div className="rounded-lg bg-card border border-border p-2.5">
                    <span className="text-[10px] uppercase font-semibold text-muted-foreground">
                      Load Number
                    </span>
                    <p className="text-xs font-bold text-foreground truncate mt-0.5">
                      {summary.shipment_id || 'N/A'}
                    </p>
                    <span className="text-[10px] text-muted-foreground">
                      SCAC: {summary.scac || 'VECT'}
                    </span>
                  </div>

                  <div className="rounded-lg bg-card border border-border p-2.5">
                    <span className="text-[10px] uppercase font-semibold text-muted-foreground">
                      Gross Weight
                    </span>
                    <p className="text-xs font-bold text-foreground mt-0.5">
                      {summary.total_weight ? `${summary.total_weight.toLocaleString()} kg` : '24,000 kg'}
                    </p>
                    <span className="text-[10px] text-muted-foreground">
                      {summary.charge ? `€${summary.charge.toLocaleString()}` : 'Standard Rate'}
                    </span>
                  </div>

                  <div className="rounded-lg bg-card border border-border p-2.5">
                    <span className="text-[10px] uppercase font-semibold text-muted-foreground">
                      Stops Count
                    </span>
                    <p className="text-xs font-bold text-foreground mt-0.5">
                      {summary.stops_count} sequenced stops
                    </p>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                      Ready to sequence
                    </span>
                  </div>
                </div>
              )}

              {/* Stops list preview */}
              {summary?.stops && summary.stops.length > 0 && (
                <div className="pt-2 border-t border-border space-y-1.5">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Sequenced Stops
                  </span>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {summary.stops.map((st, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs py-1 px-2 rounded bg-background border border-border/60"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              st.type === 'pickup'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {st.type}
                          </span>
                          <span className="font-medium text-foreground">{st.location}</span>
                        </div>
                        {st.date && (
                          <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Calendar className="h-3 w-3" />
                            <span>{st.date}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
            disabled={!rawEdi.trim() || importMutation.isPending || Boolean(validationResult && !validationResult.valid)}
            onClick={handleImport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors shadow disabled:opacity-50"
          >
            {importMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>Import & Create Load Record</span>
          </button>
        </div>
      </div>
    </div>
  );
}
