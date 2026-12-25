'use client';

import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import type { DriverFailureReason, DriverStopView, DriverTaskView } from '../../lib/api/driver.api';

export interface DriverIssueSheetProps {
  open: boolean;
  task: DriverTaskView | null;
  stop: DriverStopView | null;
  isOffline: boolean;
  onClose: () => void;
  onSubmit: (input: {
    loadId: string;
    loadNumber: string;
    stopId: string;
    stopLabel: string;
    failureReason: DriverFailureReason;
    note: string;
  }) => Promise<{ queued: boolean; ok: boolean; error?: string }>;
}

export const FAILURE_REASON_OPTIONS: ReadonlyArray<{ value: DriverFailureReason; label: string }> = [
  { value: 'recipient_absent', label: 'Prejemnik odsoten' },
  { value: 'dock_closed', label: 'Zaprta rampa' },
  { value: 'address_issue', label: 'Napačen naslov' },
  { value: 'damaged_goods', label: 'Poškodovano blago' },
  { value: 'refused', label: 'Zavrnjen prevzem' },
  { value: 'other', label: 'Druga težava' },
];

export function DriverIssueSheet({
  open,
  task,
  stop,
  isOffline,
  onClose,
  onSubmit,
}: DriverIssueSheetProps) {
  const titleId = useId();
  const formId = useId();
  const [reason, setReason] = useState<DriverFailureReason>('recipient_absent');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason('recipient_absent');
    setNote('');
    setLocalError(null);
    setSubmitting(false);
  }, [open, stop?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open || !task || !stop || typeof document === 'undefined') return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setLocalError(null);
    try {
      const res = await onSubmit({
        loadId: task.load_id,
        loadNumber: task.load_number,
        stopId: stop.id,
        stopLabel: stop.location_name,
        failureReason: reason,
        note: note.trim(),
      });
      if (res.ok) {
        onClose();
      } else {
        setLocalError(res.error ?? 'Prijava težave ni uspela.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      data-ws="delivery"
      className="drv-sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="drv-sheet">
        <div className="drv-sheet-header">
          <div className="drv-sheet-handle" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold text-vx-risk-r-fg">{task.load_number}</p>
              <h2 id={titleId} className="mt-0.5 text-lg font-semibold tracking-tight text-vx-ink">
                Prijavi težavo na postanku
              </h2>
              <p className="mt-0.5 truncate text-xs text-vx-ink-2">{stop.location_name}</p>
            </div>
            <button
              type="button"
              aria-label="Zapri prijavo težave"
              onClick={onClose}
              disabled={submitting}
              className="drv-icon-btn"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <form id={formId} onSubmit={handleSubmit} className="drv-sheet-body">
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-semibold text-vx-ink">Izberite razlog</legend>
            <div role="radiogroup" aria-label="Razlog neuspele dostave" className="grid grid-cols-2 gap-2">
              {FAILURE_REASON_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={reason === opt.value}
                  onClick={() => setReason(opt.value)}
                  className="drv-reason-chip"
                >
                  <span
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                      reason === opt.value
                        ? 'border-vx-danger bg-vx-danger'
                        : 'border-vx-line-strong bg-transparent'
                    }`}
                  />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-semibold text-vx-ink">
              Kratek opis za dispečerja <span className="font-normal text-vx-ink-2">(neobvezno)</span>
            </span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={500}
              placeholder="npr. Vratar pravi, da se rampa odpre ob 14:00"
              className="drv-input min-h-[80px] resize-none py-2.5"
            />
          </label>

          <p className="text-xs leading-relaxed text-vx-ink-2">
            {isOffline
              ? 'Prijava se bo shranila lokalno in takoj ob vrnitvi signala sprožila opozorilo v Control Towerju.'
              : 'Prijava bo takoj ustvarila aktivno opozorilo za dispečerja v pogledu Danes in Control Tower.'}
          </p>

          {localError ? (
            <div
              role="alert"
              className="rounded-vx-md border border-vx-line bg-vx-risk-r-bg px-3 py-2.5 text-xs font-medium text-vx-risk-r-fg"
            >
              {localError}
            </div>
          ) : null}
        </form>

        <div className="drv-sheet-footer">
          <button type="submit" form={formId} disabled={submitting} className="drv-btn-danger-solid">
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                Shranjujem prijavo…
              </>
            ) : (
              <>
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                {isOffline ? 'Shrani prijavo za prenos ob signalu' : 'Prijavi težavo dispečerju'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
