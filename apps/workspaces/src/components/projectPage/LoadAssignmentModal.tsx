'use client';

import React, { useState, useEffect, useRef } from 'react';
import { X, Truck, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { useClients } from '@/lib/hooks/useCrm';
import { CreditRiskSemaphore } from './CreditRiskSemaphore';
import { actionsApi } from '@/lib/api/actions.api';
import type { CrmClient } from '@/lib/api/crm.api';
import {
  buildAssignmentErrorPresentation,
  buildQuickAssignInput,
  isPersistedLoadId,
  MISSING_LOAD_ID_MESSAGE,
  type AssignmentErrorPresentation,
} from './QuickAssignSafety';

export interface LoadAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAssigned?: () => void;
  loadId?: string | null;
  initialClientId?: string;
  initialLoadNumber?: string;
  initialAmount?: number;
}

export function LoadAssignmentModal({
  isOpen,
  onClose,
  onAssigned,
  loadId,
  initialClientId,
  initialLoadNumber,
  initialAmount,
}: LoadAssignmentModalProps) {
  const { data: clients, isLoading: loadingClients } = useClients();
  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId || '');
  const [targetLoadId] = useState<string | null>(loadId ?? null);
  const loadNumber = initialLoadNumber || '';
  const [loadAmount, setLoadAmount] = useState<string>(initialAmount ? String(initialAmount) : '');
  const [carrierName, setCarrierName] = useState<string>('');
  const [carrierEmail, setCarrierEmail] = useState<string>('');
  const [driverName, setDriverName] = useState<string>('');
  const [driverEmail, setDriverEmail] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [assignmentError, setAssignmentError] = useState<AssignmentErrorPresentation | null>(null);
  const [isPulsing, setIsPulsing] = useState(false);
  const [assignedSuccess, setAssignedSuccess] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusableSelector = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusFirst = () => dialogRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus();
    const frame = window.requestAnimationFrame(focusFirst);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector));
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      returnFocus?.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (initialClientId) setSelectedClientId(initialClientId);
    if (initialAmount) setLoadAmount(String(initialAmount));
  }, [initialClientId, initialAmount]);

  if (!isOpen) return null;

  const selectedClient: CrmClient | undefined = clients?.find((c) => c.id === selectedClientId);

  const numAmount = parseFloat(loadAmount) || 0;
  const effectiveAmount = numAmount > 0 ? numAmount : (selectedClient?.default_rate_eur || 0);
  const outstanding = selectedClient?.outstanding_balance || 0;
  const limit = selectedClient?.credit_limit || 0;
  const isOverLimit = selectedClient ? (outstanding + effectiveAmount > limit) : false;
  const missingLoadIdentity = !isPersistedLoadId(targetLoadId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const actionInput = buildQuickAssignInput({
      loadId: targetLoadId,
      clientId: selectedClientId,
      loadAmount: numAmount,
      carrierName,
      carrierEmail,
      driverName,
      driverEmail,
    });
    if (!actionInput) {
      setAssignmentError(null);
      return;
    }
    if (!selectedClientId) {
      setAssignmentError(buildAssignmentErrorPresentation(undefined, null, 'Please select a client.'));
      return;
    }

    setIsSubmitting(true);
    setAssignmentError(null);
    setIsPulsing(false);
    setAssignedSuccess(false);

    try {
      const idempotencyKey = `assign-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const response = await actionsApi.invoke({
        action_kind: 'action.load.assign',
        input: actionInput,
        idempotency_key: idempotencyKey,
      });

      if (response.invocation.status !== 'succeeded') {
        const errorText = response.invocation.status === 'failed'
          ? response.invocation.error_text || 'Assignment could not be confirmed. Refresh the load and check its status before assigning again.'
          : 'Assignment could not be confirmed. Refresh the load and check its status before assigning again.';
        setAssignmentError(buildAssignmentErrorPresentation(
          response.invocation.error_code ?? undefined,
          response.invocation.error_details,
          errorText,
        ));
        setIsPulsing(true);
      } else {
        setAssignedSuccess(true);
        if (onAssigned) onAssigned();
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    } catch (err: unknown) {
      const caught = err && typeof err === 'object' ? err as {
        message?: unknown; code?: unknown; details?: unknown; status?: unknown;
      } : {};
      const errText = typeof caught.message === 'string'
        ? caught.message
        : 'Assignment could not be confirmed. Refresh the load and check its status before assigning again.';
      setAssignmentError(buildAssignmentErrorPresentation(
        typeof caught.code === 'string' ? caught.code : undefined,
        caught.details,
        errText,
        typeof caught.status === 'number' ? caught.status : undefined,
      ));
      setIsPulsing(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-assign-title"
        tabIndex={-1}
        className="relative w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary-50 dark:bg-slate-800 text-primary-600 dark:text-primary-400">
              <Truck className="w-5 h-5" />
            </div>
            <h2 id="quick-assign-title" className="text-base font-bold text-gray-900 dark:text-white">
              Quick Assign Load
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close assignment dialog"
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto">
          <div className="text-sm text-gray-700 dark:text-gray-300" aria-label="Selected load reference">
            Load reference: <span className="font-semibold">{loadNumber || '—'}</span>
          </div>
          {missingLoadIdentity && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
              {MISSING_LOAD_ID_MESSAGE}
            </div>
          )}
          {/* Client Selection */}
          <div>
            <label htmlFor="quick-assign-client" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Select Client <span className="text-red-500">*</span>
            </label>
            {loadingClients ? (
              <div className="flex items-center gap-2 text-xs text-gray-400 py-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading client list…
              </div>
            ) : (
              <select
                id="quick-assign-client"
                value={selectedClientId}
                onChange={(e) => {
                  setSelectedClientId(e.target.value);
                  setIsPulsing(false);
                  setAssignmentError(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-primary-500 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1"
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
            />
          )}

          {/* Load details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="quick-assign-reference" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Load Reference
              </label>
              <input
                id="quick-assign-reference"
                type="text"
                value={loadNumber}
                readOnly
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1"
              />
            </div>
            <div>
              <label htmlFor="quick-assign-amount" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Load Amount (€)
              </label>
              <input
                id="quick-assign-amount"
                type="number"
                step="0.01"
                value={loadAmount}
                onChange={(e) => {
                  setLoadAmount(e.target.value);
                  setIsPulsing(false);
                  setAssignmentError(null);
                }}
                placeholder={selectedClient?.default_rate_eur ? `Default: €${selectedClient.default_rate_eur}` : '0.00'}
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-900 dark:text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1"
              />
            </div>
          </div>

          {/* Carrier & Driver details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-gray-100 dark:border-slate-800 pt-3">
            <div>
              <label htmlFor="quick-assign-carrier-name" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Carrier Name
              </label>
              <input
                id="quick-assign-carrier-name"
                type="text"
                value={carrierName}
                onChange={(e) => {
                  setCarrierName(e.target.value);
                  setAssignmentError(null);
                }}
                placeholder="e.g. TransEurope Logistics"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1"
              />
            </div>
            <div>
              <label htmlFor="quick-assign-carrier-email" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Carrier Email
              </label>
              <input
                id="quick-assign-carrier-email"
                type="email"
                value={carrierEmail}
                onChange={(e) => {
                  setCarrierEmail(e.target.value);
                  setAssignmentError(null);
                }}
                placeholder="dispatch@transeurope.com"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1"
              />
            </div>
            <div>
              <label htmlFor="quick-assign-driver-name" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Driver Name
              </label>
              <input
                id="quick-assign-driver-name"
                type="text"
                value={driverName}
                onChange={(e) => {
                  setDriverName(e.target.value);
                  setAssignmentError(null);
                }}
                placeholder="e.g. Hans Gruber"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1"
              />
            </div>
            <div>
              <label htmlFor="quick-assign-driver-email" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Driver Email
              </label>
              <input
                id="quick-assign-driver-email"
                type="email"
                value={driverEmail}
                onChange={(e) => {
                  setDriverEmail(e.target.value);
                  setAssignmentError(null);
                }}
                placeholder="hans.driver@transeurope.com"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-1"
              />
            </div>
          </div>

          {assignedSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Load successfully assigned! Closing modal…</span>
            </div>
          )}

          {assignmentError && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-semibold">{assignmentError.title}</p>
                    <p>{assignmentError.reason}</p>
                    {assignmentError.facts.map((fact) => <p key={fact}>{fact}</p>)}
                    {assignmentError.nextStep && <p>{assignmentError.nextStep}</p>}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss assignment error"
                  onClick={() => setAssignmentError(null)}
                  className="rounded p-1 text-red-900 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 dark:text-red-100 dark:hover:bg-red-900/60"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-gray-300 dark:border-slate-700 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedClientId || missingLoadIdentity}
              className="px-5 py-2 rounded-lg text-xs font-semibold text-white transition-all flex items-center gap-2 bg-primary-600 hover:bg-primary-700 shadow-md shadow-primary-600/20 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Verifying & Assigning…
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
