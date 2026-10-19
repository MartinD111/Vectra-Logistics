import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { emptyPageConfig, type PageConfig } from '../../lib/projectPage/blocks';

type Element = { type: any; key?: string; props: Record<string, any> };
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element; return [node, ...nodes(node.props.children)];
}
function harness() {
  const hooks = React as unknown as Record<string, any>;
  const saved = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect, useMemo: hooks.useMemo };
  const scopes = new Map<string, { values: any[]; effects: { deps?: unknown[]; cleanup?: () => void }[] }>();
  let state = { values: [] as any[], effects: [] as { deps?: unknown[]; cleanup?: () => void }[] }, cursor = 0;
  hooks.useState = (initial: unknown) => { const owner = state, slot = cursor++; if (!(slot in owner.values)) owner.values[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial; return [owner.values[slot], (next: any) => { owner.values[slot] = typeof next === 'function' ? next(owner.values[slot]) : next; }]; };
  hooks.useRef = (initial: unknown) => { const slot = cursor++; if (!(slot in state.values)) state.values[slot] = { current: initial }; return state.values[slot]; };
  hooks.useMemo = (factory: () => unknown) => factory();
  hooks.useEffect = (effect: () => (() => void) | void, deps?: unknown[]) => { const slot = cursor++, old = state.effects[slot]; if (!old || !deps || deps.some((v, i) => v !== old.deps?.[i])) { old?.cleanup?.(); state.effects[slot] = { deps, cleanup: effect() || undefined }; } };
  return { render<T>(scope: string, factory: () => T) { if (!scopes.has(scope)) scopes.set(scope, { values: [], effects: [] }); state = scopes.get(scope)!; cursor = 0; return factory(); }, restore() { scopes.forEach(scope => scope.effects.forEach(effect => effect?.cleanup?.())); Object.assign(hooks, saved); } };
}
function setup() {
  const h = harness(), loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown }, originalLoad = loader._load;
  const originalRaf = globalThis.requestAnimationFrame, originalCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
  const Dnd = () => null, Overlay = () => null, Sortable = () => null, Editable = () => null, Settings = () => null, Inline = () => null, SlashInsertTrigger = () => null;
  const AiPanel = () => null;
  let tenant = 'a', editorCalls = 0;
  const item = { id: 'new', kind: 'heading', title: 'Heading', group: 'content', create: () => ({ id: 'new', kind: 'heading', span: 'full', text: '', level: 1 }) };
  const aiItem = { ...item, id: 'ask-page-ai', action: 'ask-ai', title: 'Describe a block with Vectra AI', create: () => { throw new Error('Must not create before acceptance'); } };
  loader._load = (name, parent, main) => {
    if (name === '@vectra/auth') return { sessionIdentity: (user: unknown) => JSON.stringify(user) };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'user', company_id: tenant } }) };
    if (name === '@dnd-kit/core') return { DndContext: Dnd, DragOverlay: Overlay, PointerSensor: {}, closestCenter: () => null, useSensor: () => null, useSensors: () => [] };
    if (name === '@dnd-kit/sortable') return { SortableContext: Sortable, rectSortingStrategy: {}, useSortable: () => ({ setNodeRef() {}, transform: null, transition: undefined, isDragging: false, attributes: {}, listeners: {} }), arrayMove: (items: unknown[], from: number, to: number) => { const next = [...items], [entry] = next.splice(from, 1); next.splice(to, 0, entry); return next; } };
    if (name === '@dnd-kit/utilities') return { CSS: { Transform: { toString: () => undefined } } };
    if (name === '@/lib/projectPage/blocks') return require('../../lib/projectPage/blocks');
    if (name === '@/lib/projectPage/canvasCommands') return require('../../lib/projectPage/canvasCommands');
    if (name === '@/lib/projectPage/aiPatch') return require('../../lib/projectPage/aiPatch');
    if (name === './ProjectPageAiPanel') return { __esModule: true, default: AiPanel };
    if (name === '@/lib/projectPage/slashMenu') return { buildSlashMenuItems: (options?: { includeAi?: boolean }) => options?.includeAi ? [aiItem, item] : [item], isContentItem: (entry: typeof item & { action?: string }) => !entry.action, isNestableItem: (entry: typeof item & { action?: string }) => !entry.action };
    if (name === '@/lib/projectPage/registry') return { pageBlockRegistry: { renderEditor: () => { editorCalls++; return React.createElement('div', { 'data-editor': true }); } } };
    if (name === './PageBlockSettings') return { PageBlockSettings: Settings };
    if (name === './EditableRichText') return { EditableRichText: Editable };
    if (name === './SlashMenu') return { InlineInsertBlockMenu: Inline };
    if (name === '@/components/common/SlashInsertTrigger') return { SlashInsertTrigger };
    return originalLoad(name, parent, main);
  };
  delete require.cache[require.resolve('./LivePageCanvas')];
  const canvas = require('./LivePageCanvas');
  let config: PageConfig = { ...emptyPageConfig(), blocks: [
    { id: 'a', kind: 'heading', span: 'half', text: 'A', level: 2 },
    { id: 'b', kind: 'heading', span: 'half', text: 'B', level: 2 },
  ] };
  let emitted = 0;
  let ai = false;
  const props = () => ({ config, projectId: 'project', pageId: 'page', aiContext: ai ? { title: 'Handover', editRevision: 0 } : undefined, onChange: (next: PageConfig) => { config = next; emitted++; } });
  const render = () => nodes(h.render('session', () => canvas.LivePageCanvasSession(props())));
  const shells = () => render().filter(n => n.props.block && n.props.selectionRef);
  const shell = (id: string) => { const element = shells().find(n => n.props.block.id === id)!; return nodes(h.render(`shell-${id}`, () => element.type(element.props))); };
  return { render, shell, shells, canvas, props, Inline, Settings, Dnd, Overlay, SlashInsertTrigger, AiPanel, Editable, aiItem, enableAi() { ai = true; }, replaceConfig(next: PageConfig) { config = next; }, item, config: () => config, emitted: () => emitted, editors: () => editorCalls, tenant(value: string) { tenant = value; },
    restore() { loader._load = originalLoad; h.restore(); globalThis.requestAnimationFrame = originalRaf; globalThis.cancelAnimationFrame = originalCancel; } };
}
test('collapsed insertion stays inside saved-span shells; settings are explicit and inline; drag preview is inert', () => {
  const s = setup();
  try {
    let tree = s.render();
    const grid = tree.find(n => String(n.props.className).includes('md:grid-cols-6'))!;
    assert.equal(nodes(grid.props.children).filter(n => n.props.block && n.props.selectionRef).length, 2);
    assert.equal(nodes(grid.props.children).filter(n => n.type === 'button').length, 0); // No collapsed insertion grid interlopers.
    assert.equal(s.shell('a')[0].props.style.gridColumn, undefined);
    assert.ok(s.shell('a').some(n => n.type === 'div' && String(n.props.className).includes('p-2 [overflow-wrap:anywhere]')));
    assert.ok(!s.shell('a').some(n => String(n.props.className).includes('overflow-x-auto')));
    assert.ok(s.shell('a')[0].props.className.includes('col-span-1 md:col-span-3'));
    assert.equal(s.shell('a').filter(n => n.type === s.Settings).length, 0);
    s.shell('a').find(n => n.props.children === 'Edit block')!.props.onClick();
    assert.equal(s.shell('a').filter(n => n.type === s.Settings).length, 1);
    assert.ok(!s.shell('a').some(n => String(n.props.className).includes('fixed') || n.props.role === 'dialog'));
    s.shell('a').find(n => n.type === s.SlashInsertTrigger && n.props.label === 'Type slash to add a block at position 2')!.props.onSlash();
    tree = s.render(); assert.equal(tree.filter(n => n.type === s.Inline).length, 1);
    const calls = s.editors(); tree.find(n => n.type === s.Dnd)!.props.onDragStart({ active: { id: 'a' } });
    tree = s.render(); assert.equal(s.editors() - calls, 2);
    const overlay = tree.find(n => n.type === s.Overlay)!;
    assert.ok(nodes(overlay).some(n => n.type === 'div' && Array.isArray(n.props.children) && n.props.children.includes('Moving ')));
  } finally { s.restore(); }
});

test('page AI uses existing history; acceptance is atomic and edit plus Undo stays stale', () => {
  const s = setup();
  try {
    s.enableAi();
    s.render().find(n => n.type === 'button' && n.props['aria-controls'] === 'inline-ai-copilot')!.props.onClick();
    const proposal = s.render().find(n => n.type === s.AiPanel)!;
    const original = s.config();
    const operations = [{ op: 'update', targetId: 'a', changes: { text: 'Accepted' } }, { op: 'insert', index: 1, block: { id: 'ai', kind: 'divider', span: 'full' } }];
    assert.equal(proposal.props.onApply(operations, proposal.props.revision, null), null);
    assert.equal(s.config().blocks.length, 3);
    s.render().find(n => n.props['aria-label'] === 'Undo block changes')!.props.onClick();
    assert.deepEqual(s.config(), original);
    const emitted = s.emitted();
    assert.match(proposal.props.onApply(operations, proposal.props.revision, null), /changed/);
    assert.equal(s.emitted(), emitted);
    const latest = s.render().find(n => n.type === s.AiPanel)!;
    const revision = latest.props.revision;
    s.shells()[0].props.onUpdate({ ...s.config().blocks[0], text: 'Manual' });
    s.render().find(n => n.props['aria-label'] === 'Undo block changes')!.props.onClick();
    assert.match(latest.props.onApply(operations, revision, null), /changed/);
  } finally { s.restore(); }
});

test('slash AI captures one insertion without eager mutation; new intent rejects the old callback', () => {
  const s = setup();
  try {
    s.enableAi(); const original = s.config();
    s.render().find(n => n.type === s.SlashInsertTrigger && n.props.label === 'Type slash to add a block at position 1')!.props.onSlash();
    const picker = s.render().find(n => n.type === s.Inline)!;
    assert.ok(picker.props.items.some((item: { action?: string }) => item.action === 'ask-ai'));
    picker.props.onSelect(s.aiItem);
    assert.equal(s.emitted(), 0); assert.deepEqual(s.config(), original);
    const panel = s.render().find(n => n.type === s.AiPanel)!;
    assert.equal(panel.props.document.insertionIndex, 0);
    assert.match(panel.props.onApply([{ op: 'update', targetId: 'a', changes: { text: 'Wrong scope' } }], panel.props.revision, null), /only insert/);
    assert.deepEqual(s.config(), original);
    const insert = [{ op: 'insert', index: 0, block: { id: 'filled', kind: 'callout', span: 'full', text: 'Prepared project guidance' } }];
    assert.equal(panel.props.onApply(insert, panel.props.revision, null), null);
    s.render().find(n => n.props['aria-label'] === 'Undo block changes')!.props.onClick();
    assert.deepEqual(s.config(), original);
    s.render().find(n => n.type === s.SlashInsertTrigger && n.props.label === 'Type slash to add a block at position 3')!.props.onSlash();
    s.render().find(n => n.type === s.Inline)!.props.onSelect(s.aiItem);
    const later = s.render().find(n => n.type === s.AiPanel)!;
    assert.notEqual(later.key, panel.key);
    assert.equal(later.props.document.insertionIndex, 2);
    assert.match(panel.props.onApply(insert, panel.props.revision, null), /changed/);
  } finally { s.restore(); }
});

test('empty-page caret slash opens the same AI chat without creating a phantom block', () => {
  const s = setup();
  try {
    s.enableAi(); s.replaceConfig(emptyPageConfig());
    s.render().find(n => n.type === s.Editable)!.props.onSlashSelect(s.aiItem, { cleanHtml: '', isEmpty: true });
    assert.equal(s.config().blocks.length, 0); assert.equal(s.emitted(), 0);
    assert.equal(s.render().find(n => n.type === s.AiPanel)!.props.document.insertionIndex, 0);
  } finally { s.restore(); }
});
test('insertion/removal/move/span Undo route through one onChange; stale departing editor and identity cannot revive data', () => {
  const s = setup();
  try {
    const before = s.config(), oldShell = s.shells()[0];
    s.shell('a').find(n => n.props.children === 'Edit block')!.props.onClick();
    s.shell('a').find(n => n.props.children === 'Third width')!.props.onClick();
    assert.equal(s.config().blocks[0].span, 'third');
    s.render().find(n => n.props['aria-label'] === 'Undo block changes')!.props.onClick();
    assert.deepEqual(s.config(), before);
    s.shell('a').find(n => n.props['aria-label'] === 'Move Heading block down')!.props.onClick({ currentTarget: { isConnected: true, focus() {} } });
    assert.deepEqual(s.config().blocks.map(b => b.id), ['b', 'a']);
    s.shell('a').find(n => n.props['aria-label'] === 'Remove Heading block')!.props.onClick();
    oldShell.props.onUpdate({ ...before.blocks[0], text: 'Late editor flush' });
    assert.deepEqual(s.config().blocks.map(b => b.id), ['b']);
    s.render().find(n => n.props['aria-label'] === 'Undo block changes')!.props.onClick();
    assert.deepEqual(s.config().blocks.map(b => b.id), ['b', 'a']);
    s.render().find(n => n.type === s.SlashInsertTrigger && n.props.label === 'Type slash to add a block at position 1')!.props.onSlash();
    s.render().find(n => n.type === s.Inline)!.props.onSelect(s.item);
    assert.equal(s.config().blocks[0].id, 'new');
    assert.ok(s.emitted() >= 6);
    const key = s.canvas.default(s.props()).key; s.tenant('other'); assert.notEqual(s.canvas.default(s.props()).key, key);
    assert.notEqual(s.canvas.default({ ...s.props(), pageId: 'other' }).key, key);
  } finally { s.restore(); }
});
