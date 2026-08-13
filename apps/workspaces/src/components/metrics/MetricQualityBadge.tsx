'use client';

import React from 'react';
import { MetricQualityStatus } from '../../lib/api/metrics.api';

export interface MetricQualityBadgeProps {
  status: MetricQualityStatus;
  remediationHint?: string | null;
  size?: 'sm' | 'md';
  className?: string;
}

export const MetricQualityBadge: React.FC<MetricQualityBadgeProps> = ({
  status,
  remediationHint,
  size = 'sm',
  className = '',
}) => {
  const configs: Record<MetricQualityStatus, { label: string; bg: string; text: string; dot: string }> = {
    exact: {
      label: 'Verified',
      bg: 'bg-emerald-500/10 border-emerald-500/30 dark:bg-emerald-950/40 dark:border-emerald-700/50',
      text: 'text-emerald-700 dark:text-emerald-400',
      dot: 'bg-emerald-500',
    },
    estimated: {
      label: 'Estimated',
      bg: 'bg-blue-500/10 border-blue-500/30 dark:bg-blue-950/40 dark:border-blue-700/50',
      text: 'text-blue-700 dark:text-blue-400',
      dot: 'bg-blue-500',
    },
    stale: {
      label: 'Stale',
      bg: 'bg-amber-500/10 border-amber-500/30 dark:bg-amber-950/40 dark:border-amber-700/50',
      text: 'text-amber-700 dark:text-amber-400',
      dot: 'bg-amber-500',
    },
    missing: {
      label: 'Missing',
      bg: 'bg-zinc-500/10 border-zinc-500/30 dark:bg-zinc-800/40 dark:border-zinc-700/50',
      text: 'text-zinc-700 dark:text-zinc-400',
      dot: 'bg-zinc-500',
    },
  };

  const config = configs[status] || configs.missing;
  const padding = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium transition-colors ${config.bg} ${config.text} ${padding} ${className}`}
      title={remediationHint || undefined}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
};
