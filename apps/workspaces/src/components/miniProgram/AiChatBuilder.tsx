'use client';

import { MAX_PROGRAM_PROMPT_CHARS, type AiTask, type PatchOperation } from '@/lib/miniProgram/aiPatch';
import type { MiniProgramConfig } from '@/lib/miniProgram/blocks';
import AiGeneratePanel from './AiGeneratePanel';

export interface AiChatBuilderProps {
  config: MiniProgramConfig;
  revision: number;
  selectedId: string | null;
  initialTask: AiTask;
  initialPrompt: string;
  intentVersion?: number;
  onClose: () => void;
  onIntentResolved: () => void;
  onApply: (operations: PatchOperation[], baseRevision: number, selectedTarget: string | null) => string | null;
}

export default function AiChatBuilder(props: AiChatBuilderProps) {
  return (
    <section aria-label="Program AI chat" className="min-w-0">
      <AiGeneratePanel {...props} promptMaxLength={MAX_PROGRAM_PROMPT_CHARS} workflow />
    </section>
  );
}
