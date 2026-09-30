import { RankingPreset, RankingWeights } from './tendering.types';

export const RANKING_PRESETS: Record<Exclude<RankingPreset, 'custom'>, RankingWeights> = {
  balanced: { weight_on_time: 0.40, weight_acceptance: 0.35, weight_cost: 0.25 },
  cost: { weight_on_time: 0.20, weight_acceptance: 0.20, weight_cost: 0.60 },
  reliability: { weight_on_time: 0.50, weight_acceptance: 0.40, weight_cost: 0.10 },
  speed: { weight_on_time: 0.30, weight_acceptance: 0.60, weight_cost: 0.10 },
};

export function resolveAndNormalizeWeights(
  presetName?: string,
  customWeights?: Partial<RankingWeights> | { weightOnTime?: number; weightAcceptance?: number; weightCost?: number }
): { preset: RankingPreset; weights: RankingWeights } {
  const normalizedName = (presetName || 'balanced').toLowerCase() as RankingPreset;

  if (normalizedName === 'custom' && customWeights) {
    const rawInput = customWeights as Record<string, unknown>;
    const rawOnTime = Number(rawInput.weight_on_time ?? rawInput.weightOnTime) || 0;
    const rawAcceptance = Number(rawInput.weight_acceptance ?? rawInput.weightAcceptance) || 0;
    const rawCost = Number(rawInput.weight_cost ?? rawInput.weightCost) || 0;

    const total = rawOnTime + rawAcceptance + rawCost;
    if (total <= 0) {
      return { preset: 'balanced', weights: { ...RANKING_PRESETS.balanced } };
    }

    return {
      preset: 'custom',
      weights: {
        weight_on_time: Math.round((rawOnTime / total) * 100) / 100,
        weight_acceptance: Math.round((rawAcceptance / total) * 100) / 100,
        weight_cost: Math.round((rawCost / total) * 100) / 100,
      },
    };
  }

  const standard = RANKING_PRESETS[normalizedName as Exclude<RankingPreset, 'custom'>];
  if (standard) {
    return {
      preset: normalizedName,
      weights: { ...standard },
    };
  }

  return {
    preset: 'balanced',
    weights: { ...RANKING_PRESETS.balanced },
  };
}
