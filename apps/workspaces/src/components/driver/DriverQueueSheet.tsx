'use client';

import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Camera, Clock, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import type { QueuedDriverOp } from '../../lib/driver/offlineQueue';

export interface DriverQueueSheetProps {
  open: boolean;
  ops: readonly QueuedDriverOp[];
  isOffline: boolean;
  isSyncing: boolean;
  onClose: () => void;
  onSyncNow: () => void;
  onDiscard: (opId: string) => void;
}

function opTitle(op: QueuedDriverOp): string {
  if (op.kind === 'pod_upload') return `POD fotografija (${op.fileName})`;
  switch (op.action) {
    case 'arrived':
      return 'Potrditev prihoda';
    case 'picked_up':
      return 'Potrditev prevzema';
    case 'delivered':
      return 'Potrditev dostave';
    case 'failed':
      return 'Prijava težave na postanku';
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function DriverQueueSheet({
  open,
  ops,
  isOffline,
  isSyncing,
  onClose,
  onSyncNow,
  onDiscard,
}: DriverQueueSheetProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-ws="delivery"
      className="drv-sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="drv-sheet">
        <div className="drv-sheet-header">
          <div className="drv-sheet-handle" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold tracking-tight text-vx-ink">
                Čakalna vrsta za sinhronizacijo
              </h2>
              <p className="mt-0.5 text-xs text-vx-ink-2">
                Vsaka akcija ima unikaten ključ — ponovni poskus nikoli ne podvoji dogodka ali POD-a.
              </p>
            </div>
            <button type="button" aria-label="Zapri čakalno vrsto" onClick={onClose} className="drv-icon-btn">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="drv-sheet-body">
          {ops.length === 0 ? (
            <p className="rounded-vx-md border border-vx-line bg-vx-canvas px-4 py-6 text-center text-sm text-vx-ink-2">
              Vse posodobitve so sinhronizirane s strežnikom.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {ops.map((op) => (
                <li
                  key={op.id}
                  className="rounded-vx-lg border border-vx-line bg-vx-canvas p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-vx-ink">{op.loadNumber}</span>
                        <span
                          className="drv-pill"
                          data-tone={op.status === 'failed' ? 'failed' : 'queued'}
                        >
                          {op.status === 'failed' ? (
                            <>
                              <AlertCircle className="h-3 w-3" aria-hidden="true" />
                              Zavrnjeno
                            </>
                          ) : (
                            <>
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              Čaka prenos
                            </>
                          )}
                        </span>
                      </div>
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-vx-ink">
                        {op.kind === 'pod_upload' ? (
                          <Camera className="h-4 w-4 shrink-0 text-vx-accent" aria-hidden="true" />
                        ) : null}
                        <span className="truncate">{opTitle(op)}</span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-vx-ink-2">
                        {op.stopLabel} · Zabeleženo {formatTime(op.clientRecordedAt)}
                        {op.attempts > 0 ? ` · Poskusi: ${op.attempts}` : ''}
                      </p>
                      {op.lastError ? (
                        <p className="mt-1.5 text-xs font-medium text-vx-risk-r-fg">{op.lastError}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label={`Odstrani ${opTitle(op)} iz čakalne vrste`}
                      onClick={() => onDiscard(op.id)}
                      className="drv-icon-btn h-11 w-11 shrink-0 text-vx-risk-r-fg"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {ops.length > 0 ? (
          <div className="drv-sheet-footer">
            <button
              type="button"
              disabled={isOffline || isSyncing}
              onClick={onSyncNow}
              className="drv-btn-primary"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  Sinhroniziram…
                </>
              ) : (
                <>
                  <RefreshCw className="h-5 w-5" aria-hidden="true" />
                  {isOffline ? 'Čakam na vzpostavitev signala' : 'Sinhroniziraj vse zdaj'}
                </>
              )}
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
