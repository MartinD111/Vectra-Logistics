'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { sessionIdentity } from '@vectra/auth';
import { useAuth } from '@/context/AuthContext';
import { DndContext, DragOverlay, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, ArrowUp, ArrowDown, Undo2, Redo2, Trash2, Sparkles } from 'lucide-react';
import { pageBlockDef, uid, type BlockSpan, type PageBlock, type PageConfig } from '@/lib/projectPage/blocks';
import { PageConfigHistory, movePageBlock, removePageBlock, slashChange, spanClass, pageFieldChange } from '@/lib/projectPage/canvasCommands';
import { buildSlashMenuItems, isContentItem, isNestableItem, type SlashMenuItem } from '@/lib/projectPage/slashMenu';
import { pageBlockRegistry } from '@/lib/projectPage/registry';
import { PageBlockSettings } from './PageBlockSettings';
import { EditableRichText, type SlashSelectContext } from './EditableRichText';
import { InlineInsertBlockMenu } from './SlashMenu';
import { SlashInsertTrigger } from '@/components/common/SlashInsertTrigger';
import ProjectPageAiPanel from './ProjectPageAiPanel';
import { applyPagePatch, type PagePatchOperation } from '@/lib/projectPage/aiPatch';

type Props = { config: PageConfig; projectId?: string; clientId?: string; pageId?: string; onChange: (config: PageConfig) => void; aiContext?: { title: string; editRevision: number; getEditRevision?: () => number; initiallyOpen?: boolean } };
const action = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800';

export default function LivePageCanvas(props: Props) {
  const { user } = useAuth();
  return <LivePageCanvasSession key={`${props.projectId ?? ''}:${props.pageId ?? ''}:${props.clientId ?? ''}:${sessionIdentity(user)}`} {...props} />;
}

export function LivePageCanvasSession({ config, projectId, clientId, pageId, onChange, aiContext }: Props) {
  const revision = useRef(0);
  const pageRevision = useRef(aiContext?.editRevision ?? 0); pageRevision.current = aiContext?.editRevision ?? 0;
  const currentPageRevision = () => aiContext?.getEditRevision ? aiContext.getEditRevision() : pageRevision.current;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const history = useRef<PageConfigHistory | null>(null);
  if (!history.current || (history.current.current !== config && JSON.stringify(history.current.current) !== JSON.stringify(config))) { history.current = new PageConfigHistory(config); revision.current++; }
  const [aiOpen, setAiOpen] = useState(aiContext?.initiallyOpen ?? false);
  const aiOpener = useRef<HTMLButtonElement>(null);
  const [aiIntent, setAiIntent] = useState<{ id: number; insertionIndex?: number }>({ id: 0 });
  const aiReturnFocus = useRef<HTMLElement | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [insertIndex, setInsertIndex] = useState<number | null>(null);
  const [focus, setFocus] = useState<{ id: string; editor: boolean } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const selectionTargets = useRef(new Map<string, HTMLButtonElement>());
  const insertionTargets = useRef(new Map<number, HTMLInputElement>());
  const emptyEditorTarget = useRef<HTMLDivElement | null>(null);
  const emptyFocus = useRef(false);
  const pageAiEnabled = !!aiContext && !!projectId && !!pageId && !clientId;
  const slashItems = useMemo(() => buildSlashMenuItems({ includeAi: pageAiEnabled }), [pageAiEnabled]);
  const nestableSlashItems = useMemo(() => slashItems.filter(isNestableItem), [slashItems]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  useEffect(() => {
    if (emptyFocus.current && !config.blocks.length) {
      requestAnimationFrame(() => emptyEditorTarget.current?.focus());
      emptyFocus.current = false;
    }
    if (settingsId && !config.blocks.some(b => b.id === settingsId)) setSettingsId(null);
    if (selectedId && !config.blocks.some(b => b.id === selectedId)) setSelectedId(null);
  }, [config.blocks, settingsId, selectedId]);
  const emit = (next: PageConfig, field?: string) => {
    const previous = history.current!.current, updated = history.current!.apply(next, field);
    if (updated !== previous) { revision.current++; onChange(updated); }
  };
  const acceptAi = (operations: PagePatchOperation[], baseRevision: number, target: string | null): string | null => {
    if (!alive.current || baseRevision !== revision.current + currentPageRevision()) return 'Your page changed after this request. Generate a new proposal.';
    try {
      const next = applyPagePatch(history.current!.current, operations, target, aiIntent.insertionIndex);
      history.current!.commit(); emit(next); history.current!.commit();
      setAnnouncement('AI changes accepted. Undo restores the previous page content.');
      return null;
    } catch (error) { return error instanceof Error ? error.message : 'These changes cannot be applied.'; }
  };
  const openAi = (insertionIndex?: number, returnFocus?: HTMLElement | null) => {
    if (!pageAiEnabled) return;
    history.current!.commit(); revision.current++;
    aiReturnFocus.current = returnFocus ?? aiOpener.current;
    setAiIntent(previous => ({ id: previous.id + 1, insertionIndex }));
    setInsertIndex(null); setAiOpen(true);
  };
  const updateBlock = (block: PageBlock) => {
    const current = history.current!.current, previous = current.blocks.find(b => b.id === block.id);
    // A departing rich-text editor can flush after structural removal. Never
    // resurrect it or replace a newer slash-converted block with its old kind.
    if (!previous || previous.kind !== block.kind) return;
    emit({ ...current, blocks: current.blocks.map(b => b.id === block.id ? block : b) }, pageFieldChange(previous, block));
  };
  const closeInsert = () => { const index = insertIndex; setInsertIndex(null); if (index !== null) insertionTargets.current.get(index)?.focus(); };
  const remove = (id: string) => {
    history.current!.commit(); const result = removePageBlock(history.current!.current, id);
    emit(result.config); setSettingsId(null); setSelectedId(result.focusId);
    if (result.focusId) setFocus({ id: result.focusId, editor: false }); else emptyFocus.current = true;
    setAnnouncement('Block removed. Undo to restore it.');
  };
  const move = (id: string, direction: -1 | 1, initiator?: HTMLButtonElement) => {
    history.current!.commit(); emit(movePageBlock(history.current!.current, id, direction));
    setAnnouncement('Block moved.');
    if (initiator) requestAnimationFrame(() => { if (initiator.isConnected) initiator.focus(); });
  };
  const insertAt = (index: number, item: SlashMenuItem) => {
    if (item.action === 'ask-ai') { openAi(index, insertionTargets.current.get(index)); return; }
    history.current!.commit(); const created = item.create(), current = history.current!.current;
    const blocks = [...current.blocks]; blocks.splice(index, 0, created);
    emit({ ...current, blocks }); setInsertIndex(null); setSelectedId(created.id); setFocus({ id: created.id, editor: true }); setAnnouncement(`${item.title} added.`);
  };
  const handleSlashSelect = (index: number, item: SlashMenuItem, context: SlashSelectContext) => {
    if (item.action === 'ask-ai') {
      const current = history.current!.current, host = current.blocks[index];
      if (host && (host.kind === 'rich-text' || host.kind === 'list')) emit({ ...current, blocks: current.blocks.map(block => block.id === host.id ? { ...host, html: context.cleanHtml } : block) });
      openAi(index + 1, host ? selectionTargets.current.get(host.id) : null); return;
    }
    history.current!.commit(); const result = slashChange(history.current!.current, index, item.create(), context, isContentItem(item));
    emit(result.config); setSelectedId(result.focusId); setFocus({ id: result.focusId, editor: true }); setAnnouncement(`${item.title} added.`);
  };
  const onDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null); const { active, over } = event; if (!over || active.id === over.id) return;
    const current = history.current!.current, from = current.blocks.findIndex(b => b.id === active.id), to = current.blocks.findIndex(b => b.id === over.id);
    if (from < 0 || to < 0) return;
    history.current!.commit(); emit({ ...current, blocks: arrayMove(current.blocks, from, to) }); setFocus({ id: String(active.id), editor: false }); setAnnouncement('Block moved.');
  };
  const historyStep = (redo: boolean) => {
    const previous = history.current!.current;
    const next = redo ? history.current!.redo() : history.current!.undo();
    if (next !== previous) { revision.current++; onChange(next); }
    setInsertIndex(null); setAnnouncement(redo ? 'Canvas change restored.' : 'Canvas change undone.');
  };
  const insertion = (index: number) => <SlashInsertTrigger key={`insert-${index}`}
    ref={node => { if (node) insertionTargets.current.set(index, node); else insertionTargets.current.delete(index); }}
    label={`Type slash to add a block at position ${index + 1}`}
    expanded={insertIndex === index}
    onSlash={() => { history.current!.commit(); setInsertIndex(index); }}
    onClose={closeInsert}
  />;
  const palette = (index: number) => insertIndex === index ? <div className="workspace-project-picker-slot col-span-1 min-w-0 md:col-span-6"><InlineInsertBlockMenu items={slashItems} onSelect={item => insertAt(index, item)} onClose={closeInsert} /></div> : null;
  const activeBlock = config.blocks.find(b => b.id === activeDragId);
  return <div className="workspace-project-canvas min-w-0 text-slate-900 dark:text-slate-100">
    <div className="workspace-canvas-toolbar">
      <span className="workspace-canvas-toolbar-label">PAGE CONTENT</span>
      <div className="workspace-canvas-history">
        {pageAiEnabled && <button ref={aiOpener} type="button" className={`${action} workspace-page-ai-toggle`} aria-expanded={aiOpen} aria-controls="inline-ai-copilot" onClick={() => { if (aiOpen) setAiOpen(false); else openAi(); }}><Sparkles className="h-4 w-4" aria-hidden="true" />Vectra AI</button>}
        <button type="button" className={action} aria-label="Undo block changes" title="Undo" disabled={!history.current.canUndo} onClick={() => historyStep(false)}><Undo2 className="h-4 w-4" aria-hidden="true" />Undo</button>
        <button type="button" className={action} aria-label="Redo block changes" title="Redo" disabled={!history.current.canRedo} onClick={() => historyStep(true)}><Redo2 className="h-4 w-4" aria-hidden="true" />Redo</button>
      </div>
    </div>
    {aiOpen && aiContext && projectId && pageId && !clientId && <ProjectPageAiPanel key={aiIntent.id} document={{ config, projectId, pageId, title: aiContext.title, insertionIndex: aiIntent.insertionIndex }} revision={revision.current + currentPageRevision()} selectedId={selectedId} onApply={acceptAi}
      onClose={() => { setAiOpen(false); requestAnimationFrame(() => { const target = aiReturnFocus.current; (target?.isConnected ? target : aiOpener.current)?.focus(); }); }} />}
    <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
    {!config.blocks.length && <div className="workspace-canvas-empty"><h2>Start your page</h2><p>Write naturally, or type <kbd>/</kbd> on a new line to add a block.</p><EditableRichText editorRef={node => { emptyEditorTarget.current = node; }} html="" placeholder="Write something, or type / for a block…" slashItems={slashItems}
      onChange={html => { if (!html.trim() || history.current!.current.blocks.length) return; const block: PageBlock = { id: uid(), kind: 'rich-text', span: 'full', html }; emit({ ...config, blocks: [block] }); setSelectedId(block.id); setFocus({ id: block.id, editor: true }); }}
      onSlashSelect={(item, context) => { const blocks: PageBlock[] = []; if (!context.isEmpty) blocks.push({ id: uid(), kind: 'rich-text', span: 'full', html: context.cleanHtml }); if (item.action === 'ask-ai') { if (blocks.length) emit({ ...config, blocks }); openAi(blocks.length); return; } const created = item.create(); blocks.push(created); emit({ ...config, blocks }); setSelectedId(created.id); setFocus({ id: created.id, editor: true }); }} /></div>}
    {!!config.blocks.length && insertion(0)}
    {!!config.blocks.length && palette(0)}
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(event: DragStartEvent) => setActiveDragId(String(event.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActiveDragId(null)}>
      <SortableContext items={config.blocks.map(b => b.id)} strategy={rectSortingStrategy}>
        <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-6">
          {config.blocks.map((block, index) => <Fragment key={block.id}>
            <SortableBlockShell block={block} projectId={projectId} clientId={clientId} selected={selectedId === block.id} settingsOpen={settingsId === block.id}
              focusEditor={focus?.id === block.id ? focus.editor : null} onFocused={() => setFocus(null)} onSelect={() => setSelectedId(block.id)}
              selectionRef={node => { if (node) selectionTargets.current.set(block.id, node); else selectionTargets.current.delete(block.id); }}
              onAdjacent={direction => { const next = config.blocks[index + direction]; if (next) selectionTargets.current.get(next.id)?.focus(); }}
              onToggleSettings={() => { history.current!.commit(); setSettingsId(settingsId === block.id ? null : block.id); }} onCloseSettings={() => { history.current!.commit(); setSettingsId(null); }}
              onCommit={() => history.current!.commit()} onRemove={() => remove(block.id)} onUpdate={updateBlock}
              onMove={(direction, initiator) => move(block.id, direction, initiator)} first={index === 0} last={index === config.blocks.length - 1}
              insertion={index < config.blocks.length - 1 ? insertion(index + 1) : null}>
              {pageBlockDef(block.kind) ? pageBlockRegistry.renderEditor(block, { projectId, clientId, pageId, slashItems, nestableSlashItems, onSlashSelect: (item: SlashMenuItem, context: SlashSelectContext) => handleSlashSelect(index, item, context) }, updateBlock) : <p className="text-base">This block is unavailable. Its saved configuration is retained.</p>}
            </SortableBlockShell>
            {palette(index + 1)}
          </Fragment>)}
        </div>
      </SortableContext>
      <DragOverlay>{activeBlock && <div className="rounded border border-slate-200 bg-white p-4 text-base dark:border-slate-700 dark:bg-slate-900">Moving {pageBlockDef(activeBlock.kind)?.title ?? activeBlock.kind}</div>}</DragOverlay>
    </DndContext>
    {!!config.blocks.length && insertion(config.blocks.length)}
  </div>;
}

function SortableBlockShell({ block, projectId, clientId, children, selected, settingsOpen, focusEditor, onFocused, onSelect, selectionRef, onAdjacent, onToggleSettings, onCloseSettings, onCommit, onRemove, onUpdate, onMove, first, last, insertion }: {
  block: PageBlock; projectId?: string; clientId?: string; children: ReactNode; selected: boolean; settingsOpen: boolean; focusEditor: boolean | null;
  onFocused: () => void; onSelect: () => void; selectionRef: (node: HTMLButtonElement | null) => void; onAdjacent: (direction: -1 | 1) => void;
  onToggleSettings: () => void; onCloseSettings: () => void; onCommit: () => void; onRemove: () => void; onUpdate: (block: PageBlock) => void;
  onMove: (direction: -1 | 1, initiator: HTMLButtonElement) => void; first: boolean; last: boolean; insertion: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  const content = useRef<HTMLDivElement>(null), selectButton = useRef<HTMLButtonElement | null>(null), editButton = useRef<HTMLButtonElement>(null);
  const title = pageBlockDef(block.kind)?.title ?? block.kind;
  useEffect(() => {
    if (focusEditor === null) return;
    const frame = requestAnimationFrame(() => {
      const editable = focusEditor ? content.current?.querySelector<HTMLElement>('[contenteditable="true"],input:not([type="hidden"]),textarea,select') : null;
      (editable ?? selectButton.current)?.focus();
      if (editable?.isContentEditable) { const selection = window.getSelection(); if (selection) { const range = document.createRange(); range.selectNodeContents(editable); range.collapse(false); selection.removeAllRanges(); selection.addRange(range); } }
      onFocused();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusEditor, onFocused]);
  return <section ref={setNodeRef} aria-label={`${title} block`} onFocusCapture={onSelect} onPointerDown={onSelect} onBlurCapture={onCommit}
    style={{ transform: CSS.Transform.toString(transform), transition }} className={`workspace-project-block ${spanClass(block.span)} min-w-0 border-l-2 py-2 pl-4 ${selected ? 'border-primary-600' : 'border-transparent'} ${isDragging ? 'opacity-40' : ''}`}>
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <button type="button" ref={node => { selectButton.current = node; selectionRef(node); }} aria-pressed={selected} className={action} aria-label={`Select ${title} block`} onClick={onSelect} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); onAdjacent(event.key === 'ArrowUp' ? -1 : 1); }
        else if (event.key === 'Enter') { event.preventDefault(); if (!settingsOpen) onToggleSettings(); }
        else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); onRemove(); }
      }}>{title}</button>
      <button type="button" {...attributes} {...listeners} className={`${action} cursor-grab active:cursor-grabbing`} aria-label={`Drag ${title} block to reorder`}><GripVertical className="h-4 w-4" aria-hidden="true" /></button>
      <button type="button" ref={editButton} className={action} aria-expanded={settingsOpen} onClick={onToggleSettings}>{settingsOpen ? 'Close settings' : 'Edit block'}</button>
      <button type="button" className={action} disabled={first} aria-label={`Move ${title} block up`} onClick={event => onMove(-1, event.currentTarget)}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
      <button type="button" className={action} disabled={last} aria-label={`Move ${title} block down`} onClick={event => onMove(1, event.currentTarget)}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
      <button type="button" className={`${action} text-red-700 dark:text-red-400`} aria-label={`Remove ${title} block`} onClick={onRemove}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
    </div>
    <div ref={content} className={`mt-2 min-w-0 ${['rich-text', 'heading', 'list'].includes(block.kind) ? 'p-2 [overflow-wrap:anywhere]' : 'overflow-x-auto'}`}>{children}</div>
    {settingsOpen && <section aria-label={`${title} settings`} className="workspace-project-block-settings mt-4 min-w-0 border-t border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800" onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); onCloseSettings(); editButton.current?.focus(); } }}>
      <h2 className="text-xl font-semibold">{title} settings</h2><p className="mt-4 text-sm font-semibold">Block width</p>
      <div className="mt-2 flex flex-wrap gap-2">{(['full', 'half', 'third'] as BlockSpan[]).map(span => <button type="button" key={span} aria-pressed={block.span === span} className={`${action} ${block.span === span ? 'text-primary-700 ring-1 ring-primary-600 dark:text-primary-400' : ''}`} onClick={() => { onCommit(); onUpdate({ ...block, span }); }}>{span === 'full' ? 'Full width' : span === 'half' ? 'Half width' : 'Third width'}</button>)}</div>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Blocks fill the screen on small displays. Your saved width is unchanged.</p>
      <div className="mt-4 min-w-0"><PageBlockSettings block={block} projectId={projectId} clientId={clientId} onChange={onUpdate} /></div>
      <button type="button" className={`${action} mt-4`} onClick={() => { onCloseSettings(); editButton.current?.focus(); }}>Close settings</button>
    </section>}
    {insertion}
  </section>;
}
