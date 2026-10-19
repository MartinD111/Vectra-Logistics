import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { emptyMiniProgram } from '../../lib/miniProgram/blocks';
import { translate, translatePlural } from '../../../../../packages/ui/src/i18n/translate';

type Element = { type: unknown; props: Record<string, any> };
function textContent(tree: unknown): string {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  if (Array.isArray(tree)) return tree.map(textContent).join('');
  if (tree && typeof tree === 'object' && 'props' in tree) return textContent((tree as Element).props.children);
  return '';
}
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element; return [node, ...nodes(node.props.children)];
}
function setup(pageMode = false) {
  const hooks = React as unknown as Record<string, any>;
  const originalHooks = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  const slots: any[] = [], effects: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0;
  hooks.useState = (initial: unknown) => { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], (next: any) => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }]; };
  hooks.useRef = (initial: unknown) => { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index]; };
  hooks.useEffect = (effect: () => (() => void) | void, deps?: unknown[]) => {
    const index = cursor++, previous = effects[index];
    if (!previous || !deps || deps.some((value, i) => value !== previous.deps?.[i])) { previous?.cleanup?.(); effects[index] = { deps, cleanup: effect() || undefined }; }
  };
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const originalLoad = loader._load;
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return { useT: () => ({ t: translate, tn: translatePlural }) };
    if (name === '@/lib/hooks/useAi') return { useAiComplete: () => { throw new Error('Presentation seam must not invoke real capability.'); } };
    if (name === '@/lib/miniProgram/blocks') return require('../../lib/miniProgram/blocks');
    if (name === '@/lib/miniProgram/aiPatch') return require('../../lib/miniProgram/aiPatch');
    if (name === '@/lib/projectPage/aiPatch') return require('../../lib/projectPage/aiPatch');
    if (name === '@/lib/projectPage/blocks') return require('../../lib/projectPage/blocks');
    if (name === '@/components/miniProgram/AiGeneratePanel') return require('./AiGeneratePanel');
    return originalLoad(name, parent, main);
  };
  const Panel = pageMode ? require('./AiGeneratePanel').InlinePatchCopilot : require('./AiGeneratePanel').InlineAiCopilot;
  const requests: { req: unknown; signal: AbortSignal; resolve: (reply: { text: string }) => void; reject: (error: Error) => void }[] = [];
  let applyCount = 0, closed = 0, resolved = 0;
  const props: any = { config: emptyMiniProgram('Initial'), revision: 0, selectedId: null, initialPrompt: 'Initial request',
    onClose: () => { closed++; }, onIntentResolved: () => { resolved++; }, onApply: () => { applyCount++; return null; },
    capability: { config: { provider: 'openai', hasApiKey: true }, isLoading: false, error: null, refetch: async () => null,
      complete: (req: unknown, options: { signal: AbortSignal; timeoutMs: number }) => { assert.equal(options.timeoutMs, 60000); return new Promise((resolve, reject) => requests.push({ req, signal: options.signal, resolve, reject })); } },
  };
  if (pageMode) {
    props.presentation = 'page';
    props.adapter = require('../projectPage/ProjectPageAiPanel').pageReviewAdapter;
    props.config = { projectId: 'project', pageId: 'page', title: 'Handover', config: { version: 1, blocks: [] } };
    props.contextLabel = 'Destination: Handover · Project project · Page page';
  }
  const render = () => { cursor = 0; return nodes(Panel(props)); };
  const click = (label: string) => { const node = render().find(n => n.type === 'button' && (textContent(n.props.children) === label || n.props['aria-label'] === label)); assert.ok(node, label); node.props.onClick(); };
  const prompt = (text = 'Rename the title') => render().find(n => n.type === 'textarea')!.props.onChange({ target: { value: text } });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const reply = JSON.stringify({ version: 1, operations: [{ op: 'metadata', changes: { title: 'Proposed' } }] });
  const cleanup = () => effects.forEach(effect => effect?.cleanup?.());
  return { props, render, click, prompt, requests, flush, reply, counts: () => ({ applyCount, closed, resolved }), cleanup,
    restore() { cleanup(); loader._load = originalLoad; Object.assign(hooks, originalHooks); } };
}

test('inline proposal is inert, invalid edited JSON retains text, revision conflict disables apply, rejection never applies', async () => {
  const s = setup();
  try {
    s.prompt(); s.click('Generate proposal'); s.requests[0].resolve({ text: s.reply }); await s.flush();
    assert.equal(s.counts().applyCount, 0);
    assert.ok(!s.render().some(n => n.props.role === 'dialog' || String(n.props.className).includes('fixed')));
    s.click('Edit proposal');
    const editor = s.render().filter(n => n.type === 'textarea')[1];
    editor.props.onChange({ target: { value: '{invalid' } });
    assert.equal(s.render().filter(n => n.type === 'textarea')[1].props.value, '{invalid');
    assert.equal(s.render().find(n => n.props.children === 'Apply all changes')!.props.disabled, true);
    editor.props.onChange({ target: { value: JSON.stringify({ op: 'metadata', changes: { title: 'Edited' } }) } });
    s.props.revision = 2; // Edit+Undo returns same config but a new monotonic revision.
    assert.equal(s.render().find(n => n.props.children === 'Apply all changes')!.props.disabled, true);
    s.click('Apply all changes'); assert.equal(s.counts().applyCount, 0);
    s.click('Reject all changes'); assert.equal(s.counts().applyCount, 0);
  } finally { s.restore(); }
});

test('page adapter uses the same inert review; explicit acceptance is separate from generation and rejection', async () => {
  const s = setup(true);
  try {
    s.prompt('Draft a heading'); s.click('Generate proposal');
    const req = s.requests[0].req as { prompt: string };
    assert.equal(JSON.parse(req.prompt).context.pageId, 'page');
    const reply = JSON.stringify({ version: 1, operations: [{ op: 'insert', index: 0, block: { id: 'heading', kind: 'heading', span: 'full', text: 'Handover', level: 1 } }] });
    s.requests[0].resolve({ text: reply }); await s.flush();
    assert.equal(s.counts().applyCount, 0);
    assert.ok(s.render().some(n => n.props.children === 'Destination: Handover · Project project · Page page'));
    s.click('Apply all changes'); assert.equal(s.counts().applyCount, 1);
    s.click('Generate proposal'); s.requests[1].resolve({ text: reply }); await s.flush();
    s.click('Reject all changes'); assert.equal(s.counts().applyCount, 1);
  } finally { s.restore(); }
});

test('page timeout/unsupported provider result retains prompt and draft, and retry can be cancelled safely', async () => {
  const s = setup(true);
  try {
    s.prompt('Draft project tasks'); s.click('Generate proposal');
    const timeout = new Error('timeout'); timeout.name = 'TimeoutError';
    s.requests[0].reject(timeout); await s.flush();
    assert.equal(s.render().find(n => n.type === 'textarea')!.props.value, 'Draft project tasks');
    assert.equal(s.counts().applyCount, 0);
    s.click('Generate proposal');
    s.requests[1].resolve({ text: JSON.stringify({ version: 1, operations: [{ op: 'insert', index: 0, block: { id: 'bad', kind: 'spot-quote', span: 'full' } }] }) }); await s.flush();
    assert.ok(s.render().some(n => n.props.role === 'alert'));
    assert.equal(s.render().find(n => n.type === 'textarea')!.props.value, 'Draft project tasks');
    s.click('Generate proposal'); s.click('Cancel generation');
    s.requests[2].resolve({ text: s.reply }); await s.flush();
    assert.equal(s.counts().applyCount, 0);
    assert.equal(s.props.config.config.blocks.length, 0);
  } finally { s.restore(); }
});

test('cancel, supersede, close and unmount forward abort and ignore late success/error/finally', async () => {
  const s = setup();
  try {
    s.prompt(); s.click('Generate proposal'); s.click('Cancel generation');
    assert.equal(s.requests[0].signal.aborted, true);
    s.click('Generate proposal'); s.requests[0].resolve({ text: s.reply }); await s.flush();
    assert.ok(s.render().some(n => n.props.children === 'Cancel generation')); // Old finally must not clear current busy.
    s.props.initialTask = 'selected'; s.props.selectedId = 'table'; s.props.config = { ...s.props.config, blocks: [{ id: 'table', kind: 'table', columns: [], emptyText: 'Empty' }] };
    s.render(); assert.equal(s.requests[1].signal.aborted, true);
    s.requests[1].reject(new Error('OLD_FAILURE')); await s.flush();
    assert.ok(!s.render().some(n => String(n.props.children).includes('OLD_FAILURE')));
    assert.equal(s.render().find(n => n.props.children === 'Change selected block')!.props['aria-pressed'], true);
    s.click('Generate proposal'); s.click('Close AI conversation'); assert.equal(s.requests[2].signal.aborted, true);
    s.requests[2].resolve({ text: s.reply }); await s.flush(); assert.equal(s.counts().applyCount, 0);
    s.click('Generate proposal'); s.cleanup(); assert.equal(s.requests[3].signal.aborted, true);
    s.requests[3].reject(new Error('UNMOUNT')); await s.flush(); assert.equal(s.counts().applyCount, 0);
  } finally { s.restore(); }
});

test('loading, capability error and unavailable remain distinct; executable edited proposal cannot apply', async () => {
  const s = setup();
  try {
    s.props.capability.isLoading = true;
    assert.ok(s.render().some(n => n.props.children === 'Checking AI availability…'));
    s.props.capability.isLoading = false; s.props.capability.error = new Error('lookup');
    assert.ok(s.render().some(n => n.props.children === 'Check AI availability again'));
    s.props.capability.error = null; s.props.capability.config = null;
    assert.ok(s.render().some(n => n.props.children === 'AI is not available in this workspace. Ask an administrator to enable it.'));
    s.props.capability.config = { provider: 'local', localEndpoint: 'http://synthetic.local' };
    s.prompt(); s.click('Generate proposal'); s.requests[0].resolve({ text: s.reply }); await s.flush();
    s.click('Edit proposal');
    const malicious = JSON.stringify({ op: 'insert', index: 0, block: { id: 'code', kind: 'code', code: 'throw 1' } });
    s.render().filter(n => n.type === 'textarea')[1].props.onChange({ target: { value: malicious } });
    assert.equal(s.render().find(n => n.props.children === 'Apply all changes')!.props.disabled, true);
    assert.equal(s.counts().applyCount, 0);
  } finally { s.restore(); }
});

test('an invalid unchecked suggestion does not prevent applying a valid independent selection', async () => {
  const s = setup();
  try {
    s.prompt(); s.click('Generate proposal');
    s.requests[0].resolve({ text: JSON.stringify({ version: 1, operations: [
      { op: 'metadata', changes: { title: 'First' } },
      { op: 'metadata', changes: { subtitle: 'Second' } },
    ] }) });
    await s.flush();
    const editors = s.render().filter(n => n.type === 'button' && n.props.children === 'Edit proposal');
    editors[1].props.onClick();
    s.render().filter(n => n.type === 'textarea')[1].props.onChange({ target: { value: '{invalid' } });
    s.render().filter(n => n.type === 'input' && n.props.type === 'checkbox')[1].props.onChange({ target: { checked: false } });
    assert.equal(s.render().find(n => n.props.children === 'Apply all changes')!.props.disabled, true);
    assert.equal(s.render().find(n => n.props.children === 'Apply selected changes')!.props.disabled, false);
    s.click('Apply selected changes');
    assert.equal(s.counts().applyCount, 1);
  } finally { s.restore(); }
});

test('handoff prompt remains through cancellation and provider failure, then clears on full reject or explicit dismissal', async () => {
  const s = setup();
  try {
    assert.equal(s.render().find(node => node.type === 'textarea')!.props.value, 'Initial request');
    s.prompt(); s.click('Generate proposal'); s.click('Cancel generation');
    assert.equal(s.counts().resolved, 0);

    s.click('Generate proposal'); s.requests[1].reject(new Error('offline')); await s.flush();
    assert.equal(s.counts().resolved, 0);
    assert.equal(s.render().find(node => node.type === 'textarea')!.props.value, 'Rename the title');

    s.click('Generate proposal'); s.requests[2].resolve({ text: s.reply }); await s.flush();
    s.click('Reject all changes');
    assert.equal(s.counts().resolved, 1);
    assert.equal(s.counts().applyCount, 0);

    s.click('Close AI conversation');
    assert.equal(s.counts().resolved, 2);
    assert.equal(s.counts().closed, 1);
  } finally { s.restore(); }
});
