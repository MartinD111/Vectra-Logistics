'use client';

import React, { useState } from 'react';
import {
  X,
  Layers,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  ChevronRight,
  Loader2,
  FileCode,
  Filter,
} from 'lucide-react';
import { useEdiTransactions } from '@/lib/hooks/useEdi';
import type { EdiTransaction, EdiTransactionType, EdiDirection } from '@/lib/api/edi.api';

interface EdiTransactionsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function EdiTransactionsDrawer({
  isOpen,
  onClose,
}: EdiTransactionsDrawerProps) {
  const [selectedType, setSelectedType] = useState<EdiTransactionType | 'ALL'>('ALL');
  const [selectedDirection, setSelectedDirection] = useState<EdiDirection | 'ALL'>('ALL');
  const [expandedTxId, setExpandedTxId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filters = {
    transaction_type: selectedType === 'ALL' ? undefined : selectedType,
    direction: selectedDirection === 'ALL' ? undefined : selectedDirection,
  };

  const { data, isLoading } = useEdiTransactions(filters);
  const transactions = data?.transactions || [];

  if (!isOpen) return null;

  const handleCopyRaw = (tx: EdiTransaction) => {
    navigator.clipboard.writeText(tx.raw_edi);
    setCopiedId(tx.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDownloadRaw = (tx: EdiTransaction) => {
    const blob = new Blob([tx.raw_edi], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `EDI_${tx.transaction_type}_${tx.control_number}.x12`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="absolute inset-y-0 right-0 flex max-w-full pl-10">
        <div className="w-screen max-w-2xl bg-card border-l border-border shadow-2xl flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/20">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight">
                  EDI Exchange Transactions
                </h2>
                <p className="text-xs text-muted-foreground">
                  Audit log of ANSI ASC X12 204 load tenders & 990 responses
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

          {/* Filter Bar */}
          <div className="flex items-center justify-between gap-3 px-6 py-3 border-b border-border bg-muted/10 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground text-[11px] font-medium mr-1">Type:</span>
              {(['ALL', '204', '990'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setSelectedType(t)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    selectedType === t
                      ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {t === 'ALL' ? 'All Types' : `EDI ${t}`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground text-[11px] font-medium mr-1">Direction:</span>
              {(['ALL', 'outbound', 'inbound'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setSelectedDirection(d)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                    selectedDirection === d
                      ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Transaction List */}
          <div className="flex-1 overflow-y-auto p-6 space-y-3">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <span className="text-xs">Loading EDI audit history...</span>
              </div>
            ) : transactions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-2">
                <FileCode className="h-8 w-8 text-muted-foreground/50" />
                <p className="text-sm font-medium">No EDI transactions recorded</p>
                <p className="text-xs text-muted-foreground text-center max-w-sm">
                  Generate an EDI 204 tender from a load or import an inbound tender from a shipper to begin.
                </p>
              </div>
            ) : (
              transactions.map((tx) => {
                const isExpanded = expandedTxId === tx.id;
                const isInbound = tx.direction === 'inbound';

                return (
                  <div
                    key={tx.id}
                    className="rounded-xl border border-border bg-card overflow-hidden shadow-sm transition-all"
                  >
                    <div
                      onClick={() => setExpandedTxId(isExpanded ? null : tx.id)}
                      className="flex items-center justify-between p-4 cursor-pointer hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        )}

                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold font-mono bg-primary/10 text-primary">
                            EDI {tx.transaction_type}
                          </span>

                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium ${
                              isInbound
                                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isInbound ? (
                              <ArrowDownLeft className="h-3 w-3" />
                            ) : (
                              <ArrowUpRight className="h-3 w-3" />
                            )}
                            <span className="capitalize">{tx.direction}</span>
                          </span>
                        </div>

                        <div className="text-xs">
                          <span className="font-mono text-muted-foreground">Ctrl #{tx.control_number}</span>
                          {tx.carrier_scac && (
                            <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-mono bg-muted text-muted-foreground font-semibold">
                              {tx.carrier_scac}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            tx.status === 'accepted' || tx.status === 'processed'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : tx.status === 'declined' || tx.status === 'error'
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {tx.status}
                        </span>

                        <span className="text-[11px] text-muted-foreground">
                          {new Date(tx.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Raw EDI Document */}
                    {isExpanded && (
                      <div className="border-t border-border bg-muted/10 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-foreground">
                            Raw ANSI ASC X12 Payload
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyRaw(tx);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-background border border-border transition-colors"
                            >
                              {copiedId === tx.id ? (
                                <Check className="h-3 w-3 text-emerald-500" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedId === tx.id ? 'Copied' : 'Copy'}
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownloadRaw(tx);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground px-2 py-1 rounded bg-background border border-border transition-colors"
                            >
                              <Download className="h-3 w-3" />
                              Download .x12
                            </button>
                          </div>
                        </div>

                        <div className="rounded-lg bg-zinc-950 p-3 font-mono text-[11px] text-zinc-300 overflow-x-auto select-all shadow-inner">
                          <pre className="whitespace-pre">{tx.raw_edi}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
