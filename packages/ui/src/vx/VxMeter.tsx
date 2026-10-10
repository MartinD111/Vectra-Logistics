'use client';

import { forwardRef, type HTMLAttributes } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import type { PlainKey } from '../i18n/translate';
import { meterPercent, riskTier, type RiskThresholds, type RiskTier } from './a11y/riskTier';
import { cn } from './cn';

// Display only: the tier is derived for colour and text; the backend 403 stays the only block path.
export interface VxMeterProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  value: number;
  max: number;
  variant?: 'neutral' | 'risk';
  thresholds?: RiskThresholds;
  label?: string;
  valueText?: string;
}

const FILL_CLASS: Record<RiskTier, string> = {
  g: 'bg-vx-risk-g-dot',
  a: 'bg-vx-risk-a-dot',
  r: 'bg-vx-risk-r-dot',
};

const TEXT_CLASS: Record<RiskTier, string> = {
  g: 'text-vx-risk-g-fg',
  a: 'text-vx-risk-a-fg',
  r: 'text-vx-risk-r-fg',
};

const LABEL_KEYS: Record<RiskTier, PlainKey> = {
  g: 'risk.g.label',
  a: 'risk.a.label',
  r: 'risk.r.label',
};

export const VxMeter = forwardRef<HTMLDivElement, VxMeterProps>(function VxMeter(
  { value, max, variant = 'neutral', thresholds, label, valueText, className, ...rest },
  ref,
) {
  const { t } = useT();
  const safeMax = Math.max(0, max);
  const now = Math.min(safeMax, Math.max(0, value));
  const percent = meterPercent(value, max);
  const tier: RiskTier | null = variant === 'risk' ? riskTier(value, max, thresholds) : null;
  const text =
    valueText ?? t('a11y.meter.valueText', { label: label ?? '', value: now, max }).replace(/^:\s*/, '');
  return (
    <div ref={ref} {...rest} className={cn('w-full', className)}>
      {label || tier ? (
        <div className="flex items-center justify-between mb-1 text-vx-label text-vx-ink-2">
          <span>{label}</span>
          {tier ? <span className={cn('font-semibold', TEXT_CLASS[tier])}>{t(LABEL_KEYS[tier])}</span> : null}
        </div>
      ) : null}
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={now}
        aria-valuetext={text}
        aria-label={label}
        className="bg-vx-surface-2 rounded-vx-full h-2 overflow-hidden"
      >
        <div
          data-tier={tier ?? undefined}
          className={cn('h-full rounded-vx-full', tier ? FILL_CLASS[tier] : 'bg-vx-accent')}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
});
