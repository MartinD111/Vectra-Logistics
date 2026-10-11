import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxDialog, initialFocusTarget } from './VxDialog';
import { VxDrawer } from './VxDrawer';
import { VxOverlayShell } from './VxOverlayShell';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);
const source = (file: string): string => readFileSync(path.join(__dirname, file), 'utf8');
const noop = (): void => undefined;

const drawer = (props: Record<string, unknown> = {}): string =>
  render(h(VxDrawer, { open: true, onClose: noop, title: 'Client risk', renderInline: true, children: h('p', null, 'Body text'), ...props } as never));

const dialog = (props: Record<string, unknown> = {}): string =>
  render(
    h(VxDialog, {
      open: true,
      onConfirm: noop,
      onDismiss: noop,
      title: 'Delete client?',
      confirmLabel: 'Delete client',
      dismissLabel: 'Keep client',
      renderInline: true,
      children: h('p', null, 'This removes the client.'),
      ...props,
    } as never),
  );

test('VxDrawer is a modal dialog labelled by its title', () => {
  const html = drawer();
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  const labelled = /aria-labelledby="([^"]+)"/.exec(html);
  assert.ok(labelled);
  assert.match(html, new RegExp(`<h2[^>]*id="${labelled![1].replace(/[:]/g, '\:')}"[^>]*>Client risk</h2>`));
});

test('VxDrawer panel classes and default width', () => {
  const html = drawer();
  for (const cls of ['fixed inset-y-0 right-0 w-full', 'bg-vx-surface', 'border-l border-vx-line', 'shadow-vx-2', 'animate-vx-slide-in-right', 'sm:w-[520px]']) {
    assert.ok(html.includes(cls), cls);
  }
});

test('VxDrawer width map', () => {
  assert.ok(drawer({ width: 'sm' }).includes('sm:w-[400px]'));
  assert.ok(drawer({ width: 'md' }).includes('sm:w-[520px]'));
  assert.ok(drawer({ width: 'lg' }).includes('sm:w-[720px]'));
});

test('VxDrawer has a named close button and a fading scrim', () => {
  const html = drawer();
  assert.match(html, /<button[^>]*aria-label="Close panel"/);
  assert.ok(html.includes('animate-vx-fade-in'));
  assert.ok(html.includes('bg-vx-scrim'));
});

test('VxDrawer closed renders nothing', () => {
  assert.equal(drawer({ open: false }), '');
});

test('VxDrawer title, body and footer regions', () => {
  const html = drawer({ footer: h('span', null, 'Footer slot') });
  assert.ok(html.includes('text-vx-heading font-semibold'));
  assert.ok(html.includes('overflow-y-auto'));
  assert.ok(html.includes('p-6'));
  assert.ok(html.includes('Footer slot'));
  assert.ok(html.includes('border-t border-vx-line'));
  assert.ok(!drawer().includes('border-t border-vx-line'));
});

test('VxDialog is a modal dialog labelled by its title with a named close button', () => {
  const html = dialog();
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  const labelled = /aria-labelledby="([^"]+)"/.exec(html);
  assert.ok(labelled);
  assert.ok(html.includes(labelled![1]));
  assert.match(html, /<button[^>]*aria-label="Close dialog"/);
  assert.equal((html.match(/aria-labelledby=/g) ?? []).length, 1);
});

test('VxDialog panel classes and size map', () => {
  const html = dialog();
  for (const cls of ['bg-vx-surface', 'border border-vx-line', 'rounded-vx-lg', 'shadow-vx-2', 'animate-vx-scale-in', 'w-full', 'max-w-md']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.ok(dialog({ size: 'lg' }).includes('max-w-2xl'));
});

test('VxDialog footer puts dismiss first and confirm last', () => {
  const html = dialog();
  const dismiss = html.indexOf('Keep client');
  const confirm = html.lastIndexOf('Delete client');
  assert.ok(dismiss > 0 && confirm > dismiss);
  assert.ok(html.includes('bg-vx-accent'));
  assert.ok(!html.includes('bg-vx-danger'));
});

test('VxDialog destructive confirm is the only filled danger button', () => {
  const html = dialog({ variant: 'destructive' });
  assert.ok(html.includes('bg-vx-danger'));
  assert.ok(!html.includes('text-vx-accent-fg'));
  assert.equal((html.match(/bg-vx-danger/g) ?? []).length, 1);
});

test('initialFocusTarget gives destructive dialogs the dismiss button', () => {
  assert.equal(initialFocusTarget('destructive'), 'dismiss');
  assert.equal(initialFocusTarget('default'), 'first');
});

test('VxDialog confirmLoading marks the confirm button busy', () => {
  assert.ok(!dialog().includes('aria-busy'));
  assert.match(dialog({ confirmLoading: true }), /aria-busy="true"/);
});

test('VxDialog rejects generic or duplicate labels outside production', () => {
  assert.throws(() => dialog({ confirmLabel: 'Cancel' }), /^Error: \[vx\] label/);
  assert.throws(() => dialog({ dismissLabel: '' }), /\[vx\] label/);
  assert.throws(() => dialog({ confirmLabel: 'Keep client', dismissLabel: 'keep client' }), /\[vx\] label/);
  assert.throws(() => dialog({ title: 'Confirm' }), /\[vx\] label/);
});

test('VxDialog accepts specific labels', () => {
  assert.doesNotThrow(() => dialog({ confirmLabel: 'Save changes', dismissLabel: 'Keep editing', title: 'Unsaved changes' }));
  assert.doesNotThrow(() => dialog({ variant: 'destructive' }));
});

test('VxDialog does not throw on generic labels in production', () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    assert.doesNotThrow(() => dialog({ confirmLabel: 'Cancel' }));
  } finally {
    process.env.NODE_ENV = previous;
  }
});

test('overlay sources have no dark: variants, bg-black or unsafe HTML', () => {
  for (const file of ['VxDrawer.tsx', 'VxDialog.tsx', 'VxOverlayShell.tsx']) {
    const text = source(file);
    assert.ok(!text.includes('dark:'), file);
    assert.ok(!text.includes('bg-black'), file);
    assert.ok(!text.includes('dangerouslySetInnerHTML'), file);
  }
});

test('VxDialog props require title, confirmLabel and dismissLabel without defaults', () => {
  const text = source('VxDialog.tsx');
  assert.ok(text.includes('title: string;'));
  assert.ok(text.includes('confirmLabel: string;'));
  assert.ok(text.includes('dismissLabel: string;'));
  for (const literal of ["'Cancel'", "'Confirm'", "'OK'", "'Save'"]) assert.ok(!text.includes(literal), literal);
});

test('VxOverlayShell carries data-ws on the wrapper only when workspaceKind is given', () => {
  const shell = (props: Record<string, unknown>): string =>
    render(h(VxOverlayShell, { open: true, onClose: noop, renderInline: true, children: h('p', null, 'x'), ...props } as never));
  assert.match(shell({ workspaceKind: 'spedition' }), /<div class="fixed inset-0 z-50" data-ws="spedition">/);
  assert.equal(/data-ws/.test(shell({})), false);
});
