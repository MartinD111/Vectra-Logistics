import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { emptyMiniProgram, type MiniProgramConfig } from '../../lib/miniProgram/blocks';
import { translate } from '../../../../../packages/ui/src/i18n/translate';

type Element = { type: unknown; key?: string; ref?: (node: unknown) => void; props: Record<string, any> };
function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element;
  if (node.type === 'program-pages') return elements(node.props.blocks.map(node.props.renderBlock));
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

test('AI-only preview keeps working blocks selectable without manual creation or structural shortcuts', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load, harness = hookHarness();
  const Provider = () => null, View = () => null, Settings = () => null, SlashInsertTrigger = () => null;
  const blocks = require('../../lib/miniProgram/blocks');
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return { useT: () => ({ t: translate }) };
    if (name === '@/lib/miniProgram/programIntentHandoff') return { readProgramIntentHandoff: () => null, clearProgramIntentHandoff: () => true };
    if (name === '@/lib/miniProgram/blocks') return blocks;
    if (name === '@/lib/miniProgram/editorCommands') return require('../../lib/miniProgram/editorCommands');
    if (name === '@/lib/miniProgram/aiPatch') return require('../../lib/miniProgram/aiPatch');
    if (name === '@/lib/miniProgram/runtime') return { RuntimeProvider: Provider };
    if (name === '@/lib/miniProgram/plugins/registry') return { usePlugins: () => [], getPlugin: () => null };
    if (name === '@/lib/miniProgram/registry') return { miniProgramBlockRegistry: {} };
    if (name === '@/lib/workspaceEngine') throw new Error('Preview must not load a manual palette');
    if (name === './ProgramPages') return { ProgramPages: 'program-pages' };
    if (name === './BlockView') return { BlockView: View };
    if (name === './BlockSettings') return { BlockSettings: Settings };
    if (name === '@/components/common/SlashInsertTrigger') return { SlashInsertTrigger };
    if (name === './PluginTransformRunner' || name === './AiPluginAuthoring') return { __esModule: true, default: () => null };
    if (name === './icon') return { BlockIcon: () => null };
    return original(name, parent, main);
  };
  const config: MiniProgramConfig = { ...emptyMiniProgram('Fixture'), blocks: [
    { id: 'paste', kind: 'paste-input', label: 'Paste', delimiter: 'auto', hasHeader: true },
    { id: 'process', kind: 'transform', steps: [] },
    { id: 'table', kind: 'table', columns: [], emptyText: 'Empty' },
  ] };
  const originalConfig = structuredClone(config);
  let selectedId: string | null = null, askedId: string | null = null;
  let focused = '';
  try {
    const Builder = require('./MiniProgramBuilder').default;
    const render = () => elements(harness.render(() => Builder({ config, selectedId,
      onSelectionChange: (id: string | null) => { selectedId = id; },
      onAskAi: (id: string) => { askedId = id; },
    })));
    let tree = render();
    assert.equal(tree.filter(node => node.type === Provider).length, 1);
    assert.equal(tree.find(node => node.type === Provider)!.props.debounceMs, 200);
    assert.equal(tree.filter(node => node.type === View).length, 3);
    assert.equal(tree.filter(node => node.type === Settings).length, 0);
    assert.equal(tree.filter(node => node.type === SlashInsertTrigger).length, 0);
    assert.equal(tree.filter(node => node.type === 'input' || node.type === 'textarea').length, 0);
    tree.find(node => node.props['aria-label'] === 'Select Transform block 2')!.props.onClick();
    tree = render();
    assert.equal(selectedId, 'process');
    assert.equal(tree.filter(node => node.type === Settings).length, 0);
    assert.ok(!tree.some(node => /Edit block|Remove .* block|Move .* block/.test(String(node.props['aria-label'] ?? node.props.children))));
    const target = tree.find(node => node.props['aria-label'] === 'Select Transform block 2')!;
    let prevented = false;
    const table = tree.find(node => node.props['aria-label'] === 'Select Results table block 3')!;
    table.ref!({ focus() { focused = 'table'; } });
    const key = (value: string) => target.props.onKeyDown({ key: value, nativeEvent: { isComposing: false }, preventDefault() { prevented = true; }, stopPropagation() {}, currentTarget: {} });
    key('ArrowDown');
    assert.equal(prevented, true);
    assert.equal(focused, 'table');
    key('Enter'); assert.equal(askedId, 'process');
    for (const value of ['Delete', 'Backspace', '/']) { prevented = false; key(value); assert.equal(prevented, false); }
    assert.deepEqual(config, originalConfig);
    key('Escape'); assert.equal(selectedId, null);
    tree = render();
    const inputRegion = tree.find(node => node.props['aria-label'] === 'Paste data block 1')!;
    inputRegion.props.onPointerDown({ target: { closest: () => ({ tagName: 'LABEL' }) } });
    inputRegion.props.onFocusCapture({ target: { closest: () => ({ tagName: 'INPUT' }) } });
    assert.equal(selectedId, null, 'native controls must not shift during activation');
    inputRegion.props.onPointerDown({ target: { closest: () => null } });
    assert.equal(selectedId, 'paste', 'noninteractive block content still selects its containing block');
    assert.equal(render().filter(node => node.type === View).length, 3);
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
      const panel = render().find(node => node.type === Chat)!;
      assert.equal(panel.props.onApply([{ op: 'metadata', changes: { title } }], panel.props.revision, null), null);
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

test('AI host batches history without saving, rejects stale revisions, and preserves the chat across opener intents', () => {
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
    const panel = render().find(node => node.type === Copilot)!;
    assert.equal(panel.props.onApply([{ op: 'insert', index: 0, block: { id: 'input', kind: 'paste-input', label: 'Paste', delimiter: 'auto', hasHeader: true } }], panel.props.revision, null), null);
    builder().props.onSelectionChange('input');
    assert.equal(render().find(node => node.type === Copilot)!.props.initialTask, 'selected');
    builder().props.onAskAi('input', initiator);
    const selected = render().find(node => node.type === Copilot)!;
    assert.equal(selected.props.initialTask, 'selected');
    builder().props.onAskAi('input', initiator);
    const reopened = render().find(node => node.type === Copilot)!;
    assert.equal(reopened.key, selected.key, 'same-task launch must keep the conversation mounted');
    assert.notEqual(reopened.props.intentVersion, selected.props.intentVersion, 'same-target launch still cancels obsolete work and focuses feedback');
    reopened.props.onClose();
    assert.ok(render().find(node => node.type === Copilot), 'closing hides the chat without discarding it');
    selected.props.onIntentResolved();
    assert.deepEqual(clearedScope, { userId: 'u', companyId: 'company', workspaceSlug: 'dispatch', programId: 'program' });
    assert.equal(saved, 0);
  } finally { loader._load = original; harness.restore(); globalThis.window = originalWindow; }
});
