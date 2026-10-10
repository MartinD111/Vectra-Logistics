'use client';

import { AlertCircle } from 'lucide-react';
import { cn } from './cn';
import type { VxSize } from './styles';

/** A field needs a visible label or an aria-label, never neither and never both. */
export type FieldLabelProps =
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string };

export const FIELD_BASE =
  'w-full bg-vx-surface text-vx-ink border rounded-vx-md text-vx-body placeholder:text-vx-ink-3 px-3';

export const FIELD_SIZE: Record<VxSize, string> = {
  sm: 'h-7',
  md: 'h-8',
  lg: 'h-10',
};

export const FIELD_BORDER: Record<'valid' | 'invalid', string> = {
  valid: 'border-vx-line-strong',
  invalid: 'border-vx-danger',
};

export const FIELD_DISABLED = 'opacity-50 cursor-not-allowed';

export function errorIdFor(id: string): string {
  return id + '-error';
}

export function hintIdFor(id: string): string {
  return id + '-hint';
}

/** Space-separated aria-describedby value, or undefined when there is nothing to describe the field. */
export function describedBy(id: string, error: string | undefined, hint: unknown, extra?: string): string | undefined {
  const parts: string[] = [];
  if (extra) parts.push(extra);
  if (hint) parts.push(hintIdFor(id));
  if (error) parts.push(errorIdFor(id));
  return parts.length ? parts.join(' ') : undefined;
}

export function FieldLabel({ id, label }: { id: string; label: string | undefined }) {
  if (!label) return null;
  return (
    <label htmlFor={id} className="mb-1 block text-vx-label font-semibold text-vx-ink">
      {label}
    </label>
  );
}

/**
 * Hint and error text under a field. Error text is text-vx-ink, not danger: 12px danger text only has a 3:1 pair,
 * so the danger token carries the icon and the border instead. Callers pass curated copy, never raw API errors.
 */
export function FieldMessages({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  return (
    <>
      {hint ? (
        <p id={hintIdFor(id)} className="mt-1 text-vx-label text-vx-ink-2">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorIdFor(id)} className={cn('mt-1 flex items-start gap-1 text-vx-label text-vx-ink')}>
          <AlertCircle className="mt-px h-4 w-4 shrink-0 text-vx-danger" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </>
  );
}
