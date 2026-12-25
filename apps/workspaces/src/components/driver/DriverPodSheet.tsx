'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, CheckCircle2, CloudOff, Loader2, RefreshCw, X } from 'lucide-react';
import type { DriverStopView, DriverTaskView } from '../../lib/api/driver.api';
import { SignaturePad } from './SignaturePad';

export interface DriverPodSheetProps {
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
    file: Blob;
    fileName: string;
    recipientName?: string | null;
    note?: string | null;
    signatureDataUrl?: string | null;
  }) => Promise<{ queued: boolean; ok: boolean; error?: string }>;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DriverPodSheet({
  open,
  task,
  stop,
  isOffline,
  onClose,
  onSubmit,
}: DriverPodSheetProps) {
  const titleId = useId();
  const formId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [note, setNote] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setRecipientName(stop?.recipient_name ?? stop?.contact_name ?? '');
    setNote('');
    setSignatureDataUrl(null);
    setLocalError(null);
    setSubmitting(false);
  }, [open, stop?.id, stop?.recipient_name, stop?.contact_name]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open || !task || !stop || typeof document === 'undefined') return null;

  const handlePick = (nextFile: File | null) => {
    setLocalError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!nextFile) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    if (nextFile.size > 10 * 1024 * 1024) {
      setLocalError('Fotografija presega 10 MB. Izberite manjšo sliko.');
      return;
    }
    setFile(nextFile);
    setPreviewUrl(URL.createObjectURL(nextFile));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) {
      setLocalError('Najprej zajemite ali izberite fotografijo potrdila dostave (POD).');
      return;
    }
    setSubmitting(true);
    setLocalError(null);
    try {
      const res = await onSubmit({
        loadId: task.load_id,
        loadNumber: task.load_number,
        stopId: stop.id,
        stopLabel: stop.location_name,
        file,
        fileName: file.name || 'pod.jpg',
        recipientName: recipientName.trim() || null,
        note: note.trim() || null,
        signatureDataUrl,
      });
      if (res.ok) {
        onClose();
      } else {
        setLocalError(res.error ?? 'Prenos POD fotografije ni uspel.');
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
              <p className="font-mono text-xs font-semibold text-vx-accent">{task.load_number}</p>
              <h2 id={titleId} className="mt-0.5 text-lg font-semibold tracking-tight text-vx-ink">
                Potrdilo dostave (POD)
              </h2>
              <p className="mt-0.5 truncate text-xs text-vx-ink-2">{stop.location_name}</p>
            </div>
            <button
              type="button"
              aria-label="Zapri okno za POD"
              onClick={onClose}
              disabled={submitting}
              className="drv-icon-btn"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <form id={formId} onSubmit={handleSubmit} className="drv-sheet-body">
          {isOffline ? (
            <div className="flex items-start gap-2.5 rounded-vx-md border border-vx-line bg-vx-risk-a-bg px-3 py-2.5 text-xs text-vx-risk-a-fg">
              <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Trenutno ste brez povezave. Fotografija in podpis se bosta varno shranila v napravo in samodejno prenesla takoj ob vrnitvi signala.
              </span>
            </div>
          ) : null}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            capture="environment"
            className="sr-only"
            aria-label="Izberi ali posnemi POD fotografijo"
            onChange={(event) => handlePick(event.target.files?.[0] ?? null)}
          />

          {previewUrl && file ? (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-vx-lg border border-vx-line-strong bg-vx-canvas">
                {/* Local object URL preview before upload; next/image does not optimize blob URLs. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Predogled zajete POD fotografije"
                  className="max-h-44 w-full object-cover"
                />
                <span className="absolute bottom-2 right-2 rounded-vx-full bg-black/75 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                  {formatFileSize(file.size)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting}
                className="drv-btn-secondary w-full"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Ponovi fotografijo
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="drv-camera-dropzone"
            >
              <span className="grid h-12 w-12 place-items-center rounded-vx-full bg-vx-accent-soft text-vx-accent">
                <Camera className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold text-vx-ink">
                Odpri kamero ali izberi fotografijo
              </span>
              <span className="text-xs text-vx-ink-2">
                Podpisani CMR ali fotografija tovora (JPG, PNG, WebP · do 10 MB)
              </span>
            </button>
          )}

          <label className="block space-y-1.5">
            <span className="text-[13px] font-semibold text-vx-ink">
              Ime prejemnika <span className="font-normal text-vx-ink-2">(neobvezno)</span>
            </span>
            <input
              type="text"
              value={recipientName}
              onChange={(event) => setRecipientName(event.target.value)}
              placeholder="npr. Petra Zupan"
              maxLength={160}
              className="drv-input"
            />
          </label>

          <SignaturePad onChange={setSignatureDataUrl} />

          <label className="block space-y-1.5">
            <span className="text-[13px] font-semibold text-vx-ink">
              Opomba ob dostavi <span className="font-normal text-vx-ink-2">(neobvezno)</span>
            </span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              maxLength={500}
              placeholder="npr. Predano na rampi 2, 12 palet brez poškodb"
              className="drv-input min-h-[64px] resize-none py-2.5"
            />
          </label>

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
          <button
            type="submit"
            form={formId}
            disabled={!file || submitting}
            className="drv-btn-primary"
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                {isOffline ? 'Shranjujem v napravo…' : 'Pošiljam POD…'}
              </>
            ) : (
              <>
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                {isOffline ? 'Shrani POD za prenos ob signalu' : 'Pošlji POD in potrdi dostavo'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
