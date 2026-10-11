import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxSheet } from './VxSheet';

const h = React.createElement;
const noop = (): void => undefined;
const sheet = (props: Record<string, unknown> = {}): string =>
  renderToStaticMarkup(
    h(VxSheet, { open: true, onClose: noop, title: 'More', renderInline: true, children: h('p', null, 'Body'), ...props } as never),
  );

test('a closed VxSheet renders nothing', () => {
  assert.equal(sheet({ open: false }), '');
});

test('VxSheet is a modal dialog labelled by its title heading', () => {
  const html = sheet();
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  const labelled = /aria-labelledby="([^"]+)"/.exec(html);
  assert.ok(labelled);
  assert.match(html, new RegExp(`<h2[^>]*id="${labelled![1]}"[^>]*>More</h2>`));
});

test('VxSheet panel uses the bottom-sheet classes and a decorative handle', () => {
  const html = sheet();
  for (const cls of ['fixed inset-x-0 bottom-0', 'rounded-t-vx-xl', 'animate-vx-sheet-up', 'bg-vx-surface']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.match(html, /<span aria-hidden="true" class="[^"]*h-1 w-8/);
});

test('VxSheet passes workspaceKind to the overlay wrapper', () => {
  assert.match(sheet({ workspaceKind: 'delivery' }), /data-ws="delivery"/);
  assert.equal(/data-ws/.test(sheet()), false);
});
