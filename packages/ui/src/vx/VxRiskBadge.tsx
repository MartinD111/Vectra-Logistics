'use client';

import { forwardRef, useId, type HTMLAttributes } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import type { PlainKey } from '../i18n/translate';
import type { RiskTier } from './a11y/riskTier';
import { cn } from './cn';
import { FOCUS_RING } from './styles';

// Display only: this shows the tier the API supplies. The existing backend 403 stays the only block path.
export interface VxRiskBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  tier: RiskTier;
  size?: 'sm' | 'md';
  /** Overrides the default red-tier hint and enables a reason for green and amber. */
  reason?: string;
}

const LABEL_KEYS: Record<RiskTier, PlainKey> = {
  g: 'risk.g.label',
  a: 'risk.a.label',
  r: 'risk.r.label',
};

const TIER_CLASS: Record<RiskTier, string> = {
  g: 'bg-vx-risk-g-bg text-vx-risk-g-fg',
  a: 'bg-vx-risk-a-bg text-vx-risk-a-fg',
  r: 'bg-vx-risk-r-bg text-vx-risk-r-fg',
};

const SHAPE_CLASS: Record<RiskTier, string> = {
  g: 'text-vx-risk-g-dot',
  a: 'text-vx-risk-a-dot',
  r: 'text-vx-risk-r-dot',
};

const SHAPE_NAME: Record<RiskTier, string> = { g: 'circle', a: 'triangle', r: 'octagon' };

const SHAPE_PATH: Record<RiskTier, string> = {
  g: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z',
  a: 'M8 2L15 14H1z',
  r: 'M5 1h6l4 4v6l-4 4H5l-4-4V5z',
};

const SIZE_CLASS: Record<'sm' | 'md', string> = {
  sm: 'gap-1 px-2 py-1 text-vx-label',
  md: 'gap-2 px-2 py-1 text-vx-label',
};

export const VxRiskBadge = forwardRef<HTMLSpanElement, VxRiskBadgeProps>(function VxRiskBadge(
  { tier, size = 'md', reason, className, ...rest },
  ref,
) {
  const { t } = useT();
  const tooltipId = useId();
  const reasonText = reason ?? (tier === 'r' ? t('risk.r.hint') : undefined);
  return (
    <span
      ref={ref}
      {...rest}
      role={tier === 'r' ? 'status' : undefined}
      tabIndex={reasonText ? 0 : undefined}
      aria-describedby={reasonText ? tooltipId : undefined}
      className={cn(
        'inline-flex items-center relative group font-semibold rounded-vx-sm',
        SIZE_CLASS[size],
        TIER_CLASS[tier],
        reasonText && FOCUS_RING,
        className,
      )}
    >
      <svg
        data-shape={SHAPE_NAME[tier]}
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 16 16"
        width="12"
        height="12"
        className={cn('fill-current', SHAPE_CLASS[tier])}
      >
        <path d={SHAPE_PATH[tier]} />
      </svg>
      {t(LABEL_KEYS[tier])}
      {reasonText ? (
        <span
          id={tooltipId}
          role="tooltip"
          className="hidden group-hover:block group-focus:block absolute left-0 top-full z-10 mt-1 w-56 px-2 py-1 bg-vx-surface text-vx-ink border border-vx-line-strong rounded-vx-md shadow-vx-2 text-vx-label font-normal"
        >
          {reasonText}
        </span>
      ) : null}
    </span>
  );
});
