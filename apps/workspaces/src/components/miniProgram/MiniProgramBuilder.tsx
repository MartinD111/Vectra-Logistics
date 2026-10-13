'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Trash2, Search, Settings2, ArrowUp, ArrowDown, X } from 'lucide-react';
import { blockDef, uid, type Block, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { changedField, moveBlock, removeBlock } from '@/lib/miniProgram/editorCommands';
import { RuntimeProvider } from '@/lib/miniProgram/runtime';
import { usePlugins, getPlugin } from '@/lib/miniProgram/plugins/registry';
import { miniProgramBlockRegistry } from '@/lib/miniProgram/registry';
import { buildPaletteItems } from '@/lib/workspaceEngine';
import type { PluginBlockManifest } from '@/lib/miniProgram/plugins/manifest';
import { BlockView } from './BlockView';
import { BlockSettings } from './BlockSettings';
import PluginTransformRunner from './PluginTransformRunner';
import { BlockIcon } from './icon';
import AiPluginAuthoring from './AiPluginAuthoring';
import { SlashInsertTrigger } from '@/components/common/SlashInsertTrigger';

function blockMeta(block: Block) {
  return block.kind === 'plugin' ? getPlugin(block.pluginId) : blockDef(block.kind);
}
function createPluginBlock(manifest: PluginBlockManifest): Block {
  const config: Record<string, unknown> = {};
  for (const field of manifest.settingsSchema) if (field.default !== undefined) config[field.key] = field.default;
  return { id: uid(), kind: 'plugin', pluginId: manifest.id, version: manifest.version, config };
}
const buttonClass = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded px-3 text-sm text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800';
const groups = [['input', 'Inputs'], ['process', 'Process'], ['output', 'Outputs'], ['layout', 'Layout'], ['plugins', 'Plugins']];

export default function MiniProgramBuilder({ config, onChange, onCommit, headerSlot, onSelectionChange, onAskAi }: {
  config: MiniProgramConfig;
  onChange: (config: MiniProgramConfig, field?: string) => void;
  onCommit?: () => void;
  headerSlot?: ReactNode;
  onSelectionChange?: (id: string | null) => void;
  onAskAi?: (id: string, initiator: HTMLButtonElement) => void;
}) {
  const plugins = usePlugins();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [insertion, setInsertion] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [activePaletteIndex, setActivePaletteIndex] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const targets = useRef(new Map<string, HTMLButtonElement>());
  const insertTargets = useRef(new Map<number, HTMLInputElement>());
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const pendingEmptyFocus = useRef(false);
  const items = [
    ...buildPaletteItems(miniProgramBlockRegistry),
    ...plugins.map(plugin => ({ key: `plugin:${plugin.id}`, group: 'plugins', title: plugin.title, description: plugin.description, icon: plugin.icon ?? '', create: () => createPluginBlock(plugin) })),
  ];
  const filtered = items.filter(item => `${item.title} ${item.description}`.toLowerCase().includes(search.toLowerCase()));

  useEffect(() => { if (insertion !== null) searchRef.current?.focus(); }, [insertion]);
  useEffect(() => { onSelectionChange?.(selectedId); }, [selectedId, onSelectionChange]);
  useEffect(() => {
    // The previous insertion target unmounts with the final block. Focus the
    // newly committed empty-document target, not the soon-to-be-removed node.
    if (pendingEmptyFocus.current && config.blocks.length === 0) {
      insertTargets.current.get(0)?.focus();
      pendingEmptyFocus.current = false;
    }
    if (pendingFocus.current) { targets.current.get(pendingFocus.current)?.focus(); pendingFocus.current = null; }
    if (selectedId && !config.blocks.some(block => block.id === selectedId)) {
      const nextId = config.blocks[0]?.id ?? null;
      setSelectedId(nextId); setSettingsId(null);
      if (nextId) targets.current.get(nextId)?.focus();
      else insertTargets.current.get(0)?.focus();
    }
  }, [config.blocks, selectedId]);

  const select = (id: string) => { if (selectedId !== id) { onCommit?.(); setSettingsId(null); } setSelectedId(id); };
  const closePalette = () => { const index = insertion; setInsertion(null); setSearch(''); setActivePaletteIndex(0); if (index !== null) insertTargets.current.get(index)?.focus(); };
  const insert = (block: Block, index: number) => {
    onChange({ ...config, blocks: [...config.blocks.slice(0, index), block, ...config.blocks.slice(index)] });
    setInsertion(null); setSearch(''); setSelectedId(block.id); setSettingsId(null); pendingFocus.current = block.id;
    setAnnouncement(`${blockMeta(block)?.title ?? block.kind} added.`);
  };
  const remove = (block: Block, index: number) => {
    const result = removeBlock(config, block.id);
    const nextId = result.config.blocks[index]?.id ?? result.config.blocks[index - 1]?.id ?? null;
    onChange(result.config); setSelectedId(nextId); setSettingsId(null); pendingFocus.current = nextId;
    setAnnouncement(result.repaired ? 'Source block removed. Dependent blocks now use their previous input. Undo to restore the source and links.' : 'Block removed. Undo to restore it.');
    if (!nextId) pendingEmptyFocus.current = true;
  };
  const move = (block: Block, direction: -1 | 1) => {
    const result = moveBlock(config, block.id, direction);
    if (result.error) { setAnnouncement(result.error); return; }
    onChange(result.config); pendingFocus.current = block.id;
    setAnnouncement('Block moved.');
  };
  const boundary = (index: number) => (
    <div className="py-1" key={`insert-${index}`}>
      <SlashInsertTrigger
        ref={node => { if (node) insertTargets.current.set(index, node); else insertTargets.current.delete(index); }}
        label={`Type slash to add a block at position ${index + 1}`}
        expanded={insertion === index}
        onSlash={() => { onCommit?.(); setInsertion(index); setSearch(''); setActivePaletteIndex(0); }}
        onClose={closePalette}
      />
      {insertion === index && <section id="block-palette" aria-label="Choose a program block" className="workspace-block-picker workspace-mini-block-picker">
        <div className="workspace-block-picker-heading">
          <div><p className="workspace-block-picker-eyebrow">PROGRAM BLOCKS</p><h2>Add a step</h2></div>
          <button type="button" className="workspace-block-picker-close" aria-label="Close block palette" onClick={closePalette}><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
        <label className="workspace-block-picker-search">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Search blocks</span>
          <input ref={searchRef} value={search} onChange={event => { setSearch(event.target.value); setActivePaletteIndex(0); }} placeholder="Search inputs, steps, and outputs…"
            onKeyDown={event => {
              if (event.key === 'Escape') { event.preventDefault(); closePalette(); }
              else if (event.key === 'ArrowDown') { event.preventDefault(); setActivePaletteIndex(index => Math.min(index + 1, Math.max(filtered.length - 1, 0))); }
              else if (event.key === 'ArrowUp') { event.preventDefault(); setActivePaletteIndex(index => Math.max(index - 1, 0)); }
              else if (event.key === 'Enter' && filtered[activePaletteIndex]) { event.preventDefault(); insert(filtered[activePaletteIndex].create(), index); }
            }} />
        </label>
        {!filtered.length && <p className="workspace-block-picker-empty">No blocks match that search. Try another term.</p>}
        {groups.map(([group, label]) => {
          const options = filtered.filter(item => item.group === group);
          return options.length ? <div key={group} className="workspace-block-picker-group"><h3>{label}</h3>
            <div className="workspace-block-picker-grid">{options.map(item => {
              const itemIndex = filtered.findIndex(option => option.key === item.key);
              return <button type="button" key={item.key} onClick={() => insert(item.create(), index)} onMouseEnter={() => setActivePaletteIndex(itemIndex)}
                className={`workspace-block-picker-option ${activePaletteIndex === itemIndex ? 'is-active' : ''}`}>
                <span className="workspace-block-picker-icon" aria-hidden="true"><BlockIcon name={item.icon} className="h-4 w-4" /></span>
                <span className="workspace-block-picker-copy"><span className="workspace-block-picker-title">{item.title}</span><span className="workspace-block-picker-description">{item.description}</span></span>
              </button>;
            })}</div></div> : null;
        })}
        <div className="workspace-block-picker-footer"><AiPluginAuthoring /></div>
      </section>}
    </div>
  );

  return <RuntimeProvider config={config} debounceMs={200}>
    <PluginTransformRunner blocks={config.blocks} />
    <header className="workspace-program-document-header mb-8 space-y-4">
      <label className="block text-sm text-slate-600 dark:text-slate-300">Program title
        <input value={config.meta.title} onChange={event => onChange({ ...config, meta: { ...config.meta, title: event.target.value } }, 'meta.title')} onBlur={onCommit}
          className="mt-2 w-full min-w-0 border-0 bg-transparent text-[28px] font-semibold leading-tight text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-slate-100" />
      </label>
      <label className="block text-sm text-slate-600 dark:text-slate-300">Subtitle (optional)
        <input value={config.meta.subtitle ?? ''} placeholder="Add a short subtitle…" onChange={event => onChange({ ...config, meta: { ...config.meta, subtitle: event.target.value } }, 'meta.subtitle')} onBlur={onCommit}
          className="mt-2 w-full min-w-0 border-0 bg-transparent text-base text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-slate-100" />
      </label>
    </header>
    {headerSlot}
    <p role="status" aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">{announcement}</p>
    {!config.blocks.length && <div className="workspace-program-empty py-12"><h2 className="text-xl font-semibold">Start your mini program</h2><p className="mt-3 text-base">Add an input, a processing step, or an output. Edit and try each block here.</p></div>}
    {config.blocks.map((block, index) => {
      const meta = blockMeta(block), title = meta?.title ?? `Unavailable block: ${block.kind}`;
      const selected = selectedId === block.id, editing = settingsId === block.id;
      return <Fragment key={block.id}>
        {boundary(index)}
        <section aria-label={`${title} block ${index + 1}`} onPointerDown={() => select(block.id)} onFocusCapture={() => select(block.id)} className={`workspace-program-block min-w-0 border-l-2 py-4 pl-4 ${selected ? 'border-primary-600' : 'border-transparent'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 text-xl font-semibold">
              <button type="button" ref={node => { if (node) targets.current.set(block.id, node); else targets.current.delete(block.id); }}
                aria-pressed={selected} aria-label={`Select ${title} block ${index + 1}`} className="min-h-[44px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                onFocus={() => select(block.id)} onClick={() => select(block.id)} onKeyDown={event => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); const adjacent = config.blocks[index + (event.key === 'ArrowUp' ? -1 : 1)]; if (adjacent) targets.current.get(adjacent.id)?.focus(); }
                  else if (event.key === 'Enter') { event.preventDefault(); setSettingsId(block.id); }
                  else if (event.key === 'Escape') { event.preventDefault(); onCommit?.(); setSettingsId(null); }
                  else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(block, index); }
                }}>{title}{selected && <span className="sr-only">, selected</span>}</button>
            </h2>
            {selected && <div className="flex flex-wrap gap-1" aria-label={`${title} actions`}>
              {onAskAi && <button type="button" className={buttonClass} aria-controls="inline-ai-copilot" onClick={event => onAskAi(block.id, event.currentTarget)}>Ask AI about this block</button>}
              <button type="button" className={buttonClass} aria-expanded={editing} onClick={() => { onCommit?.(); setSettingsId(editing ? null : block.id); }}><Settings2 className="h-4 w-4" aria-hidden="true" />{editing ? 'Close settings' : 'Edit block'}</button>
              <button type="button" className={buttonClass} disabled={index === 0} aria-label={`Move ${title} block up`} onClick={() => move(block, -1)}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className={buttonClass} disabled={index === config.blocks.length - 1} aria-label={`Move ${title} block down`} onClick={() => move(block, 1)}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className={`${buttonClass} hover:text-red-700 dark:hover:text-red-400`} aria-label={`Remove ${title} block`} onClick={() => remove(block, index)}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
            </div>}
          </div>
          <div className="mt-4 min-w-0 overflow-x-auto" aria-label={`${title} content`}>
            {meta && <BlockView block={block} />}
            {meta?.group === 'process' && <p className="text-base text-slate-600 dark:text-slate-300">{meta.description} Use Edit block to configure this step.</p>}
            {!meta && <p className="text-base">This block is unavailable. Its saved configuration is retained.</p>}
          </div>
          {editing && <div className="workspace-program-block-settings mt-4 border-t border-slate-200 bg-slate-50 p-4 [&_.grid-cols-2]:grid-cols-1 md:[&_.grid-cols-2]:grid-cols-2 dark:border-dark-border dark:bg-slate-800" onBlurCapture={onCommit} onKeyDown={event => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); onCommit?.(); setSettingsId(null); targets.current.get(block.id)?.focus(); }
          }}>
            <h3 className="mb-4 text-sm font-semibold">{title} settings</h3>
            <BlockSettings block={block} allBlocks={config.blocks} onChange={next => {
              const field = changedField(block, next);
              onChange({ ...config, blocks: config.blocks.map(item => item.id === block.id ? next : item) }, field ? `block:${block.id}${field}` : undefined);
            }} />
          </div>}
        </section>
      </Fragment>;
    })}
    {boundary(config.blocks.length)}
  </RuntimeProvider>;
}
