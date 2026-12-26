'use client';

import { Users } from 'lucide-react';

interface CmrOperatorStatusProps {
  operatorName: string | null;
  isDark: boolean;
  onConfigure: () => void;
}

export function CmrOperatorStatus({ operatorName, isDark, onConfigure }: CmrOperatorStatusProps) {
  if (operatorName) {
    return (
      <div
        role="status"
        aria-label={`CMR operater: ${operatorName}`}
        className={`text-xs font-bold px-3 py-1.5 rounded-full border flex items-center gap-2 max-w-full min-w-0 ${
          isDark
            ? 'bg-emerald-900/40 text-emerald-300 border-emerald-800'
            : 'bg-emerald-100 text-emerald-700 border-emerald-200'
        }`}
      >
        <span aria-hidden="true" className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
        <span className="truncate">CMR operater: {operatorName}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onConfigure}
      aria-label="CMR operater ni izbran. Odpri nastavitve operaterja."
      className={`text-xs font-bold px-3 py-1.5 rounded-full border flex flex-wrap items-center gap-x-2 gap-y-0.5 max-w-full transition ${
        isDark
          ? 'bg-orange-900/30 text-orange-300 border-orange-800 hover:bg-orange-900/50'
          : 'bg-orange-100 text-orange-700 border-orange-200 hover:bg-orange-200'
      }`}
    >
      <Users aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
      <span>CMR operater ni izbran</span>
      <span className="underline underline-offset-2 shrink-0">Nastavi</span>
    </button>
  );
}
