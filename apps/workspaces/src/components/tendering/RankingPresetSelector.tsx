'use client';

import { useState, useEffect, type ComponentType } from 'react';
import { Scale, DollarSign, ShieldCheck, Zap, Sliders } from 'lucide-react';
import { RankingPreset, RankingWeights } from '../../lib/api/tendering.api';

export interface RankingPresetSelectorProps {
  value: RankingPreset;
  customWeights?: RankingWeights;
  onChange: (selection: { preset: RankingPreset; weights: RankingWeights }) => void;
  className?: string;
}

export const PRESET_CONFIGS: {
  id: RankingPreset;
  title: string;
  concept: string;
  weights: RankingWeights;
  icon: ComponentType<{ className?: string }>;
  tokenClass: string;
  activeBorderClass: string;
}[] = [
  {
    id: 'balanced',
    title: 'Balanced',
    concept: 'Standard everyday freight balancing service and cost',
    weights: { weight_on_time: 0.40, weight_acceptance: 0.35, weight_cost: 0.25 },
    icon: Scale,
    tokenClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30',
    activeBorderClass: 'border-blue-500 ring-1 ring-blue-500/30',
  },
  {
    id: 'cost',
    title: 'Cost Priority',
    concept: 'Budget-conscious loads with flexible delivery schedules',
    weights: { weight_on_time: 0.20, weight_acceptance: 0.20, weight_cost: 0.60 },
    icon: DollarSign,
    tokenClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    activeBorderClass: 'border-emerald-500 ring-1 ring-emerald-500/30',
  },
  {
    id: 'reliability',
    title: 'Reliability Priority',
    concept: 'High-value, pharmaceutical, or strict JIT manufacturing loads',
    weights: { weight_on_time: 0.50, weight_acceptance: 0.40, weight_cost: 0.10 },
    icon: ShieldCheck,
    tokenClass: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30',
    activeBorderClass: 'border-purple-500 ring-1 ring-purple-500/30',
  },
  {
    id: 'speed',
    title: 'Speed Priority',
    concept: 'Urgent loads requiring rapid carrier acceptance',
    weights: { weight_on_time: 0.30, weight_acceptance: 0.60, weight_cost: 0.10 },
    icon: Zap,
    tokenClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30',
    activeBorderClass: 'border-amber-500 ring-1 ring-amber-500/30',
  },
  {
    id: 'custom',
    title: 'Custom Weights',
    concept: 'Set interactive custom slider criteria weights',
    weights: { weight_on_time: 0.40, weight_acceptance: 0.35, weight_cost: 0.25 },
    icon: Sliders,
    tokenClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30',
    activeBorderClass: 'border-indigo-500 ring-1 ring-indigo-500/30',
  },
];

export function RankingPresetSelector({
  value,
  customWeights,
  onChange,
  className = '',
}: RankingPresetSelectorProps) {
  const [showPercentages, setShowPercentages] = useState(false);
  const [sliderOnTime, setSliderOnTime] = useState<number>(
    Math.round((customWeights?.weight_on_time ?? 0.40) * 100)
  );
  const [sliderAcceptance, setSliderAcceptance] = useState<number>(
    Math.round((customWeights?.weight_acceptance ?? 0.35) * 100)
  );
  const [sliderCost, setSliderCost] = useState<number>(
    Math.round((customWeights?.weight_cost ?? 0.25) * 100)
  );

  const total = sliderOnTime + sliderAcceptance + sliderCost;
  const normOnTime = total > 0 ? Math.round((sliderOnTime / total) * 100) / 100 : 0.40;
  const normAcceptance = total > 0 ? Math.round((sliderAcceptance / total) * 100) / 100 : 0.35;
  const normCost = total > 0 ? Math.round((sliderCost / total) * 100) / 100 : 0.25;

  const handleSelectPreset = (presetId: RankingPreset) => {
    if (presetId === 'custom') {
      onChange({
        preset: 'custom',
        weights: {
          weight_on_time: normOnTime,
          weight_acceptance: normAcceptance,
          weight_cost: normCost,
        },
      });
    } else {
      const presetDef = PRESET_CONFIGS.find((p) => p.id === presetId);
      if (presetDef) {
        onChange({
          preset: presetId,
          weights: { ...presetDef.weights },
        });
      }
    }
  };

  const handleSliderChange = (type: 'onTime' | 'acceptance' | 'cost', rawVal: number) => {
    const val = Math.max(0, Math.min(100, rawVal));
    let newOt = sliderOnTime;
    let newAcc = sliderAcceptance;
    let newCost = sliderCost;

    if (type === 'onTime') {
      newOt = val;
      setSliderOnTime(val);
    } else if (type === 'acceptance') {
      newAcc = val;
      setSliderAcceptance(val);
    } else {
      newCost = val;
      setSliderCost(val);
    }

    const newTotal = newOt + newAcc + newCost;
    const finalWeights: RankingWeights = {
      weight_on_time: newTotal > 0 ? Math.round((newOt / newTotal) * 100) / 100 : 0.40,
      weight_acceptance: newTotal > 0 ? Math.round((newAcc / newTotal) * 100) / 100 : 0.35,
      weight_cost: newTotal > 0 ? Math.round((newCost / newTotal) * 100) / 100 : 0.25,
    };

    onChange({
      preset: 'custom',
      weights: finalWeights,
    });
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Carrier Ranking Preset
        </label>
        <button
          type="button"
          onClick={() => setShowPercentages((prev) => !prev)}
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          title="Click to toggle exact percentage weights breakdown"
        >
          {showPercentages ? 'Hide exact weights' : 'Show exact weights'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {PRESET_CONFIGS.map((preset) => {
          const Icon = preset.icon;
          const isSelected = value === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${
                isSelected
                  ? `${preset.activeBorderClass} bg-slate-100 dark:bg-slate-800/90 shadow-sm`
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div
                className={`p-2 rounded-lg border shrink-0 ${preset.tokenClass}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {preset.title}
                  </span>
                  {isSelected && (
                    <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {preset.concept}
                </p>
                {showPercentages && preset.id !== 'custom' && (
                  <div className="mt-1.5 pt-1 border-t border-slate-200/50 dark:border-slate-700/50 flex items-center gap-1.5 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                    <span>OTD: {Math.round(preset.weights.weight_on_time * 100)}%</span>
                    <span>•</span>
                    <span>Acc: {Math.round(preset.weights.weight_acceptance * 100)}%</span>
                    <span>•</span>
                    <span>Cost: {Math.round(preset.weights.weight_cost * 100)}%</span>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {value === 'custom' && (
        <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 space-y-3.5 mt-2 animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-300">
              Interactive Custom Criteria Weights
            </span>
            <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
              Normalized: OTD {Math.round(normOnTime * 100)}% • Accept{' '}
              {Math.round(normAcceptance * 100)}% • Cost {Math.round(normCost * 100)}%
            </span>
          </div>

          <div className="space-y-3 pt-1">
            {/* On-Time Delivery Slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">
                  On-Time Delivery (OTD)
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  {sliderOnTime}% ({Math.round(normOnTime * 100)}% norm)
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={sliderOnTime}
                onChange={(e) => handleSliderChange('onTime', Number(e.target.value))}
                className="w-full accent-blue-600 dark:accent-blue-400 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
              />
            </div>

            {/* Acceptance Rate Slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">
                  Historical Acceptance Rate
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  {sliderAcceptance}% ({Math.round(normAcceptance * 100)}% norm)
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={sliderAcceptance}
                onChange={(e) => handleSliderChange('acceptance', Number(e.target.value))}
                className="w-full accent-amber-600 dark:accent-amber-400 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
              />
            </div>

            {/* Cost Score Slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-700 dark:text-slate-300">
                  Cost Competitiveness vs Target
                </span>
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  {sliderCost}% ({Math.round(normCost * 100)}% norm)
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={sliderCost}
                onChange={(e) => handleSliderChange('cost', Number(e.target.value))}
                className="w-full accent-emerald-600 dark:accent-emerald-400 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
