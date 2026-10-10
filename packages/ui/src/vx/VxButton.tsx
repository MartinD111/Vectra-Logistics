'use client';

import { forwardRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { FOCUS_RING, SR_ONLY, TOUCH_TARGET, type VxSize } from './styles';

export type VxButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface VxButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: VxButtonVariant;
  size?: VxSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASS: Record<VxButtonVariant, string> = {
  primary: 'bg-vx-accent text-vx-accent-fg hover:brightness-95',
  secondary: 'bg-vx-surface text-vx-ink border border-vx-line-strong hover:bg-vx-surface-2',
  ghost: 'bg-transparent text-vx-ink hover:bg-vx-surface-2',
  danger: 'bg-vx-danger text-vx-danger-fg hover:brightness-95',
};

const SIZE_CLASS: Record<VxSize, string> = {
  sm: 'h-7 px-2 text-vx-label',
  md: 'h-8 px-3 text-vx-body',
  lg: 'h-10 px-4 text-vx-body',
};

const BASE = 'relative inline-flex items-center justify-center gap-2 font-semibold rounded-vx-md whitespace-nowrap';
const DISABLED = 'opacity-50 cursor-not-allowed';

/**
 * Click guard shared by loading and disabled states. Blocked clicks never reach the handler and are
 * default-prevented so a loading submit button can not submit its form twice.
 */
export function guardClick<E extends { preventDefault(): void }>(
  handler: ((event: E) => void) | undefined,
  blocked: boolean,
): (event: E) => void {
  return (event: E) => {
    if (blocked) {
      event.preventDefault();
      return;
    }
    handler?.(event);
  };
}

/**
 * Danger is for destructive actions only. Keep at most one primary button in a card or dialog
 * (focal-point rule). Disabled uses aria-disabled so the button stays in the tab order.
 */
export const VxButton = forwardRef<HTMLButtonElement, VxButtonProps>(function VxButton(
  { variant = 'secondary', size = 'md', loading = false, disabled = false, leftIcon, rightIcon, onClick, className, children, type = 'button', ...rest },
  ref,
) {
  const { t } = useT();
  const blocked = loading || disabled;
  return (
    <button
      ref={ref}
      {...rest}
      type={type}
      aria-busy={loading ? true : undefined}
      aria-disabled={blocked ? true : undefined}
      onClick={guardClick<MouseEvent<HTMLButtonElement>>(onClick, blocked)}
      className={cn(BASE, VARIANT_CLASS[variant], SIZE_CLASS[size], FOCUS_RING, TOUCH_TARGET, blocked && DISABLED, className)}
    >
      <span className={cn('inline-flex items-center justify-center gap-2', loading && 'invisible')}>
        {leftIcon ? <span aria-hidden="true" className="inline-flex">{leftIcon}</span> : null}
        {children}
        {rightIcon ? <span aria-hidden="true" className="inline-flex">{rightIcon}</span> : null}
      </span>
      {loading ? (
        <>
          <span className="absolute inset-0 flex items-center justify-center">
            <span aria-hidden="true" className="h-4 w-4 animate-vx-spin rounded-vx-full border-2 border-current border-t-transparent" />
          </span>
          <span className={SR_ONLY}>{t('common.loading.label')}</span>
        </>
      ) : null}
    </button>
  );
});
