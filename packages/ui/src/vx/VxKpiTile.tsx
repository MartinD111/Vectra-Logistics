'use client';

import { forwardRef, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { cn } from './cn';
import { FOCUS_RING, TOUCH_TARGET } from './styles';
import { VxSkeleton } from './VxSkeleton';

export type VxTrend = 'up' | 'down' | 'flat';

export interface VxKpiTileProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'onClick'> {
  label: string;
  /** Callers format the number; the tile renders it as given. */
  value: ReactNode;
  delta?: string;
  trend?: VxTrend;
  status?: ReactNode;
  loading?: boolean;
  href?: string;
  onClick?: () => void;
}

const TREND_ICON: Record<VxTrend, typeof ArrowUp> = {
  up: ArrowUp,
  down: ArrowDown,
  flat: Minus,
};

const BASE = 'block w-full text-left bg-vx-surface border border-vx-line rounded-vx-lg p-4 text-vx-ink';
const INTERACTIVE = 'cursor-pointer hover:bg-vx-surface-2';

export const VxKpiTile = forwardRef<HTMLElement, VxKpiTileProps>(function VxKpiTile(
  { label, value, delta, trend = 'flat', status, loading, href, onClick, className, ...rest },
  ref,
) {
  const TrendIcon = TREND_ICON[trend];
  // Focal-point rule: the KPI value is the visual anchor of a dashboard row.
  const content = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-vx-label text-vx-ink-2">{label}</span>
        {status}
      </span>
      {loading ? (
        <span className="mt-2 flex flex-col gap-2">
          <VxSkeleton height={32} width="60%" announce />
          <VxSkeleton height={12} width="40%" />
        </span>
      ) : (
        <>
          <span className="mt-2 block font-mono text-vx-display font-semibold tabular-nums text-vx-ink">{value}</span>
          {delta ? (
            <span className="mt-1 flex items-center gap-1 text-vx-label text-vx-ink-2">
              <TrendIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {delta}
            </span>
          ) : null}
        </>
      )}
    </>
  );
  const busy = loading ? true : undefined;

  if (href) {
    return (
      <a
        ref={ref as Ref<HTMLAnchorElement>}
        {...(rest as HTMLAttributes<HTMLAnchorElement>)}
        href={href}
        aria-busy={busy}
        className={cn(BASE, INTERACTIVE, FOCUS_RING, TOUCH_TARGET, className)}
      >
        {content}
      </a>
    );
  }
  if (onClick) {
    return (
      <button
        ref={ref as Ref<HTMLButtonElement>}
        {...(rest as HTMLAttributes<HTMLButtonElement>)}
        type="button"
        onClick={onClick}
        aria-busy={busy}
        className={cn(BASE, INTERACTIVE, FOCUS_RING, TOUCH_TARGET, className)}
      >
        {content}
      </button>
    );
  }
  return (
    <div ref={ref as Ref<HTMLDivElement>} {...(rest as HTMLAttributes<HTMLDivElement>)} aria-busy={busy} className={cn(BASE, className)}>
      {content}
    </div>
  );
});
