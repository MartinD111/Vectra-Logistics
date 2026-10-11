'use client';

import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

export interface AuthFieldProps {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  required?: boolean;
  placeholder?: string;
  error?: string;
  /** Marks the field invalid without a per-field message (e.g. a form-level credentials error). */
  invalid?: boolean;
  labelAction?: ReactNode;
  trailing?: ReactNode;
}

export function AuthField({ id, label, type = 'text', value, onChange, autoComplete, required, placeholder, error, invalid, labelAction, trailing }: AuthFieldProps) {
  const errorId = `${id}-error`;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="text-vx-label font-semibold text-vx-ink-2">
          {label}
        </label>
        {labelAction}
      </div>
      <div className="relative">
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          required={required}
          placeholder={placeholder}
          aria-invalid={error || invalid ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={trailing ? 'auth-input text-vx-body pr-10' : 'auth-input text-vx-body'}
        />
        {trailing ? <div className="absolute right-2 top-1/2 -translate-y-1/2">{trailing}</div> : null}
      </div>
      {error ? (
        <p id={errorId} className="mt-1 flex items-start gap-1 text-vx-label text-vx-risk-r-fg">
          <AlertTriangle className="mt-px h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
