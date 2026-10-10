'use client';

import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

export type VxBadgeVariant = 'neutral' | 'accent' | 'count';

export interface VxBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: VxBadgeVariant;
  children: ReactNode;
}

const VARIANT_CLASS: Record<VxBadgeVariant, string> = {
  neutral: 'bg-vx-surface-2 text-vx-ink',
  accent: 'bg-vx-accent-soft text-vx-ink',
  count: 'bg-vx-accent text-vx-accent-fg font-mono tabular-nums',
};

export const VxBadge = forwardRef<HTMLSpanElement, VxBadgeProps>(function VxBadge(
  { variant = 'neutral', children, className, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      {...rest}
      className={cn(
        'inline-flex items-center px-2 py-1 text-vx-label font-semibold rounded-vx-sm',
        VARIANT_CLASS[variant],
        className,
      )}
    >
      {children}
    </span>
  );
});
