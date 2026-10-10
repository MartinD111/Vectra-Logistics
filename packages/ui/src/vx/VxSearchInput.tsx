'use client';

import { forwardRef, useId, type ChangeEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { FIELD_BASE, FIELD_BORDER, FIELD_DISABLED, FIELD_SIZE, FieldLabel } from './fieldShared';
import { FOCUS_RING, TOUCH_TARGET, type VxSize } from './styles';

type SearchLabelProps =
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label'?: string };

export type VxSearchInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'aria-label' | 'value' | 'onChange' | 'type'> &
  SearchLabelProps & {
    value: string;
    onValueChange: (value: string) => void;
    /** Shown on the right while the field is empty (e.g. a VxKbd passed by the caller). */
    hint?: ReactNode;
    size?: VxSize;
  };

/** Escape in a non-empty search field clears it; any other key is left alone. */
export function handleSearchKey(key: string, value: string): string | null {
  return key === 'Escape' && value !== '' ? '' : null;
}

export const VxSearchInput = forwardRef<HTMLInputElement, VxSearchInputProps>(function VxSearchInput(
  { label, 'aria-label': ariaLabel, value, onValueChange, hint, size = 'md', id: idProp, disabled, className, onKeyDown, placeholder, ...rest },
  ref,
) {
  const { t } = useT();
  const generated = useId();
  const id = idProp ?? generated;
  const hasValue = value !== '';
  const resolvedPlaceholder = placeholder ?? t('common.search.placeholder');
  return (
    <div className="w-full">
      <FieldLabel id={id} label={label} />
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vx-ink-2"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          ref={ref}
          {...rest}
          id={id}
          type="search"
          value={value}
          disabled={disabled}
          placeholder={resolvedPlaceholder}
          aria-label={label ? undefined : (ariaLabel ?? t('common.search.placeholder'))}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onValueChange(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            onKeyDown?.(event);
            const next = handleSearchKey(event.key, value);
            if (next !== null) onValueChange(next);
          }}
          className={cn(
            FIELD_BASE,
            FIELD_BORDER.valid,
            FIELD_SIZE[size],
            'appearance-none pl-9 pr-9 [&::-webkit-search-cancel-button]:appearance-none',
            FOCUS_RING,
            TOUCH_TARGET,
            disabled && FIELD_DISABLED,
            className,
          )}
        />
        {hasValue ? (
          <button
            type="button"
            aria-label={t('common.action.clearSearch')}
            onClick={() => onValueChange('')}
            className={cn('absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-vx-sm text-vx-ink-2 hover:bg-vx-surface-2', FOCUS_RING, TOUCH_TARGET)}
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : hint ? (
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2">{hint}</span>
        ) : null}
      </div>
    </div>
  );
});
