'use client';

import { useId, useState, type ReactNode } from 'react';
import type { Block } from '@/lib/miniProgram/blocks';
import { useRuntime } from '@/lib/miniProgram/runtime';
import { expression } from '@/lib/miniProgram/dataOperations';

/** Page switches only change visibility; mounted inputs retain file/paste/form state. */
export function ProgramPages({ blocks, renderBlock, onPageChange }: {
  blocks: Block[]; renderBlock: (block: Block, index: number) => ReactNode; onPageChange?: () => void;
}) {
  const rt = useRuntime();
  const namespace = useId();
  const tabId = (id: string) => `${namespace}-tab-${id}`;
  const panelId = (id: string) => `${namespace}-panel-${id}`;
  const pages = blocks.filter(b => b.kind === 'page' && (b.when === undefined || !!expression(b.when, {}, rt.state.vars)));
  const [chosen, setChosen] = useState<string | null>(null);
  const active = pages.find(p => p.id === chosen)?.id ?? pages[0]?.id;
  const common: { block: Block; index: number }[] = [];
  const groups: { page: Extract<Block, { kind: 'page' }>; items: { block: Block; index: number }[] }[] = [];
  blocks.forEach((block, index) => {
    if (block.kind === 'page') groups.push({ page: block, items: [] });
    else (groups.at(-1)?.items ?? common).push({ block, index });
  });
  const select = (id: string) => { setChosen(id); onPageChange?.(); };
  return <div className="space-y-4 min-w-0">
    {!!pages.length && <div role="tablist" aria-label="Program pages" className="flex flex-wrap gap-2 border-b border-vx-line pb-3">
      {pages.map((p, i) => <button key={p.id} type="button" id={tabId(p.id)} role="tab" aria-selected={p.id === active}
        aria-controls={panelId(p.id)} tabIndex={p.id === active ? 0 : -1}
        className={`min-h-[44px] rounded-vx-md px-4 text-vx-body font-semibold ${p.id === active ? 'bg-vx-accent text-vx-accent-fg' : 'bg-vx-surface-2 text-vx-ink'}`}
        onClick={() => select(p.id)} onKeyDown={event => {
          const index = event.key === 'Home' ? 0 : event.key === 'End' ? pages.length - 1 : event.key === 'ArrowRight' ? (i + 1) % pages.length : event.key === 'ArrowLeft' ? (i + pages.length - 1) % pages.length : null;
          if (index !== null) { event.preventDefault(); select(pages[index].id); document.getElementById(tabId(pages[index].id))?.focus(); }
        }}>{p.kind === 'page' ? p.label : ''}</button>)}
    </div>}
    {common.map(({ block, index }) => <div key={block.id} hidden={block.when !== undefined && !expression(block.when, {}, rt.state.vars)}>{renderBlock(block, index)}</div>)}
    {groups.map(group => <div key={group.page.id} role="tabpanel" id={panelId(group.page.id)} aria-labelledby={tabId(group.page.id)} hidden={group.page.id !== active} className="space-y-4">
      {group.items.map(({ block, index }) => <div key={block.id} hidden={block.when !== undefined && !expression(block.when, {}, rt.state.vars)}>{renderBlock(block, index)}</div>)}
    </div>)}
  </div>;
}
