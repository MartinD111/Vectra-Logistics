'use client';

import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './cn';
import { FIELD_BASE, FIELD_BORDER, FIELD_DISABLED, FIELD_SIZE, FieldLabel, FieldMessages, describedBy, type FieldLabelProps } from './fieldShared';
import { FOCUS_RING, TOUCH_TARGET, type VxSize } from './styles';

// Native select only. A searchable select is deferred (UI-SPEC); no custom listbox is implemented here.
export type VxSelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'aria-label'> &
  FieldLabelProps & {
    size?: VxSize;
    /** Curated, user-facing copy. Never pass a raw API error message. */
    error?: string;
    hint?: string;
    children: ReactNode;
  };

export const VxSelect = forwardRef<HTMLSelectElement, VxSelectProps>(function VxSelect(
  { label, 'aria-label': ariaLabel, size = 'md', error, hint, id: idProp, disabled, className, children, 'aria-describedby': describedByProp, ...rest },
  ref,
) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <div className="w-full">
      <FieldLabel id={id} label={label} />
      <div className="relative">
        <select
          ref={ref}
          {...rest}
          id={id}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint, describedByProp)}
          style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', backgroundImage: 'none', ...rest.style }}
          className={cn(FIELD_BASE, 'appearance-none pr-9', FIELD_BORDER[error ? 'invalid' : 'valid'], FIELD_SIZE[size], FOCUS_RING, TOUCH_TARGET, disabled && FIELD_DISABLED, className)}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vx-ink-2"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </div>
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  );
});
