'use client';

import React from 'react';
import { AlertTriangle, ShieldAlert, CheckCircle2, Lock } from 'lucide-react';

export interface CreditRiskSemaphoreProps {
  clientName?: string;
  outstandingBalance: number;
  loadAmount: number;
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
  const projectedTotal = outstandingBalance + loadAmount;
  const isOverLimit =
    forcedIsOverLimit !== undefined
      ? forcedIsOverLimit
      : (creditLimit > 0 ? projectedTotal > creditLimit : loadAmount > 0 || outstandingBalance > 0);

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
    ? 'bg-amber-600 text-white'
    : 'bg-emerald-600 text-white';

  const titleText = isOverLimit
    ? 'Credit Risk Block Active'
    : isCaution
    ? 'Credit Warning / High Risk'
    : 'Credit Limit Approved';

  const badgeLabel = isOverLimit
    ? 'HARD BLOCKED (403)'
    : isCaution
    ? 'CAUTION / HIGH RISK'
    : 'APPROVED';

  return (
    <div
      data-testid="credit-risk-semaphore"
      className={`relative overflow-hidden rounded-xl border p-4 transition-all duration-300 ${containerStyle} ${
        isPulsing ? 'animate-pulse ring-2 ring-red-500/60 shadow-lg shadow-red-500/20' : ''
      } ${disabled ? 'opacity-75 pointer-events-none' : ''} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className={`p-2 rounded-lg flex items-center justify-center ${iconBoxStyle}`}>
            {isOverLimit ? (
              <ShieldAlert className="w-5 h-5" />
            ) : isCaution ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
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

        <div className="text-right">
          <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold ${badgeStyle}`}>
            {badgeLabel}
          </span>
        </div>
      </div>

      {/* Math breakdown */}
      <div className="mt-3 rounded-lg bg-black/5 dark:bg-white/5 p-2.5 text-xs font-mono">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span>Outstanding: <strong className="font-semibold">{formatEur(outstandingBalance)}</strong></span>
          <span>+</span>
          <span>Load: <strong className="font-semibold">{formatEur(loadAmount)}</strong></span>
          <span>=</span>
          <span>
            Projected: <strong className="font-bold">{formatEur(projectedTotal)}</strong>
          </span>
          <span>{isOverLimit ? '>' : '≤'}</span>
          <span>
            Limit: <strong className="font-bold">{formatEur(creditLimit)}</strong>
          </span>
        </div>
      </div>

      {/* Warning message / Block copy */}
      {isOverLimit && (
        <div className="mt-2.5 flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300 font-medium">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
          <p>
            {errorMessage ||
              `Dispatch assignment hard-blocked. Outstanding ${formatEur(
                outstandingBalance
              )} + €${loadAmount.toFixed(
                2
              )} exceeds credit limit ${formatEur(
                creditLimit
              )}. Clear pending balance or raise credit limit to proceed.`}
          </p>
        </div>
      )}

      {isCaution && (
        <div className="mt-2.5 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300 font-medium">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <p>
            {hasOverdueInvoices
              ? 'Client has overdue invoices. Exercise caution before confirming dispatch assignment.'
              : `High credit utilization (${effectiveUtilization.toFixed(0)}% ≥ 80%). Exercise caution before confirming dispatch assignment.`}
          </p>
        </div>
      )}
    </div>
  );
}
