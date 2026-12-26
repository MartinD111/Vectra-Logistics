'use client';

// The finished, runnable mini program — no builder chrome. Used both as the
// standalone /run experience and as the builder's live preview.

import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { VxButton } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { ExecutionHistory } from './ExecutionHistory';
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
      <div className={compact ? 'min-w-0' : 'mx-auto min-w-0 max-w-4xl px-4 py-8 text-vx-ink'}>
        <PlayerHeader config={config} compact={compact} />
        {programId && <PlayerHistory config={config} programId={programId} onConfig={setConfig} />}
        <div className="min-w-0 space-y-4">
          <ProgramPages blocks={config.blocks} renderBlock={b => <BlockView block={b} />} />
          {config.blocks.length === 0 && (
            <MiniProgramEmptyState editHref={editHref} compact={compact} />
          )}
        </div>
      </div>
    </RuntimeProvider>
  );
}

function PlayerHeader({ config, compact }: { config: MiniProgramConfig; compact: boolean }) {
  const rt = useRuntime();
  const TitleTag = compact ? 'h4' : 'h1';
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-vx-lg bg-vx-accent text-vx-accent-fg shadow-vx-1"
          style={config.meta.accent ? { backgroundColor: config.meta.accent, color: '#FFFFFF' } : undefined}
        >
          <BlockIcon name={config.meta.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <TitleTag
            className={
              compact
                ? 'text-vx-heading font-semibold text-vx-ink [overflow-wrap:anywhere]'
                : 'text-vx-display font-semibold text-vx-ink [overflow-wrap:anywhere]'
            }
          >
            {config.meta.title}
          </TitleTag>
          {config.meta.subtitle && (
            <p className="mt-0.5 text-vx-body text-vx-ink-2 [overflow-wrap:anywhere]">{config.meta.subtitle}</p>
          )}
        </div>
      </div>
      <VxButton
        type="button"
        variant="secondary"
        size="md"
        className="min-h-11"
        onClick={rt.resetAll}
        title="Reset"
        leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        Reset
      </VxButton>
    </div>
  );
}

function PlayerHistory({ config, programId, onConfig }: { config: MiniProgramConfig; programId: string; onConfig: (config: MiniProgramConfig) => void }) {
  const rt = useRuntime();
  return <ExecutionHistory config={config} programId={programId} onRestore={snapshot => { onConfig(snapshot.definition); rt.restoreState(snapshot.state); }} />;
}
