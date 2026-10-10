'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import type { PlainKey } from '../i18n/translate';
import { cn } from './cn';

export type VxStatus = 'open' | 'assigned' | 'transit' | 'exception' | 'delivered';

export interface VxStatusPillProps extends HTMLAttributes<HTMLSpanElement> {
  status: VxStatus;
  /** Pulses the dot; only honoured for the transit status. */
  live?: boolean;
}

export const STATUS_LABEL_KEYS: Record<VxStatus, PlainKey> = {
  open: 'status.open',
  assigned: 'status.assigned',
  transit: 'status.transit',
  exception: 'status.exception',
  delivered: 'status.delivered',
};

const PILL_CLASS: Record<VxStatus, string> = {
  open: 'bg-vx-st-open-bg text-vx-st-open-fg',
  assigned: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  transit: 'bg-vx-st-transit-bg text-vx-st-transit-fg',
  exception: 'bg-vx-st-exception-bg text-vx-st-exception-fg',
  delivered: 'bg-vx-st-delivered-bg text-vx-st-delivered-fg',
};

const DOT_CLASS: Record<VxStatus, string> = {
  open: 'bg-vx-st-open-dot',
  assigned: 'bg-vx-st-assigned-dot',
  transit: 'bg-vx-st-transit-dot',
  exception: 'bg-vx-st-exception-dot',
  delivered: 'bg-vx-st-delivered-dot',
};

export const VxStatusPill = forwardRef<HTMLSpanElement, VxStatusPillProps>(function VxStatusPill(
  { status, live, className, ...rest },
  ref,
) {
  const { t } = useT();
  const pulse = status === 'transit' && live === true;
  return (
    <span
      ref={ref}
      {...rest}
      className={cn(
        'inline-flex items-center gap-2 px-2 py-1 text-vx-label font-semibold rounded-vx-full',
        PILL_CLASS[status],
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn('h-2 w-2 rounded-vx-full', DOT_CLASS[status], pulse && 'animate-vx-pulse')}
      />
      {t(STATUS_LABEL_KEYS[status])}
    </span>
  );
});
