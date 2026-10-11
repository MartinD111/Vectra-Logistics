import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxMenu, type VxMenuEntry } from './VxMenu';

const h = React.createElement;

const entries: VxMenuEntry[] = [
  { type: 'heading', id: 'h', label: 'Workspaces' },
  { type: 'item', id: 'a', label: 'Alpha', variant: 'radio', checked: false },
  { type: 'item', id: 'b', label: 'Beta', variant: 'radio', checked: true },
  { type: 'separator', id: 's' },
  { type: 'item', id: 'c', label: 'Dark', variant: 'checkbox', checked: true },
  { type: 'item', id: 'd', label: 'Manager', href: 'https://example.test/x', external: true },
  { type: 'item', id: 'e', label: 'Locked', disabled: true },
  { type: 'item', id: 'f', label: 'Plain' },
];

const menu = (props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(
    h(VxMenu, {
      trigger: h('button', { type: 'button' }, 'Open'),
      label: 'Workspace menu',
      entries,
      open: true,
      header: h('p', null, 'Identity'),
      ...props,
    } as never),
  );

test('an open menu wires the trigger and the panel', () => {
  const html = menu();
  assert.match(html, /aria-haspopup="menu"/);
  assert.match(html, /aria-expanded="true"/);
  const controls = /aria-controls="([^"]+)"/.exec(html);
  assert.ok(controls);
  assert.match(html, new RegExp(`id="${controls![1]}"`));
  assert.match(html, /role="menu"/);
  assert.match(html, /aria-label="Workspace menu"/);
});

test('a closed menu has no panel and aria-expanded false', () => {
  const html = menu({ open: false });
  assert.equal(html.includes('role="menu"'), false);
  assert.match(html, /aria-expanded="false"/);
});

test('entry variants map to the right roles', () => {
  const html = menu();
  assert.equal((html.match(/role="menuitemradio"/g) ?? []).length, 2);
  assert.equal((html.match(/role="menuitemcheckbox"/g) ?? []).length, 1);
  assert.equal((html.match(/role="menuitem"/g) ?? []).length, 3);
  assert.match(html, /role="separator"/);
  assert.match(html, /aria-checked="true"/);
  assert.match(html, /aria-checked="false"/);
});

test('header renders before the entries and is not focusable', () => {
  const html = menu();
  assert.ok(html.indexOf('Identity') < html.indexOf('Alpha'));
  assert.match(html, /<div class="px-3 py-2"><p>Identity<\/p><\/div>/);
});

test('external entries open safely in a new tab and disabled entries are aria-disabled', () => {
  const html = menu();
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /aria-disabled="true"/);
});

test('roving tabindex: exactly one item is tabbable and it is the checked radio', () => {
  const html = menu();
  assert.equal((html.match(/tabindex="0"/g) ?? []).length, 1);
  assert.match(html, /<button[^>]*tabindex="0"[^>]*>(?:(?!<\/button>).)*Beta/);
});

test('without a checked radio the first enabled item is tabbable', () => {
  const html = menu({ entries: [{ type: 'item', id: 'x', label: 'First' }, { type: 'item', id: 'y', label: 'Second' }] });
  assert.match(html, /<button[^>]*tabindex="0"[^>]*>(?:(?!<\/button>).)*First/);
});
