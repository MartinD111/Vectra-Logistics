import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxCommandPalette } from './VxCommandPalette';
import type { VxPaletteGroup } from './paletteModel';

const h = React.createElement;
const noop = (): void => undefined;

const groups: VxPaletteGroup[] = [
  { id: 'goTo', label: 'Go to', items: [{ id: 'p', label: 'Projects', run: noop }, { id: 'f', label: 'Fleet', run: noop }] },
  { id: 'actions', label: 'Actions', items: [{ id: 'd', label: 'Switch to dark theme', hint: 'Theme', run: noop }] },
  { id: 'loads', label: 'Loads', items: [] },
];

const palette = (props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(
    h(VxCommandPalette, { open: true, onClose: noop, groups, renderInline: true, ...props } as never),
  );

test('a closed palette renders nothing', () => {
  assert.equal(palette({ open: false }), '');
});

test('the palette is a modal dialog with a combobox wired to the listbox', () => {
  const html = palette();
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /aria-label="Command palette"/);
  assert.match(html, /role="combobox"/);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /aria-autocomplete="list"/);
  const controls = /aria-controls="([^"]+)"/.exec(html);
  assert.ok(controls);
  assert.match(html, new RegExp(`id="${controls![1]}"[^>]*role="listbox"`));
});

test('the first option is active and referenced by aria-activedescendant', () => {
  const html = palette();
  const active = /aria-activedescendant="([^"]+)"/.exec(html);
  assert.ok(active);
  assert.match(html, new RegExp(`id="${active![1]}"[^>]*role="option"[^>]*aria-selected="true"`));
  assert.equal((html.match(/aria-selected="true"/g) ?? []).length, 1);
  assert.equal((html.match(/aria-selected="false"/g) ?? []).length, 2);
});

test('groups are labelled and reserved empty groups render nothing', () => {
  const html = palette();
  assert.equal((html.match(/role="group"/g) ?? []).length, 2);
  assert.match(html, /role="group" aria-labelledby="/);
  assert.equal(html.includes('Loads'), false);
});

test('a query without matches shows the empty state and a zero count', () => {
  const html = palette({ initialQuery: 'zzz' });
  assert.ok(html.includes('No results for “zzz”'));
  assert.ok(html.includes('Try a page name, a workspace or an action.'));
  assert.match(html, /role="status" aria-live="polite"[^>]*>0 results</);
});

test('the live region announces singular and plural counts', () => {
  assert.match(palette({ initialQuery: 'fleet' }), /role="status"[^>]*>1 result</);
  assert.match(palette(), /role="status"[^>]*>3 results</);
});

test('workspaceKind lands on the overlay wrapper', () => {
  assert.match(palette({ workspaceKind: 'spedition' }), /data-ws="spedition"/);
});

test('the footer shows the three key hints', () => {
  const html = palette();
  for (const label of ['navigate', 'open', 'jump to section']) assert.ok(html.includes(label), label);
});
