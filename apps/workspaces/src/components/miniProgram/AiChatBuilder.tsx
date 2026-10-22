'use client';

import { useT } from '@vectra/ui';
import { MAX_PROGRAM_PROMPT_CHARS, type AiTask, type PatchOperation } from '@/lib/miniProgram/aiPatch';
import type { MiniProgramConfig } from '@/lib/miniProgram/blocks';
import AiGeneratePanel from './AiGeneratePanel';

export interface AiChatBuilderProps {
  config: MiniProgramConfig;
  revision: number;
  selectedId: string | null;
  initialTask: AiTask;
  initialPrompt: string;
  onClose: () => void;
  onIntentResolved: () => void;
  onApply: (operations: PatchOperation[], baseRevision: number, selectedTarget: string | null) => string | null;
}

export default function AiChatBuilder(props: AiChatBuilderProps) {
  const { t } = useT();
  return (
    <section aria-labelledby="program-ai-heading" className="min-w-0 space-y-3">
      <header>
        <h2 id="program-ai-heading" className="text-vx-heading font-semibold text-vx-ink">{t('programs.ai.title')}</h2>
        <p className="mt-1 text-vx-label text-vx-ink-2">{t('programs.ai.intro')}</p>
      </header>
      <AiGeneratePanel {...props} promptMaxLength={MAX_PROGRAM_PROMPT_CHARS} />
    </section>
  );
}
