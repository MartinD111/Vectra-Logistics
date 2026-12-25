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

test('page review is readable, has no operation JSON editor and revise keeps the request without applying', async () => {
  const s = setup(true);
  try {
    s.prompt('Draft a project handover'); s.click('Generate proposal');
    s.requests[0].resolve({ text: JSON.stringify({ version: 1, operations: [
      { op: 'insert', index: 0, block: { id: 'new', kind: 'heading', span: 'full', level: 2, text: 'Handover' } },
    ] }) }); await s.flush();
    assert.ok(s.render().some(node => node.props.role === 'region' && node.props['aria-label'] === 'Review page changes'));
    assert.equal(s.render().filter(node => node.type === 'textarea').length, 1);
    assert.ok(!s.render().some(node => node.type === 'button' && textContent(node.props.children) === 'Edit proposal'));
    assert.match(textContent(s.render()), /PAGE ASSISTANT/);
    assert.doesNotMatch(textContent(s.render()), /PROGRAM ASSISTANT/);
    s.click('Revise request');
    assert.equal(s.render().find(node => node.type === 'textarea')!.props.value, 'Draft a project handover');
    assert.equal(s.counts().applyCount, 0);
    assert.ok(!s.render().some(node => node.props['aria-label'] === 'Review page changes'));
  } finally { s.restore(); }
});

test('page keyboard generation prevents duplicate requests and edited pending text invalidates late results', async () => {
  const s = setup(true);
  try {
    s.prompt('Draft handover');
    const composer = s.render().find(node => node.type === 'textarea')!;
    const event = { key: 'Enter', ctrlKey: true, nativeEvent: { isComposing: false }, preventDefault() {} };
    composer.props.onKeyDown(event); composer.props.onKeyDown(event);
    assert.equal(s.requests.length, 1);
    s.prompt('A different request'); assert.equal(s.requests[0].signal.aborted, true);
    s.requests[0].resolve({ text: JSON.stringify({ version: 1, operations: [{ op: 'insert', index: 0,
      block: { id: 'old', kind: 'divider', span: 'full' } }] }) }); await s.flush();
    assert.ok(!s.render().some(node => node.props['aria-label'] === 'Review page changes'));
    assert.equal(s.render().find(node => node.type === 'textarea')!.props.value, 'A different request');
  } finally { s.restore(); }
});

test('changing selected page block aborts the captured request while preserving unsent text', async () => {
  const s = setup(true);
  try {
    s.props.config.config.blocks = [
      { id: 'first', kind: 'heading', span: 'full', level: 1, text: 'First' },
      { id: 'second', kind: 'quote', span: 'full', text: 'Second' },
    ];
    s.props.selectedId = 'first'; s.props.initialTask = 'selected'; s.render();
    s.prompt('Refine this content'); s.click('Generate proposal');
    s.props.selectedId = 'second'; s.render();
    assert.equal(s.requests[0].signal.aborted, true);
    assert.equal(s.render().find(node => node.type === 'textarea')!.props.value, 'Refine this content');
    s.requests[0].resolve({ text: JSON.stringify({ version: 1, operations: [{ op: 'update', targetId: 'first', changes: { text: 'Late edit' } }] }) });
    await s.flush(); assert.equal(s.counts().applyCount, 0);
    s.click('Generate proposal');
    assert.equal(JSON.parse((s.requests[1].req as { prompt: string }).prompt).context.selectedId, 'second');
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

test('workflow has visible progress and one conversation action, then an inert validated review', async () => {
  const s = setup();
  try {
    s.props.workflow = true;
    s.prompt('Sestavi program po dogovoru.');
    const send = s.render().find(n => n.type === 'button' && textContent(n.props.children) === 'Send')!;
    send.props.onClick(); send.props.onClick();
    assert.equal(s.requests.length, 1, 'same-tick duplicate click is ignored');
    assert.ok(s.render().some(n => n.props.role === 'status' && textContent(n.props.children).includes('Understanding your request')));
    assert.ok(s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Stop'));
    assert.ok(!s.render().some(n => n.type === 'button' && /Discuss|Execute|Continue to/.test(textContent(n.props.children))));
    s.requests[0].resolve({ text: JSON.stringify({ reply: 'Pripravim program.', action: 'build', plan: { summary: 'Import CSV', steps: ['Read input', 'Show results', 'Export'], limitations: [] } }) });
    await s.flush();
    assert.equal(s.requests.length, 2, 'generation follows planning without another user click');
    assert.ok(s.render().some(n => n.props.role === 'status' && textContent(n.props.children).includes('Building your program')));
    s.requests[1].resolve({ text: s.reply }); await s.flush();
    assert.equal(s.counts().applyCount, 0);
    assert.ok(s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Use this draft'));
    assert.ok(!s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Edit proposal'), 'workflow changes are authored through conversation');
    assert.equal(s.render().filter(n => n.type === 'textarea').length, 1, 'no operation JSON editor in the AI-only workflow');
    s.click('Use this draft'); assert.equal(s.counts().applyCount, 1);
    assert.ok(!s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Build program'));
    assert.ok(s.render().some(n => n.type === 'li' && n.props['aria-current'] === 'step' && textContent(n.props.children).includes('Review')));
  } finally { s.restore(); }
});

test('workflow cancellation owns the entire pipeline and ignores a late generated proposal', async () => {
  const s = setup();
  try {
    s.props.workflow = true; s.prompt('Build a CSV viewer'); s.click('Send');
    const decision = JSON.stringify({ reply: 'Building a viewer.', action: 'build', plan: { summary: 'Viewer', steps: ['Input', 'Table'], limitations: [] } });
    s.requests[0].resolve({ text: decision }); await s.flush();
    assert.equal(s.requests.length, 2);
    assert.equal(s.requests[0].signal, s.requests[1].signal);
    s.click('Stop'); assert.equal(s.requests[1].signal.aborted, true);
    s.click('Build program'); assert.equal(s.requests.length, 3);
    s.requests[1].resolve({ text: s.reply }); await s.flush();
    assert.ok(!s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Use this draft'));
    assert.ok(s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Stop'));
    s.requests[2].resolve({ text: decision }); await s.flush();
    s.requests[3].resolve({ text: s.reply }); await s.flush();
    s.props.revision = 1;
    assert.equal(s.render().find(n => n.type === 'button' && textContent(n.props.children) === 'Use this draft')!.props.disabled, true);
    assert.equal(s.counts().applyCount, 0);
  } finally { s.restore(); }
});

test('retrying a failed discussion repeats discussion rather than forcing a build', async () => {
  const s = setup();
  try {
    s.props.workflow = true; s.prompt('Which input formats can I use?'); s.click('Send');
    s.requests[0].reject(new Error('offline')); await s.flush();
    s.click('Retry');
    assert.equal(JSON.parse((s.requests[1].req as { prompt: string }).prompt).action, 'chat');
    assert.equal(s.render().filter(n => n.props['data-chat-role'] === 'user').length, 1);
    s.requests[1].resolve({ text: JSON.stringify({ reply: 'Excel and CSV.', action: 'discuss', plan: null }) }); await s.flush();
    assert.equal(s.requests.length, 2);
    assert.equal(s.counts().applyCount, 0);
  } finally { s.restore(); }
});

test('selected-block feedback keeps conversation, attachments and unsent text while cancelling obsolete targets', async () => {
  const s = setup();
  try {
    s.props.workflow = true;
    s.props.config.blocks = [
      { id: 'first', kind: 'table', columns: [], emptyText: 'First' },
      { id: 'second', kind: 'table', columns: [], emptyText: 'Second' },
    ];
    const file = { name: 'reference.csv', size: 15, lastModified: 1,
      arrayBuffer: async () => new TextEncoder().encode('VIN\nEXAMPLE12345').buffer };
    s.render().find(n => n.type === 'input' && n.props.type === 'file')!.props.onChange({ currentTarget: { files: [file] } });
    await s.flush();
    s.prompt('Explain my current program'); s.click('Send');
    s.requests[0].resolve({ text: JSON.stringify({ reply: 'We can improve its table.', action: 'discuss', plan: null }) });
    await s.flush();
    s.prompt('Keep this unsent correction');
    s.props.initialTask = 'selected'; s.props.selectedId = 'first'; s.props.intentVersion = 1;
    s.render();
    assert.equal(s.render().find(n => n.type === 'textarea')!.props.value, 'Keep this unsent correction');
    assert.equal(s.render().filter(n => n.props['data-chat-role']).length, 2);
    assert.ok(s.render().some(n => n.props['aria-label'] === 'Attached files' && textContent(n).includes('reference.csv')));
    s.click('Send');
    const planning = JSON.parse((s.requests[1].req as { prompt: string }).prompt);
    assert.equal(planning.editingScope.task, 'selected');
    assert.equal(planning.editingScope.target, 'first');
    const decision = JSON.stringify({ reply: 'Fixing the table.', action: 'build', plan: { summary: 'Table correction', steps: ['Correct empty message'], limitations: [] } });
    s.requests[1].resolve({ text: decision }); await s.flush();
    const generation = JSON.parse((s.requests[2].req as { prompt: string }).prompt);
    assert.equal(generation.configuration.selectedId, 'first');
    s.props.selectedId = 'second'; // Same selected task, different block: no remount.
    s.render();
    assert.equal(s.requests[2].signal.aborted, true);
    s.requests[2].resolve({ text: JSON.stringify({ version: 1, operations: [{ op: 'update', targetId: 'first', changes: { emptyText: 'Obsolete' } }] }) });
    await s.flush();
    assert.ok(!s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Use this draft'));
    assert.equal(s.counts().applyCount, 0);
    assert.ok(s.render().some(n => n.props['aria-label'] === 'Attached files'));
    assert.ok(s.render().filter(n => n.props['data-chat-role']).length >= 3);
    s.prompt('Second table: show No matching rows when empty.'); s.click('Send');
    const nextPlanning = JSON.parse((s.requests[3].req as { prompt: string }).prompt);
    assert.equal(nextPlanning.editingScope.target, 'second');
    s.requests[3].resolve({ text: decision }); await s.flush();
    s.requests[4].resolve({ text: JSON.stringify({ version: 1, operations: [{ op: 'update', targetId: 'second', changes: { emptyText: 'No matching rows' } }] }) });
    await s.flush();
    assert.ok(s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Use this draft'));
    s.props.selectedId = 'first'; s.render();
    assert.ok(!s.render().some(n => n.type === 'button' && textContent(n.props.children) === 'Use this draft'), 'a ready proposal is cleared when its target changes');
    s.prompt('Keep this feedback when reopening');
    s.props.initialPrompt = ''; s.props.intentVersion = 2;
    s.render();
    assert.equal(s.render().find(n => n.type === 'textarea')!.props.value, 'Keep this feedback when reopening');
    assert.equal(s.counts().applyCount, 0);
  } finally { s.restore(); }
});

test('page review recalculates the selected sequence before applying anything', async () => {
  const s = setup(true);
  try {
    s.props.config.config.blocks = [{ id: 'heading', kind: 'heading', level: 1, span: 'full', text: 'Handover' }];
    s.prompt('Revise the heading'); s.click('Generate proposal');
    const operations = ['Middle', 'Final'].map(text => ({ op: 'update', targetId: 'heading', changes: { text } }));
    s.requests[0].resolve({ text: JSON.stringify({ version: 1, operations }) });
    await s.flush();
    const second = () => textContent(s.render().filter(n => n.type === 'li')[1]);
    assert.match(second(), /Before: Middle/);
    s.render().find(n => n.type === 'input' && n.props.type === 'checkbox')!.props.onChange({ target: { checked: false } });
    assert.match(second(), /Before: Handover/);
    assert.ok(!s.render().some(n => n.type === 'button' && textContent(n) === 'Apply all changes'));
    s.click('Select all changes');
    assert.match(second(), /Before: Middle/);
    assert.equal(s.counts().applyCount, 0);
    s.click('Apply all changes');
    assert.equal(s.counts().applyCount, 1);
  } finally { s.restore(); }
});

test('partial apply on an empty page leaves remaining insert reference without false destination error', async () => {
  const s = setup(true);
  try {
    s.prompt('Draft heading and note'); s.click('Generate proposal');
    s.requests[0].resolve({ text: JSON.stringify({ version: 1, operations: [
      { op: 'insert', index: 0, block: { id: 'h1', kind: 'heading', level: 2, span: 'full', text: 'Title' } },
      { op: 'insert', index: 1, block: { id: 'c1', kind: 'callout', span: 'full', text: 'Note' } },
    ] }) });
    await s.flush();
    s.render().filter(n => n.type === 'input' && n.props.type === 'checkbox')[1].props.onChange({ target: { checked: false } });
    s.click('Apply selected changes');
    s.props.revision = 1;
    assert.equal(s.counts().applyCount, 1);
    const alerts = s.render().filter(n => n.props.role === 'alert').map(textContent);
    assert.ok(!alerts.some(text => /Invalid destination or duplicate block ID/i.test(text)));
    assert.equal(s.render().find(n => n.type === 'button' && textContent(n) === 'Apply all changes')!.props.disabled, true);
  } finally { s.restore(); }
});
