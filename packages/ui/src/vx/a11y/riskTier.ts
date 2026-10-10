export type RiskTier = 'g' | 'a' | 'r';

export interface RiskThresholds {
  amber: number;
  red: number;
}

function ratio(value: number, max: number): number {
  return max <= 0 ? 1 : value / max;
}

// DISPLAYS a tier only. The existing backend 403 stays the only block path; this never gates an action.
export function riskTier(
  value: number,
  max: number,
  thresholds: RiskThresholds = { amber: 0.7, red: 1 },
): RiskTier {
  const r = ratio(value, max);
  if (r >= thresholds.red) return 'r';
  if (r >= thresholds.amber) return 'a';
  return 'g';
}

export function meterPercent(value: number, max: number): number {
  const pct = ratio(value, max) * 100;
  return Math.min(100, Math.max(0, pct));
}
