'use client';

import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

export type VxCardVariant = 'flat' | 'raised';
export type VxCardPadding = 'md' | 'lg';

export interface VxCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  variant?: VxCardVariant;
  padding?: VxCardPadding;
  header?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}

const VARIANT_CLASS: Record<VxCardVariant, string> = {
  flat: '',
  raised: 'shadow-vx-1',
};

const PADDING_CLASS: Record<VxCardPadding, string> = {
  md: 'p-4',
  lg: 'p-6',
};

export const VxCard = forwardRef<HTMLDivElement, VxCardProps>(function VxCard(
  { variant = 'flat', padding = 'lg', header, actions, footer, children, className, ...rest },
  ref,
) {
  const hasHeader = header !== undefined && header !== null && header !== false;
  const hasActions = actions !== undefined && actions !== null && actions !== false;
  const hasFooter = footer !== undefined && footer !== null && footer !== false;
  return (
    <div
      ref={ref}
      {...rest}
      className={cn(
        'bg-vx-surface border border-vx-line rounded-vx-lg text-vx-ink',
        VARIANT_CLASS[variant],
        PADDING_CLASS[padding],
        className,
      )}
    >
      {hasHeader || hasActions ? (
        <div className="flex items-center justify-between gap-4 mb-4">
          {typeof header === 'string' ? <div className="text-vx-heading font-semibold">{header}</div> : header}
          {hasActions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
      {hasFooter ? <div className="mt-4 pt-4 border-t border-vx-line">{footer}</div> : null}
    </div>
  );
});
