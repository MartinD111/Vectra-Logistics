'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useT } from '@vectra/ui';
import { blockDef, type Block, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { RuntimeProvider } from '@/lib/miniProgram/runtime';
import { getPlugin } from '@/lib/miniProgram/plugins/registry';
import { BlockView } from './BlockView';
import { ProgramPages } from './ProgramPages';
import PluginTransformRunner from './PluginTransformRunner';

function blockMeta(block: Block) {
  return block.kind === 'plugin' ? getPlugin(block.pluginId) : blockDef(block.kind);
}

const buttonClass = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-vx-md px-3 text-vx-label text-vx-ink hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent';

/** Working preview: configuration changes are proposed by AI and accepted by the host. */
export default function MiniProgramBuilder({ config, headerSlot, selectedId = null, onSelectionChange, onAskAi, onCreateAi }: {
  config: MiniProgramConfig;
  headerSlot?: ReactNode;
  selectedId?: string | null;
  onSelectionChange?: (id: string | null) => void;
  onAskAi?: (id: string, initiator: HTMLButtonElement) => void;
  onCreateAi?: (initiator: HTMLButtonElement) => void;
}) {
  const { t } = useT();
  const targets = useRef(new Map<string, HTMLButtonElement>());
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (selectedId && !config.blocks.some(block => block.id === selectedId)) onSelectionChange?.(null);
  }, [config.blocks, selectedId, onSelectionChange]);

  const select = (id: string) => { if (selectedId !== id) onSelectionChange?.(id); };
  const selectContent = (id: string, target: EventTarget | null) => {
    // Adding selection actions during pointer-down can move the label/control
    // before pointer-up, swallowing file choosers and other native activation.
    if ((target as HTMLElement | null)?.closest?.('input,textarea,select,button,label,a')) return;
    select(id);
  };

  return <RuntimeProvider config={config} debounceMs={200}>
    <PluginTransformRunner blocks={config.blocks} />
    <header className="workspace-program-document-header mb-6 space-y-2">
      <h1 ref={titleRef} tabIndex={-1} className="break-words text-vx-display font-semibold text-vx-ink">{config.meta.title}</h1>
      {config.meta.subtitle && <p className="text-vx-body text-vx-ink-2">{config.meta.subtitle}</p>}
      <p className="text-vx-label text-vx-ink-2">{t('programs.builder.aiOnlyHint')}</p>
    </header>
    {headerSlot}
    {!config.blocks.length && <div className="workspace-program-empty py-12">
      <h2 className="text-vx-heading font-semibold">{t('programs.builder.startTitle')}</h2>
      <p className="mt-3 text-vx-body text-vx-ink-2">{t('programs.builder.startBody')}</p>
      {onCreateAi && <button type="button" className={`${buttonClass} mt-4 bg-vx-accent !text-vx-accent-fg`} onClick={event => onCreateAi(event.currentTarget)}>
        <Sparkles className="h-4 w-4" aria-hidden="true" />{t('programs.builder.createWithAi')}
      </button>}
    </div>}
    <ProgramPages blocks={config.blocks} onPageChange={() => onSelectionChange?.(null)} renderBlock={(block, index) => {
      const meta = blockMeta(block), title = meta?.title ?? t('programs.builder.unavailableBlock', { kind: block.kind });
      const selected = selectedId === block.id;
      return <section key={block.id} aria-label={t('programs.builder.blockLabel', { name: title, index: index + 1 })}
        onPointerDown={event => selectContent(block.id, event.target)} onFocusCapture={event => selectContent(block.id, event.target)}
        className={`workspace-program-block min-w-0 border-l-2 py-4 pl-4 ${selected ? 'border-vx-accent' : 'border-transparent'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="min-w-0 text-xl font-semibold">
            <button type="button" ref={node => { if (node) targets.current.set(block.id, node); else targets.current.delete(block.id); }}
              aria-pressed={selected} aria-label={t('programs.builder.selectBlock', { name: title, index: index + 1 })}
              className="min-h-[44px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
              onClick={() => select(block.id)} onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault();
                  const adjacent = config.blocks[index + (event.key === 'ArrowUp' ? -1 : 1)];
                  if (adjacent) targets.current.get(adjacent.id)?.focus();
                } else if (event.key === 'Enter' && onAskAi) {
                  event.preventDefault(); onAskAi(block.id, event.currentTarget);
                } else if (event.key === 'Escape') {
                  event.preventDefault(); event.stopPropagation(); onSelectionChange?.(null); titleRef.current?.focus();
                }
              }}>{title}{selected && <span className="sr-only">{t('programs.builder.selectedSuffix')}</span>}</button>
          </h2>
          {selected && <div className="flex flex-wrap gap-1" aria-label={t('programs.builder.blockActions', { name: title })}>
            {onAskAi && <button type="button" className={buttonClass} aria-controls="inline-ai-copilot" onClick={event => onAskAi(block.id, event.currentTarget)}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />{t('programs.builder.askSelected')}
            </button>}
            <button type="button" className={buttonClass} aria-label={t('programs.builder.clearSelection')} onClick={event => {
              event.stopPropagation(); onSelectionChange?.(null); titleRef.current?.focus();
            }}><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>}
        </div>
        <div className="mt-4 min-w-0 overflow-x-auto" aria-label={t('programs.builder.blockContent', { name: title })}>
          {meta && <BlockView block={block} />}
          {meta?.group === 'process' && <p className="text-vx-body text-vx-ink-2">{meta.description} {t('programs.builder.processHint')}</p>}
          {!meta && <p className="text-vx-body text-vx-ink-2">{t('programs.builder.unavailableRetained')}</p>}
        </div>
      </section>;
    }} />
  </RuntimeProvider>;
}
