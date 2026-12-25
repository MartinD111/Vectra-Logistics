'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle, Loader2, Truck } from 'lucide-react';
import { VxDrawer } from '@vectra/ui';
import { useClientDashboards } from '@/lib/hooks/useCrm';
import { CreditRiskSemaphore } from './CreditRiskSemaphore';
import { actionsApi } from '@/lib/api/actions.api';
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

const field = 'min-h-11 w-full min-w-0 rounded-lg border border-vx-line-strong bg-vx-surface px-3 py-2 text-base text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent sm:text-sm';
const label = 'mb-1 block text-sm font-medium text-vx-ink';
const alert = 'rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100';
const unconfirmed = 'Assignment could not be confirmed. Refresh the load and check its status before assigning again.';
const contacts = [
  ['carrierName', 'Carrier Name', 'text'],
  ['carrierEmail', 'Carrier Email', 'email'],
  ['driverName', 'Driver Name', 'text'],
  ['driverEmail', 'Driver Email', 'email'],
] as const;

export function LoadAssignmentModal({ isOpen, ...props }: LoadAssignmentModalProps) {
  // Dispatch Today mounts this component before there is a selected load.
  // Each opening owns its inputs and completion callbacks, even for the same UUID.
  if (!isOpen) return null;
  return (
    <VxDrawer open title="Quick Assign Load" onClose={props.onClose} dismissOnScrim={false}>
      <AssignmentForm key={props.loadId ?? 'missing'} {...props} />
    </VxDrawer>
  );
}

function AssignmentForm({
  onClose, onAssigned, loadId, initialClientId, initialLoadNumber, initialAmount,
}: Omit<LoadAssignmentModalProps, 'isOpen'>) {
  const clients = useClientDashboards();
  const [selectedClientId, setSelectedClientId] = useState(initialClientId ?? '');
  const [loadAmount, setLoadAmount] = useState(initialAmount ? String(initialAmount) : '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [assignmentError, setAssignmentError] = useState<AssignmentErrorPresentation | null>(null);
  const [assignedSuccess, setAssignedSuccess] = useState(false);
  const active = useRef(true);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const feedback = useRef<HTMLDivElement>(null);
  const pending = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      clearTimeout(closeTimer.current);
    };
  }, []);
  useEffect(() => {
    if (assignmentError || assignedSuccess) feedback.current?.focus();
  }, [assignmentError, assignedSuccess]);

  const selected = clients.data?.find(row => row.client.id === selectedClientId);
  const missingLoadIdentity = !isPersistedLoadId(loadId);
  const locked = isSubmitting || assignedSuccess;
  const canSubmit = !locked && !missingLoadIdentity && !clients.isError && !!selected;
  const amount = Number(loadAmount);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || pending.current) return;
    const fields = new FormData(event.currentTarget);
    const actionInput = buildQuickAssignInput({
      loadId, clientId: selectedClientId, loadAmount: amount,
      carrierName: String(fields.get('carrierName') ?? ''),
      carrierEmail: String(fields.get('carrierEmail') ?? ''),
      driverName: String(fields.get('driverName') ?? ''),
      driverEmail: String(fields.get('driverEmail') ?? ''),
    });
    if (!actionInput) return;

    pending.current = true;
    setIsSubmitting(true);
    setAssignmentError(null);
    try {
      const response = await actionsApi.invoke({
        action_kind: 'action.load.assign',
        input: actionInput,
        idempotency_key: `assign-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      });
      if (response.invocation.status !== 'succeeded') {
        if (active.current) {
          setAssignmentError(buildAssignmentErrorPresentation(
            response.invocation.error_code ?? undefined,
            response.invocation.error_details,
            response.invocation.status === 'failed' ? response.invocation.error_text || unconfirmed : unconfirmed,
          ));
        }
        return;
      }
    } catch (error: unknown) {
      if (!active.current) return;
      const caught = error && typeof error === 'object' ? error as Record<string, unknown> : {};
      setAssignmentError(buildAssignmentErrorPresentation(
        typeof caught.code === 'string' ? caught.code : undefined,
        caught.details,
        typeof caught.message === 'string' ? caught.message : unconfirmed,
        typeof caught.status === 'number' ? caught.status : undefined,
      ));
      return;
    } finally {
      pending.current = false;
      if (active.current) setIsSubmitting(false);
    }

    // Refresh the caller's queue even when the user has already left this form.
    if (!active.current) { onAssigned?.(); return; }
    setAssignedSuccess(true);
    closeTimer.current = setTimeout(() => { if (active.current) onClose(); }, 1200);
    onAssigned?.();
  };

  return (
    <form onSubmit={handleSubmit} className="min-w-0 space-y-4 text-vx-ink [overflow-wrap:anywhere]">
      <p className="text-sm">Load reference: <strong>{initialLoadNumber || '—'}</strong></p>
      {missingLoadIdentity && <div role="alert" className={alert}>{MISSING_LOAD_ID_MESSAGE}</div>}

      {clients.isLoading ? (
        <p role="status">Loading clients…</p>
      ) : clients.isError ? (
        <div role="alert" className={alert}>
          <p>Could not load client credit information.</p>
          <button type="button" className="min-h-11 font-semibold underline" onClick={() => void clients.refetch()}>
            Retry loading clients
          </button>
        </div>
      ) : !clients.data?.length ? (
        <p role="status">No clients available. Add a client in CRM before assigning a load.</p>
      ) : (
        <>
          <div>
            <label htmlFor="quick-assign-client" className={label}>Select Client *</label>
            <select id="quick-assign-client" value={selected?.client.id ?? ''} required disabled={locked}
              onChange={event => { setSelectedClientId(event.target.value); setAssignmentError(null); }}
              className={field}>
              <option value="">Choose a client</option>
              {clients.data.map(({ client }) => (
                <option key={client.id} value={client.id}>{client.name} ({client.country})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="quick-assign-amount" className={label}>Load Amount (€)</label>
            <input id="quick-assign-amount" type="number" step="0.01" min="0" inputMode="decimal"
              aria-describedby="quick-assign-rate" value={loadAmount} disabled={locked}
              onChange={event => { setLoadAmount(event.target.value); setAssignmentError(null); }}
              className={field} />
            <p id="quick-assign-rate" className="mt-1 text-xs text-vx-ink-2">
              Leave blank or enter zero to keep the load rate. If no rate applies, the server checks the client default.
            </p>
          </div>
          {selected && !assignmentError && !assignedSuccess && (
            <div aria-live="polite">
              {selected.risk.blocked || selected.risk.tier === 'unavailable' ? (
                <p className={alert}>
                  <strong>{selected.risk.blocked ? 'CRM credit block' : 'Credit data unavailable'}: </strong>
                  {selected.risk.reason}
                  <span className="mt-1 block">The server verifies credit at assignment.</span>
                </p>
              ) : (
                <CreditRiskSemaphore clientName={selected.client.name}
                  outstandingBalance={selected.client.outstanding_balance}
                  loadAmount={amount > 0 ? amount : null} creditLimit={selected.client.credit_limit} />
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-vx-line pt-3">
            {contacts.map(([name, title, type]) => (
              <div key={name} className="min-w-0">
                <label htmlFor={name} className={label}>{title}</label>
                <input id={name} name={name} type={type} className={field} disabled={locked} />
              </div>
            ))}
          </div>
        </>
      )}

      {assignedSuccess && (
        <div ref={feedback} tabIndex={-1} role="status" className="flex items-center gap-2 text-sm font-semibold">
          <CheckCircle aria-hidden="true" className="h-5 w-5" /> Load assigned. Closing panel.
        </div>
      )}
      {assignmentError && (
        <div ref={feedback} tabIndex={-1} role="alert" className={alert}>
          <p className="flex items-center gap-2 font-semibold">
            <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" /> {assignmentError.title}
          </p>
          <p>{assignmentError.reason}</p>
          {assignmentError.facts.map(fact => <p key={fact}>{fact}</p>)}
          {assignmentError.nextStep && <p>{assignmentError.nextStep}</p>}
        </div>
      )}
      {isSubmitting && <p role="status" className="text-sm">Checking credit. Closing this panel will not cancel the assignment.</p>}
      <div className="flex flex-wrap justify-end gap-3 border-t border-vx-line pt-3">
        <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-vx-line-strong px-4 text-sm">
          {locked ? 'Close' : 'Cancel'}
        </button>
        <button type="submit" disabled={!canSubmit}
          className="flex min-h-11 items-center gap-2 rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60">
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Truck className="h-4 w-4" aria-hidden="true" />}
          {isSubmitting ? 'Assigning…' : 'Assign Load'}
        </button>
      </div>
    </form>
  );
}
