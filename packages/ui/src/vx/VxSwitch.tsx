'use client';

import { forwardRef, useId, type ButtonHTMLAttributes } from 'react';
import { cn } from './cn';
import { FOCUS_RING, TOUCH_TARGET } from './styles';

type SwitchLabelProps =
  | { label: string; 'aria-label'?: never }
  | { label?: never; 'aria-label': string };

export type VxSwitchProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'aria-checked' | 'role' | 'onChange' | 'children'> &
  SwitchLabelProps & {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
  };

export function toggleValue(checked: boolean): boolean {
  return !checked;
}

const TRACK: Record<'on' | 'off', string> = {
  on: 'bg-vx-accent border border-vx-accent',
  off: 'bg-vx-surface-2 border border-vx-ink-3',
};

const THUMB: Record<'on' | 'off', string> = {
  on: 'translate-x-5',
  off: 'translate-x-0',
};

export const VxSwitch = forwardRef<HTMLButtonElement, VxSwitchProps>(function VxSwitch(
  { checked, onCheckedChange, label, 'aria-label': ariaLabel, disabled, className, onClick, id: idProp, ...rest },
  ref,
) {
  const generated = useId();
  const id = idProp ?? generated;
  const labelId = id + '-label';
  const state = checked ? 'on' : 'off';
  const control = (
    <button
      ref={ref}
      {...rest}
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={label ? labelId : undefined}
      disabled={disabled}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onCheckedChange(toggleValue(checked));
      }}
      className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-vx-full', TRACK[state], FOCUS_RING, TOUCH_TARGET, disabled && 'opacity-50 cursor-not-allowed', className)}
    >
      {/* State is carried by thumb position and the thumb border, never by colour alone. */}
      <span
        aria-hidden="true"
        className={cn('pointer-events-none absolute left-0.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-vx-full bg-vx-surface border border-vx-ink-3', THUMB[state])}
      />
    </button>
  );
  if (!label) return control;
  return (
    <span className="inline-flex items-center gap-2">
      {control}
      <span id={labelId} className="text-vx-body text-vx-ink">
        {label}
      </span>
    </span>
  );
});
