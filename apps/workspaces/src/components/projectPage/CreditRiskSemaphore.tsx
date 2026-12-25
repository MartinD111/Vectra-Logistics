'use client';

import React from 'react';
import { AlertTriangle, ShieldAlert, CheckCircle2, Lock } from 'lucide-react';

export interface CreditRiskSemaphoreProps {
  clientName?: string;
  outstandingBalance: number;
  loadAmount: number | null;
  creditLimit: number;
  isOverLimit?: boolean;
  hasOverdueInvoices?: boolean;
  utilizationPct?: number;
  isPulsing?: boolean;
  disabled?: boolean;
  errorMessage?: string | null;
  className?: string;
}

const formatEur = (amount: number) =>
  `€${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function CreditRiskSemaphore({
  clientName,
  outstandingBalance,
  loadAmount,
  creditLimit,
  isOverLimit: forcedIsOverLimit,
  hasOverdueInvoices = false,
  utilizationPct,
  isPulsing = false,
  disabled = false,
  errorMessage,
  className = '',
}: CreditRiskSemaphoreProps) {
  const projectedTotal = outstandingBalance + (loadAmount ?? 0);
  const isOverLimit =
    forcedIsOverLimit !== undefined
      ? forcedIsOverLimit
      : (creditLimit > 0 ? projectedTotal > creditLimit : projectedTotal > 0);

  // Compute calculated utilization if not provided
  const effectiveUtilization =
    utilizationPct !== undefined
      ? utilizationPct
      : (creditLimit > 0 ? (projectedTotal / creditLimit) * 100 : 100);

  const isCaution = !isOverLimit && (effectiveUtilization >= 80 || hasOverdueInvoices);

  const containerStyle = isOverLimit
    ? 'bg-red-500/15 backdrop-blur-md border-red-500/30 text-red-900 dark:text-red-200'
    : isCaution
    ? 'bg-amber-500/15 backdrop-blur-md border-amber-500/30 text-amber-900 dark:text-amber-200'
    : 'bg-emerald-500/10 backdrop-blur-md border-emerald-500/20 text-emerald-900 dark:text-emerald-200';

  const iconBoxStyle = isOverLimit
    ? 'bg-red-500/20 text-red-600 dark:text-red-400'
    : isCaution
    ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
    : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400';

  const badgeStyle = isOverLimit
    ? 'bg-red-600 text-white'
    : isCaution
    ? 'bg-amber-800 text-white'
    : 'bg-emerald-800 text-white';

  const titleText = isOverLimit
    ? loadAmount === null ? 'Current Balance Above Limit' : 'Projected Credit Above Limit'
    : isCaution
    ? 'Credit Warning / High Risk'
    : loadAmount === null ? 'Current Credit Balance' : 'Within Credit Estimate';

  const badgeLabel = isOverLimit
    ? 'SERVER CHECK REQUIRED'
    : isCaution
    ? 'CAUTION / HIGH RISK'
    : 'SERVER WILL VERIFY';

  return (
    <div
      data-testid="credit-risk-semaphore"
      className={`relative min-w-0 [overflow-wrap:anywhere] rounded-xl border p-3 transition-all duration-300 ${containerStyle} ${
        isPulsing ? 'animate-pulse ring-2 ring-red-500/60 shadow-lg shadow-red-500/20' : ''
      } ${disabled ? 'opacity-75 pointer-events-none' : ''} ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className={`shrink-0 p-2 rounded-lg flex items-center justify-center ${iconBoxStyle}`}>
            {isOverLimit ? (
              <ShieldAlert className="w-5 h-5" />
            ) : isCaution ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider">
                {titleText}
              </span>
              {disabled && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-200 dark:bg-slate-800 text-[10px] text-gray-600 dark:text-gray-400 font-medium">
                  <Lock className="w-3 h-3" /> Form Disabled
                </span>
              )}
            </div>
            {clientName && (
              <p className="text-xs font-medium opacity-80 mt-0.5">
                Client: <span className="font-semibold">{clientName}</span>
              </p>
            )}
          </div>
        </div>

        <div className="max-w-full">
          <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold ${badgeStyle}`}>
            {badgeLabel}
          </span>
        </div>
      </div>

      <dl className="mt-3 space-y-1 rounded-lg bg-black/5 p-2.5 text-xs tabular-nums dark:bg-white/5">
        <div className="flex flex-wrap justify-between gap-1">
          <dt>Outstanding</dt><dd>{formatEur(outstandingBalance)}</dd>
        </div>
        {loadAmount !== null && (
          <>
            <div className="flex flex-wrap justify-between gap-1">
              <dt>Load</dt><dd>{formatEur(loadAmount)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-1 font-bold">
              <dt>Projected</dt><dd>{formatEur(projectedTotal)}</dd>
            </div>
          </>
        )}
        <div className="flex flex-wrap justify-between gap-1 font-bold">
          <dt>Credit limit</dt><dd>{formatEur(creditLimit)}</dd>
        </div>
      </dl>

      {/* Local estimate is informational; only server errors describe an authoritative block. */}
      {(isOverLimit || errorMessage) && (
        <div className="mt-2.5 flex items-start gap-1.5 text-xs text-red-900 dark:text-red-300 font-medium">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
          <p>
            {errorMessage || 'The server verifies credit status before assignment.'}
          </p>
        </div>
      )}

      {isCaution && (
        <div className="mt-2.5 flex items-start gap-1.5 text-xs text-amber-900 dark:text-amber-300 font-medium">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <p>
            {hasOverdueInvoices
              ? 'Client has overdue invoices. Exercise caution before confirming dispatch assignment.'
              : `High credit utilization (${effectiveUtilization.toFixed(0)}% of the limit). Exercise caution before confirming dispatch assignment.`}
          </p>
        </div>
      )}
    </div>
  );
}
