'use client';

import React, { useState, useEffect } from 'react';
import { X, Truck, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { useClients } from '@/lib/hooks/useCrm';
import { CreditRiskSemaphore } from './CreditRiskSemaphore';
import { actionsApi } from '@/lib/api/actions.api';
import type { CrmClient } from '@/lib/api/crm.api';

export interface LoadAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAssigned?: () => void;
  initialClientId?: string;
  initialLoadNumber?: string;
  initialAmount?: number;
}

export function LoadAssignmentModal({
  isOpen,
  onClose,
  onAssigned,
  initialClientId,
  initialLoadNumber,
  initialAmount,
}: LoadAssignmentModalProps) {
  const { data: clients, isLoading: loadingClients } = useClients();
  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId || '');
  const [loadNumber, setLoadNumber] = useState<string>(initialLoadNumber || '');
  const [loadAmount, setLoadAmount] = useState<string>(initialAmount ? String(initialAmount) : '');
  const [carrierName, setCarrierName] = useState<string>('');
  const [carrierEmail, setCarrierEmail] = useState<string>('');
  const [driverName, setDriverName] = useState<string>('');
  const [driverEmail, setDriverEmail] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isPulsing, setIsPulsing] = useState(false);
  const [assignedSuccess, setAssignedSuccess] = useState(false);

  useEffect(() => {
    if (initialClientId) setSelectedClientId(initialClientId);
    if (initialLoadNumber) setLoadNumber(initialLoadNumber);
    if (initialAmount) setLoadAmount(String(initialAmount));
  }, [initialClientId, initialLoadNumber, initialAmount]);

  if (!isOpen) return null;

  const selectedClient: CrmClient | undefined = clients?.find((c) => c.id === selectedClientId);

  const numAmount = parseFloat(loadAmount) || 0;
  const effectiveAmount = numAmount > 0 ? numAmount : (selectedClient?.default_rate_eur || 0);
  const outstanding = selectedClient?.outstanding_balance || 0;
  const limit = selectedClient?.credit_limit || 0;
  const isOverLimit = selectedClient ? (outstanding + effectiveAmount > limit) : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId) {
      setErrorMessage('Please select a client.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setToastMessage(null);
    setIsPulsing(false);
    setAssignedSuccess(false);

    try {
      const idempotencyKey = `assign-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const response = await actionsApi.invoke({
        action_kind: 'action.load.assign',
        input: {
          client_id: selectedClientId,
          load_amount: numAmount,
          load_number: loadNumber || null,
          carrier_name: carrierName || null,
          carrier_email: carrierEmail || null,
          driver_name: driverName || null,
          driver_email: driverEmail || null,
        },
        idempotency_key: idempotencyKey,
      });

      if (response.invocation.status === 'failed') {
        const errorText = response.invocation.error_text || 'Assignment failed due to credit limit or validation error.';
        setErrorMessage(errorText);
        setToastMessage(errorText);
        setIsPulsing(true);
      } else {
        setAssignedSuccess(true);
        if (onAssigned) onAssigned();
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    } catch (err: any) {
      const errText = err?.message || 'Credit limit exceeded or assignment error.';
      setErrorMessage(errText);
      setToastMessage(errText);
      setIsPulsing(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Toast Alert Header */}
        {toastMessage && (
          <div
            data-testid="credit-risk-toast"
            className="bg-red-600 text-white px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in slide-in-from-top-2 duration-200"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{toastMessage}</span>
            </div>
            <button
              onClick={() => setToastMessage(null)}
              className="text-white/80 hover:text-white p-0.5 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary-50 dark:bg-slate-800 text-primary-600 dark:text-primary-400">
              <Truck className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              Assign Load to Carrier & Client
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {/* Client Selection */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Select Client <span className="text-red-500">*</span>
            </label>
            {loadingClients ? (
              <div className="flex items-center gap-2 text-xs text-gray-400 py-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading client list…
              </div>
            ) : (
              <select
                value={selectedClientId}
                onChange={(e) => {
                  setSelectedClientId(e.target.value);
                  setIsPulsing(false);
                  setErrorMessage(null);
                  setToastMessage(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none"
                required
              >
                <option value="">-- Choose Client --</option>
                {clients?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.country}) — Limit: €{c.credit_limit.toLocaleString()} | Outstanding: €{c.outstanding_balance.toLocaleString()}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Credit Risk Semaphore Display */}
          {selectedClient && (
            <CreditRiskSemaphore
              clientName={selectedClient.name}
              outstandingBalance={selectedClient.outstanding_balance}
              loadAmount={effectiveAmount}
              creditLimit={selectedClient.credit_limit}
              isOverLimit={isOverLimit}
              isPulsing={isPulsing}
              disabled={isSubmitting}
              errorMessage={errorMessage}
            />
          )}

          {/* Load details */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Load Number
              </label>
              <input
                type="text"
                value={loadNumber}
                onChange={(e) => setLoadNumber(e.target.value)}
                placeholder="e.g. LOAD-2026-089"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Load Amount (€)
              </label>
              <input
                type="number"
                step="0.01"
                value={loadAmount}
                onChange={(e) => {
                  setLoadAmount(e.target.value);
                  setIsPulsing(false);
                  setErrorMessage(null);
                  setToastMessage(null);
                }}
                placeholder={selectedClient?.default_rate_eur ? `Default: €${selectedClient.default_rate_eur}` : '0.00'}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white outline-none"
              />
            </div>
          </div>

          {/* Carrier & Driver details */}
          <div className="grid grid-cols-2 gap-3 border-t border-gray-100 dark:border-slate-800 pt-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Carrier Name
              </label>
              <input
                type="text"
                value={carrierName}
                onChange={(e) => setCarrierName(e.target.value)}
                placeholder="e.g. TransEurope Logistics"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Carrier Email
              </label>
              <input
                type="email"
                value={carrierEmail}
                onChange={(e) => setCarrierEmail(e.target.value)}
                placeholder="dispatch@transeurope.com"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Driver Name
              </label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="e.g. Hans Gruber"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Driver Email
              </label>
              <input
                type="email"
                value={driverEmail}
                onChange={(e) => setDriverEmail(e.target.value)}
                placeholder="hans.driver@transeurope.com"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none"
              />
            </div>
          </div>

          {/* Success Banner */}
          {assignedSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Load successfully assigned! Closing modal…</span>
            </div>
          )}

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-gray-300 dark:border-slate-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedClientId || isOverLimit}
              className={`px-5 py-2 rounded-lg text-xs font-semibold text-white transition-all flex items-center gap-2 ${
                isOverLimit
                  ? 'bg-red-400 cursor-not-allowed opacity-60'
                  : 'bg-primary-600 hover:bg-primary-700 shadow-md shadow-primary-600/20'
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Verifying & Assigning…
                </>
              ) : isOverLimit ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5" /> Hard Blocked (Over Limit)
                </>
              ) : (
                <>
                  <Truck className="w-3.5 h-3.5" /> Assign Load
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
