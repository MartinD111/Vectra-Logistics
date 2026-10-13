'use client';

// Nested lists deliberately avoid a second sortable context. Each operation
// stays inside its sibling array, so a child cannot accidentally reorder or
// replace a top-level block.

import { useEffect, useRef, useState } from 'react';
import { X, ChevronUp, ChevronDown } from 'lucide-react';
import type { PageBlock } from '@/lib/projectPage/blocks';
import { slashChangeBlocks } from '@/lib/projectPage/canvasCommands';
import { isContentItem, type SlashMenuItem } from '@/lib/projectPage/slashMenu';
import type { SlashSelectContext } from './EditableRichText';
import { InlineInsertBlockMenu } from './SlashMenu';
import { SlashInsertTrigger } from '@/components/common/SlashInsertTrigger';

function arraySwap<T>(arr: T[], from: number, to: number): T[] {
  const next = [...arr];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

const action = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-35 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200';

export function NestedBlockList({
  blocks, onChange, renderChild, nestableItems,
}: {
  blocks: PageBlock[];
  onChange: (blocks: PageBlock[]) => void;
  renderChild: (block: PageBlock, onUpdate: (b: PageBlock) => void, onSlashSelect?: (item: SlashMenuItem, context: SlashSelectContext) => void) => React.ReactNode;
  nestableItems: SlashMenuItem[];
}) {
  const [insertOpen, setInsertOpen] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const actionTargets = useRef(new Map<string, HTMLButtonElement>());
  const addTrigger = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusId) return;
    const frame = requestAnimationFrame(() => {
      actionTargets.current.get(focusId)?.focus();
      setFocusId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [blocks, focusId]);

  const requestRemove = (id: string) => setRemoveId(id);
  const confirmRemove = () => {
    if (!removeId) return;
    const index = blocks.findIndex((block) => block.id === removeId);
    const next = blocks.filter((block) => block.id !== removeId);
    onChange(next);
    setFocusId(next[index]?.id ?? next[index - 1]?.id ?? null);
    setRemoveId(null);
  };
  const move = (id: string, direction: -1 | 1) => {
    const from = blocks.findIndex((block) => block.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= blocks.length) return;
    onChange(arraySwap(blocks, from, to));
    setFocusId(id);
  };
  const handleSlashSelect = (id: string, item: SlashMenuItem, context: SlashSelectContext) => {
    const index = blocks.findIndex((block) => block.id === id);
    if (index < 0) return;
    const result = slashChangeBlocks(blocks, index, item.create(), context, isContentItem(item));
    onChange(result.blocks);
    setFocusId(result.focusId);
  };
  const closeInsert = () => {
    setInsertOpen(false);
    requestAnimationFrame(() => addTrigger.current?.focus());
  };

  return (
    <div className="border-l border-slate-200 pl-3 dark:border-slate-700">
      <div className="space-y-2">
        {blocks.map((block, index) => (
          <div key={block.id} className="group/nested relative min-w-0">
            <div className="flex flex-wrap items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover/nested:opacity-100 sm:group-focus-within/nested:opacity-100">
              <button type="button" ref={(node) => { if (node) actionTargets.current.set(block.id, node); else actionTargets.current.delete(block.id); }} className={action} onClick={() => move(block.id, -1)} disabled={index === 0} aria-label="Move nested block up"><ChevronUp className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className={action} onClick={() => move(block.id, 1)} disabled={index === blocks.length - 1} aria-label="Move nested block down"><ChevronDown className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className={`${action} text-red-700 dark:text-red-400`} onClick={() => requestRemove(block.id)} aria-label="Remove nested block"><X className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            {removeId === block.id && <div role="status" className="my-2 flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 p-2 text-sm dark:border-red-900 dark:bg-red-950/30"><span>Remove this nested block? This change is saved with the page and is not covered by canvas Undo.</span><button type="button" className={action} onClick={confirmRemove}>Remove block</button><button type="button" className={action} onClick={() => setRemoveId(null)}>Cancel</button></div>}
            <div className="min-w-0">{renderChild(block, (updated) => onChange(blocks.map((sibling) => sibling.id === updated.id ? updated : sibling)), (item, context) => handleSlashSelect(block.id, item, context))}</div>
          </div>
        ))}
      </div>
      <SlashInsertTrigger ref={addTrigger} label="Type slash to add a nested block" expanded={insertOpen} onSlash={() => setInsertOpen(true)} onClose={closeInsert} />
      {insertOpen && <div className="mt-2"><InlineInsertBlockMenu items={nestableItems} onSelect={(item) => { const created = item.create(); onChange([...blocks, created]); setFocusId(created.id); closeInsert(); }} onClose={closeInsert} /></div>}
    </div>
  );
}
