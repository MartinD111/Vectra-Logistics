'use client';

// The finished, runnable mini program — no builder chrome. Used both as the
// standalone /run experience and as the builder's live preview.

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { ExecutionHistory } from './ExecutionHistory';
import { RotateCcw } from 'lucide-react';
import type { MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { RuntimeProvider, useRuntime } from '@/lib/miniProgram/runtime';
import { BlockView } from './BlockView';
import { ProgramPages } from './ProgramPages';
import PluginTransformRunner from './PluginTransformRunner';
import { BlockIcon } from './icon';
import { MiniProgramEmptyState } from './MiniProgramEmptyState';

export default function MiniProgramPlayer({ config, compact = false, editHref, programId }: { config: MiniProgramConfig; compact?: boolean; editHref: string; programId?: string }) {
  const { user } = useAuth();
  return <PlayerSession key={`${user?.company_id}:${user?.id}:${programId ?? editHref}`} config={config} compact={compact} editHref={editHref} programId={programId} />;
}

function PlayerSession({ config: original, compact, editHref, programId }: { config: MiniProgramConfig; compact: boolean; editHref: string; programId?: string }) {
  const [config, setConfig] = useState(original);
  useEffect(() => setConfig(original), [original]);
  return (
    <RuntimeProvider config={config}>
      <PluginTransformRunner blocks={config.blocks} />
      <div className={compact ? '' : 'max-w-4xl mx-auto px-4 py-8'}>
        <PlayerHeader config={config} />
        {programId && <PlayerHistory config={config} programId={programId} onConfig={setConfig} />}
        <div className="space-y-4">
          <ProgramPages blocks={config.blocks} renderBlock={b => <BlockView block={b} />} />
          {config.blocks.length === 0 && (
            <MiniProgramEmptyState editHref={editHref} compact={compact} />
          )}
        </div>
      </div>
    </RuntimeProvider>
  );
}

function PlayerHeader({ config }: { config: MiniProgramConfig }) {
  const rt = useRuntime();
  return (
    <div className="flex items-center justify-between gap-3 mb-6">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
          style={{ backgroundColor: config.meta.accent ?? '#2563eb' }}>
          <BlockIcon name={config.meta.icon} className="w-5 h-5" />
        </span>
        <div>
          <h1 className="text-xl font-black tracking-tight text-gray-900 dark:text-white">{config.meta.title}</h1>
          {config.meta.subtitle && <p className="text-sm text-gray-500 dark:text-gray-400">{config.meta.subtitle}</p>}
        </div>
      </div>
      <button onClick={rt.resetAll} title="Reset"
        className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
        <RotateCcw className="w-3.5 h-3.5" /> Reset
      </button>
    </div>
  );
}

function PlayerHistory({ config, programId, onConfig }: { config: MiniProgramConfig; programId: string; onConfig: (config: MiniProgramConfig) => void }) {
  const rt = useRuntime();
  return <ExecutionHistory config={config} programId={programId} onRestore={snapshot => { onConfig(snapshot.definition); rt.restoreState(snapshot.state); }} />;
}
