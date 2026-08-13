'use client';

import React from 'react';
import { Zap, Layers, ArrowRight, CheckCircle2 } from 'lucide-react';
import { BLOCK_REGISTRY } from '@/lib/miniProgram/blocks';

export interface BlueprintPreviewCardProps {
  blueprint: {
    meta?: { title?: string; subtitle?: string };
    blocks?: Array<{ id?: string; kind: string; [key: string]: unknown }>;
  };
  onEditBlock?: (blockId: string) => void;
}

export function BlueprintPreviewCard({ blueprint, onEditBlock }: BlueprintPreviewCardProps) {
  const meta = blueprint?.meta ?? {};
  const blocks = Array.isArray(blueprint?.blocks) ? blueprint.blocks : [];

  return (
    <div className="border border-purple-200 bg-purple-50/40 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-semibold text-gray-900 text-base">{meta.title || 'Generated Mini Program Blueprint'}</h4>
            {meta.subtitle && <p className="text-xs text-gray-500">{meta.subtitle}</p>}
          </div>
        </div>
        <span className="bg-purple-100 text-purple-700 text-xs font-semibold px-2.5 py-1 rounded-full">
          {blocks.length} {blocks.length === 1 ? 'Block' : 'Blocks'}
        </span>
      </div>

      <div className="space-y-2 pt-2">
        {blocks.map((blk, idx) => {
          const def = BLOCK_REGISTRY.find((d) => d.kind === blk.kind);
          const group = def?.group ?? 'block';
          const title = def?.title ?? blk.kind;

          const groupColor =
            group === 'input'
              ? 'bg-blue-100 text-blue-700 border-blue-200'
              : group === 'process'
              ? 'bg-amber-100 text-amber-700 border-amber-200'
              : 'bg-emerald-100 text-emerald-700 border-emerald-200';

          return (
            <div
              key={blk.id || `blk-${idx}`}
              onClick={() => blk.id && onEditBlock?.(blk.id)}
              className="flex items-center justify-between bg-white border border-gray-200 rounded-lg p-3 shadow-xs hover:border-purple-300 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-gray-400 w-5">{idx + 1}.</span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-gray-900">{title}</span>
                    <span className={`text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded border ${groupColor}`}>
                      {group}
                    </span>
                  </div>
                  {def?.description && <p className="text-xs text-gray-500 mt-0.5">{def.description}</p>}
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-gray-300" />
            </div>
          );
        })}

        {blocks.length === 0 && (
          <div className="text-center py-6 text-xs text-gray-400 border border-dashed rounded-lg">
            No mini-program blocks defined in this blueprint.
          </div>
        )}
      </div>
    </div>
  );
}
