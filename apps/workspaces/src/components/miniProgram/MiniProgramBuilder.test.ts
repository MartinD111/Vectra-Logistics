import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { emptyMiniProgram, type MiniProgramConfig } from '../../lib/miniProgram/blocks';
import { translate } from '../../../../../packages/ui/src/i18n/translate';

type Element = { type: unknown; key?: string; props: Record<string, any> };
function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element;
  return [node, ...elements(node.props.children)];
}
function hookHarness() {
  const hooks = React as unknown as Record<string, unknown>;
  const saved = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  const state: any[] = [], effects: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let index = 0;
  hooks.useState = (initial: unknown) => {
    const slot = index++;
    if (!(slot in state)) state[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [state[slot], (next: unknown) => { state[slot] = typeof next === 'function' ? (next as (previous: unknown) => unknown)(state[slot]) : next; }];
  };
  hooks.useRef = (initial: unknown) => { const slot = index++; if (!(slot in state)) state[slot] = { current: initial }; return state[slot]; };
  hooks.useEffect = (effect: () => (() => void) | void, deps?: unknown[]) => {
    const slot = index++, previous = effects[slot];
    if (!previous || !deps || deps.some((value, i) => value !== previous.deps?.[i])) {
      previous?.cleanup?.();
      effects[slot] = { deps, cleanup: effect() || undefined };
    }
  };
  return { render<T>(component: () => T) { index = 0; return component(); }, restore() { effects.forEach(effect => effect?.cleanup?.()); Object.assign(hooks, saved); } };
}

test('single canvas renders once per block, settings require request, and slash inserts at exact boundary', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load, harness = hookHarness();
  const Provider = () => null, View = () => null, Settings = () => null, SlashInsertTrigger = () => null;
  const blocks = require('../../lib/miniProgram/blocks');
  const palette = [{ key: 'text', group: 'layout', title: 'Text / heading', description: 'Instructions', icon: 'Type', create: () => ({ id: 'new-text', kind: 'text', html: '<p>New</p>' }) }];
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return { useT: () => ({ t: translate }) };
    if (name === '@/lib/miniProgram/programIntentHandoff') return { readProgramIntentHandoff: () => null, clearProgramIntentHandoff: () => true };
    if (name === '@/lib/miniProgram/blocks') return blocks;
    if (name === '@/lib/miniProgram/editorCommands') return require('../../lib/miniProgram/editorCommands');
    if (name === '@/lib/miniProgram/aiPatch') return require('../../lib/miniProgram/aiPatch');
    if (name === '@/lib/miniProgram/runtime') return { RuntimeProvider: Provider };
    if (name === '@/lib/miniProgram/plugins/registry') return { usePlugins: () => [], getPlugin: () => null };
    if (name === '@/lib/miniProgram/registry') return { miniProgramBlockRegistry: {} };
    if (name === '@/lib/workspaceEngine') return { buildPaletteItems: () => palette };
    if (name === './BlockView') return { BlockView: View };
    if (name === './BlockSettings') return { BlockSettings: Settings };
    if (name === '@/components/common/SlashInsertTrigger') return { SlashInsertTrigger };
    if (name === './PluginTransformRunner' || name === './AiPluginAuthoring') return { __esModule: true, default: () => null };
    if (name === './icon') return { BlockIcon: () => null };
    return original(name, parent, main);
  };
  let config: MiniProgramConfig = { ...emptyMiniProgram('Fixture'), blocks: [
    { id: 'paste', kind: 'paste-input', label: 'Paste', delimiter: 'auto', hasHeader: true },
    { id: 'process', kind: 'transform', steps: [] },
    { id: 'table', kind: 'table', columns: [], emptyText: 'Empty' },
  ] };
  try {
    const Builder = require('./MiniProgramBuilder').default;
    const render = () => elements(harness.render(() => Builder({ config, onChange: (next: MiniProgramConfig) => { config = next; } })));
    let tree = render();
    assert.equal(tree.filter(node => node.type === Provider).length, 1);
    assert.equal(tree.find(node => node.type === Provider)!.props.debounceMs, 200);
    assert.equal(tree.filter(node => node.type === View).length, 3);
    assert.equal(tree.filter(node => node.type === Settings).length, 0);
    assert.equal(tree.filter(node => node.type === SlashInsertTrigger).length, 4);
    tree.find(node => node.props['aria-label'] === 'Select Transform block 2')!.props.onFocus();
    tree = render();
    assert.equal(tree.filter(node => node.type === Settings).length, 0);
    tree.find(node => node.type === 'button' && Array.isArray(node.props.children) && node.props.children.includes('Edit block'))!.props.onClick();
    tree = render();
    assert.equal(tree.filter(node => node.type === Settings).length, 1);
    // Structural Enter opens settings; textarea behavior belongs to native inputs.
    const target = tree.find(node => node.props['aria-label'] === 'Select Transform block 2')!;
    let prevented = false;
    target.props.onKeyDown({ key: 'ArrowDown', nativeEvent: { isComposing: false }, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    tree.find(node => node.type === SlashInsertTrigger && node.props.label === 'Type slash to add a block at position 2')!.props.onSlash();
    tree = render();
    const search = tree.find(node => node.props.placeholder === 'Search inputs, steps, and outputs…')!;
    search.props.onChange({ target: { value: 'missing' } });
    assert.ok(render().find(node => node.type === 'p' && node.props.children === 'No blocks match that search. Try another term.'));
    search.props.onChange({ target: { value: '' } });
    tree = render();
    const option = tree.find(node => node.type === 'button' && elements(node).some(child => child.type === 'span' && child.props.children === 'Text / heading'))!;
    option.props.onClick();
    assert.deepEqual(config.blocks.map(block => block.id), ['paste', 'new-text', 'process', 'table']);
    assert.equal(render().filter(node => node.type === View).length, 4);
  } finally { loader._load = original; harness.restore(); }
});

test('builder session guards native undo, keys identity and keeps newer edits dirty after snapshot save/retry', async () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load, harness = hookHarness();
  const Builder = () => null, Chat = () => null;
  let company = 'company-a';
  let token = 'token';
  const requests: { data: unknown; resolve: () => void; reject: (error: Error) => void }[] = [];
  const originalWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {}, confirm: () => true } as unknown as Window & typeof globalThis;
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return { useT: () => ({ t: translate }) };
    if (name === '@/lib/miniProgram/programIntentHandoff') return { readProgramIntentHandoff: () => null, clearProgramIntentHandoff: () => true };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'u', company_id: company }, token }) };
    if (name === '@vectra/auth') return { sessionIdentity: (user: unknown) => JSON.stringify(user) };
    if (name === '@/lib/hooks/useProjects') return { useUpdateProgram: () => ({ mutateAsync: (data: unknown) => new Promise<void>((resolve, reject) => requests.push({ data, resolve, reject })) }) };
    if (name === '@/lib/miniProgram/blocks') return require('../../lib/miniProgram/blocks');
    if (name === '@/lib/miniProgram/editorCommands') return require('../../lib/miniProgram/editorCommands');
    if (name === '@/lib/miniProgram/aiPatch') return require('../../lib/miniProgram/aiPatch');
    if (name === './MiniProgramBuilder') return { __esModule: true, default: Builder };
    if (name === './AiChatBuilder') return { __esModule: true, default: Chat };
    if (name === 'next/link') return { __esModule: true, default: () => null };
    return original(name, parent, main);
  };
  try {
    const Wrapper = require('./MiniProgramBuilderView').default;
    const program = { id: 'program', name: 'Initial', config: emptyMiniProgram('Initial'), project_id: null };
    const session = Wrapper({ program, workspaceSlug: 'dispatch' });
    company = 'company-b';
    assert.notEqual(Wrapper({ program }).key, session.key);
    company = 'company-a';
    const render = () => elements(harness.render(() => session.type(session.props)));
    let tree = render();
    const edit = (title: string) => {
      const builder = render().find(node => node.type === Builder)!;
      builder.props.onChange({ ...builder.props.config, meta: { ...builder.props.config.meta, title } }, 'meta.title');
      builder.props.onCommit();
    };
    edit('Submitted');
    tree = render();
    tree.find(node => node.type === 'button' && Array.isArray(node.props.children) && node.props.children.includes('Save draft'))!.props.onClick();
    edit('Newer');
    requests[0].resolve();
    await new Promise(resolve => setImmediate(resolve));
    tree = render();
    assert.ok(tree.find(node => node.props.role === 'status' && node.props.children === 'Unsaved changes'));
    tree.find(node => node.props['aria-label'] === 'Undo')!.props.onClick();
    tree = render();
    assert.equal(tree.find(node => node.type === Builder)!.props.config.meta.title, 'Submitted');
    assert.ok(tree.find(node => node.props.role === 'status' && node.props.children === 'Saved'));
    let prevented = false;
    tree[0].props.onKeyDown({ key: 'z', ctrlKey: true, target: { closest: () => true }, nativeEvent: {}, preventDefault() { prevented = true; } });
    assert.equal(prevented, false);
    tree.find(node => node.props['aria-label'] === 'Redo')!.props.onClick();
    tree = render();
    tree.find(node => node.type === 'button' && Array.isArray(node.props.children) && node.props.children.includes('Save draft'))!.props.onClick();
    requests[1].reject(new Error('Network failure'));
    await new Promise(resolve => setImmediate(resolve));
    tree = render();
    assert.ok(tree.find(node => node.props.role === 'alert'));
    assert.equal(tree.find(node => node.type === Builder)!.props.config.meta.title, 'Newer');
    tree.find(node => node.type === 'button' && node.props.children === 'Retry save')!.props.onClick();
    requests[2].resolve();
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(render().find(node => node.props.role === 'status' && node.props.children === 'Saved'));
    edit('Session pending');
    tree = render();
    tree.find(node => node.type === 'button' && Array.isArray(node.props.children) && node.props.children.includes('Save draft'))!.props.onClick();
    token = 'new-session-token';
    render();
    requests[3].resolve();
    await new Promise(resolve => setImmediate(resolve));
    tree = render();
    assert.ok(tree.find(node => node.props.role === 'alert'));
    assert.ok(tree.find(node => node.props.role === 'status' && node.props.children === 'Unsaved changes'));
    // AI acceptance uses the real shared history; edit+Undo may look identical
    // but the captured request revision remains obsolete.
    tree.find(node => node.type === 'button' && node.props.children === 'Ask AI')!.props.onClick({ currentTarget: { focus() {}, isConnected: true } });
    const panel = render().find(node => node.type === Chat)!;
    const beforeAi = render().find(node => node.type === Builder)!.props.config;
    assert.equal(panel.props.onApply([{ op: 'metadata', changes: { title: 'AI title', subtitle: 'AI subtitle' } }], panel.props.revision, null), null);
    render().find(node => node.props['aria-label'] === 'Undo')!.props.onClick();
    assert.deepEqual(render().find(node => node.type === Builder)!.props.config, beforeAi);
    assert.match(panel.props.onApply([{ op: 'metadata', changes: { title: 'Stale' } }], panel.props.revision, null), /draft changed/);
  } finally { loader._load = original; harness.restore(); globalThis.window = originalWindow; }
});

test('AI host batches history without saving, rejects edited-then-undone revisions, and refreshes repeated opener intents', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load, harness = hookHarness(), originalWindow = globalThis.window;
  const Builder = () => null, Copilot = () => null;
  let saved = 0, clearedScope: unknown = null, readScope: unknown = null;
  const pendingPrompt = 'Create a CSV shipment checker';
  globalThis.window = { addEventListener() {}, removeEventListener() {} } as unknown as Window & typeof globalThis;
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return { useT: () => ({ t: translate }) };
    if (name === '@/lib/miniProgram/programIntentHandoff') return {
      readProgramIntentHandoff: (scope: unknown) => { readScope = scope; return { prompt: pendingPrompt, createdAt: Date.now() }; },
      clearProgramIntentHandoff: (scope: unknown) => { clearedScope = scope; return true; },
    };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'u', company_id: 'company' }, token: 'token' }) };
    if (name === '@vectra/auth') return { sessionIdentity: () => 'user-company' };
    if (name === '@/lib/hooks/useProjects') return { useUpdateProgram: () => ({ mutateAsync: async () => { saved++; } }) };
    if (name === '@/lib/miniProgram/blocks') return require('../../lib/miniProgram/blocks');
    if (name === '@/lib/miniProgram/editorCommands') return require('../../lib/miniProgram/editorCommands');
    if (name === '@/lib/miniProgram/aiPatch') return require('../../lib/miniProgram/aiPatch');
    if (name === './MiniProgramBuilder') return { __esModule: true, default: Builder };
    if (name === './AiChatBuilder') return { __esModule: true, default: Copilot };
    if (name === 'next/link') return { __esModule: true, default: () => null };
    return original(name, parent, main);
  };
  try {
    delete require.cache[require.resolve('./MiniProgramBuilderView')];
    const FreshWrapper = require('./MiniProgramBuilderView').default;
    const session = FreshWrapper({ program: { id: 'program', name: 'Initial', config: emptyMiniProgram('Initial'), project_id: null }, workspaceSlug: 'dispatch' });
    const render = () => elements(harness.render(() => session.type(session.props)));
    const builder = () => render().find(node => node.type === Builder)!;
    const initiator = { isConnected: true, focus() {} };
    render().find(node => node.type === 'button' && node.props.children === 'Ask AI')!.props.onClick({ currentTarget: initiator });
    const first = render().find(node => node.type === Copilot)!;
    assert.equal(first.type, Copilot);
    assert.equal(first.props.initialPrompt, pendingPrompt);
    assert.equal(first.props.initialTask, 'create');
    assert.deepEqual(readScope, { userId: 'u', companyId: 'company', workspaceSlug: 'dispatch', programId: 'program' });
    assert.equal(first.props.onApply([{ op: 'metadata', changes: { title: 'AI title', subtitle: 'AI subtitle' } }], first.props.revision, null), null);
    assert.equal(builder().props.config.meta.title, 'AI title');
    assert.equal(saved, 0);
    render().find(node => node.props['aria-label'] === 'Undo')!.props.onClick();
    assert.equal(builder().props.config.meta.title, 'Initial');
    assert.equal(builder().props.config.meta.subtitle, undefined);
    assert.match(first.props.onApply([{ op: 'metadata', changes: { title: 'Stale' } }], first.props.revision, null), /draft changed/);
    builder().props.onChange({ ...builder().props.config, blocks: [{ id: 'input', kind: 'paste-input', label: 'Paste', delimiter: 'auto', hasHeader: true }] });
    builder().props.onAskAi('input', initiator);
    const selected = render().find(node => node.type === Copilot)!;
    assert.equal(selected.props.initialTask, 'selected');
    builder().props.onAskAi('input', initiator);
    assert.notEqual(render().find(node => node.type === Copilot)!.key, selected.key, 'same-task explicit launch must cancel/remount previous request');
    selected.props.onIntentResolved();
    assert.deepEqual(clearedScope, { userId: 'u', companyId: 'company', workspaceSlug: 'dispatch', programId: 'program' });
    assert.equal(saved, 0);
  } finally { loader._load = original; harness.restore(); globalThis.window = originalWindow; }
});
