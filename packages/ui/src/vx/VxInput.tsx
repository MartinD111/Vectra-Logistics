'use client';

import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from './cn';
import { FIELD_BASE, FIELD_BORDER, FIELD_DISABLED, FIELD_SIZE, FieldLabel, FieldMessages, describedBy, type FieldLabelProps } from './fieldShared';
import { FOCUS_RING, TOUCH_TARGET, type VxSize } from './styles';

export type VxInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'aria-label'> &
  FieldLabelProps & {
    size?: VxSize;
    /** Curated, user-facing copy. Never pass a raw API error message. */
    error?: string;
    hint?: string;
  };

export const VxInput = forwardRef<HTMLInputElement, VxInputProps>(function VxInput(
  { label, 'aria-label': ariaLabel, size = 'md', error, hint, id: idProp, disabled, className, 'aria-describedby': describedByProp, ...rest },
  ref,
) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <div className="w-full">
      <FieldLabel id={id} label={label} />
      <input
        ref={ref}
        {...rest}
        id={id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint, describedByProp)}
        className={cn(FIELD_BASE, FIELD_BORDER[error ? 'invalid' : 'valid'], FIELD_SIZE[size], FOCUS_RING, TOUCH_TARGET, disabled && FIELD_DISABLED, className)}
      />
      <FieldMessages id={id} error={error} hint={hint} />
    </div>
  );
});
