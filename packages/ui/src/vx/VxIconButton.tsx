'use client';

import { forwardRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { cn } from './cn';
import { assertSpecificLabel } from './guards';
import { guardClick } from './VxButton';
import { FOCUS_RING, TOUCH_TARGET, type VxSize } from './styles';
import { VxTooltip } from './VxTooltip';

export type VxIconButtonVariant = 'ghost' | 'secondary';

export interface VxIconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  /** Required: an icon-only control has no other accessible name. Must be specific ("Edit client", not "Edit"). */
  'aria-label': string;
  icon: ReactNode;
  variant?: VxIconButtonVariant;
  size?: VxSize;
  /** Wrap in a VxTooltip showing the aria-label. Default true. */
  tooltip?: boolean;
  /** Test and gallery seam: forces the tooltip open. */
  tooltipOpen?: boolean;
}

const VARIANT_CLASS: Record<VxIconButtonVariant, string> = {
  ghost: 'bg-transparent text-vx-ink hover:bg-vx-surface-2',
  secondary: 'bg-vx-surface text-vx-ink border border-vx-line-strong hover:bg-vx-surface-2',
};

const SIZE_CLASS: Record<VxSize, string> = {
  sm: 'h-7 w-7',
  md: 'h-8 w-8',
  lg: 'h-10 w-10',
};

const BASE = 'inline-flex items-center justify-center rounded-vx-md';
const DISABLED = 'opacity-50 cursor-not-allowed';

export const VxIconButton = forwardRef<HTMLButtonElement, VxIconButtonProps>(function VxIconButton(
  { 'aria-label': ariaLabel, icon, variant = 'ghost', size = 'md', tooltip = true, tooltipOpen, disabled = false, onClick, className, type = 'button', ...rest },
  ref,
) {
  assertSpecificLabel(ariaLabel);
  const button = (
    <button
      ref={ref}
      {...rest}
      type={type}
      aria-label={ariaLabel}
      aria-disabled={disabled ? true : undefined}
      onClick={guardClick<MouseEvent<HTMLButtonElement>>(onClick, disabled)}
      className={cn(BASE, VARIANT_CLASS[variant], SIZE_CLASS[size], FOCUS_RING, TOUCH_TARGET, disabled && DISABLED, className)}
    >
      <span aria-hidden="true" className="inline-flex">{icon}</span>
    </button>
  );
  if (!tooltip) return button;
  return (
    <VxTooltip content={ariaLabel} open={tooltipOpen}>
      {button}
    </VxTooltip>
  );
});
