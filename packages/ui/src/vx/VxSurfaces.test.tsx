import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxCard } from './VxCard';
import { VxKpiTile } from './VxKpiTile';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);

test('VxCard flat renders surface, border and radius tokens without a shadow', () => {
  const html = render(h(VxCard, { children: 'body' }));
  for (const cls of ['bg-vx-surface', 'border', 'border-vx-line', 'rounded-vx-lg', 'p-6']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.ok(!html.includes('shadow-vx-1'));
  assert.ok(html.includes('body'));
});

test('VxCard raised adds shadow and md padding gives p-4', () => {
  const html = render(h(VxCard, { variant: 'raised', padding: 'md', children: 'x' }));
  assert.ok(html.includes('shadow-vx-1'));
  assert.ok(html.includes('p-4'));
  assert.ok(!html.includes('p-6'));
});

test('VxCard renders header row only when header or actions exist', () => {
  assert.ok(!render(h(VxCard, { children: 'x' })).includes('justify-between'));
  const withHeader = render(h(VxCard, { header: 'Credit', children: 'x' }));
  assert.ok(withHeader.includes('justify-between'));
  assert.ok(withHeader.includes('text-vx-heading'));
  assert.ok(withHeader.includes('Credit'));
  const withActions = render(h(VxCard, { actions: h('button', null, 'Edit'), children: 'x' }));
  assert.ok(withActions.includes('justify-between'));
  assert.ok(withActions.includes('Edit'));
});

test('VxCard node header is rendered as given without the heading wrapper', () => {
  const html = render(h(VxCard, { header: h('em', null, 'Custom'), children: 'x' }));
  assert.ok(html.includes('<em>Custom</em>'));
  assert.ok(!html.includes('text-vx-heading'));
});

test('VxCard footer is separated by a token border only when provided', () => {
  assert.ok(!render(h(VxCard, { children: 'x' })).includes('border-t'));
  const html = render(h(VxCard, { footer: 'Foot', children: 'x' }));
  assert.ok(html.includes('border-t border-vx-line'));
  assert.ok(html.includes('Foot'));
});

test('VxCard appends className last and spreads DOM props', () => {
  const html = render(h(VxCard, { className: 'mine', 'data-testid': 'c' } as never, 'x'));
  assert.match(html, /rounded-vx-lg[^"]*mine"/);
  assert.match(html, /data-testid="c"/);
});

test('VxKpiTile value is the focal mono display figure with tabular numerals', () => {
  const html = render(h(VxKpiTile, { label: 'Open loads', value: '1,284' }));
  for (const cls of ['font-mono', 'text-vx-display', 'font-semibold', 'tabular-nums', 'text-vx-ink']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.ok(html.includes('1,284'));
  assert.match(html, /text-vx-label text-vx-ink-2[^>]*>Open loads</);
});

test('VxKpiTile delta uses neutral ink with an aria-hidden icon per trend', () => {
  const up = render(h(VxKpiTile, { label: 'L', value: '1', delta: '+4%', trend: 'up' }));
  assert.ok(up.includes('+4%'));
  assert.ok(up.includes('text-vx-ink-2'));
  assert.match(up, /<svg[^>]*aria-hidden="true"/);
  assert.match(up, /stroke-width="1\.75"/);
  assert.match(up, /lucide-arrow-up/);
  assert.match(render(h(VxKpiTile, { label: 'L', value: '1', delta: '-4%', trend: 'down' })), /lucide-arrow-down/);
  assert.match(render(h(VxKpiTile, { label: 'L', value: '1', delta: '0%', trend: 'flat' })), /lucide-minus/);
  assert.doesNotMatch(up, /vx-st-|vx-risk-|vx-danger|text-red|text-green/);
});

test('VxKpiTile renders the status slot beside the label', () => {
  const html = render(h(VxKpiTile, { label: 'L', value: '1', status: h('span', { 'data-slot': 's' }, 'Live') }));
  assert.match(html, /data-slot="s"/);
});

test('VxKpiTile loading shows skeletons, aria-busy and an announced Loading label', () => {
  const html = render(h(VxKpiTile, { label: 'L', value: '999', delta: '+1%', loading: true }));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /animate-vx-shimmer/);
  assert.match(html, /<span class="sr-only">Loading…<\/span>/);
  assert.ok(!html.includes('999'));
  assert.ok(!html.includes('+1%'));
});

test('VxKpiTile href renders an anchor with focus ring and touch target', () => {
  const html = render(h(VxKpiTile, { label: 'L', value: '1', href: '/loads' }));
  assert.match(html, /^<a [^>]*href="\/loads"/);
  assert.ok(html.includes('focus-visible:outline'));
  assert.ok(html.includes('vx-touch'));
});

test('VxKpiTile onClick renders a typed button with focus ring and touch target', () => {
  const html = render(h(VxKpiTile, { label: 'L', value: '1', onClick: () => undefined }));
  assert.match(html, /^<button [^>]*type="button"/);
  assert.ok(html.includes('focus-visible:outline'));
  assert.ok(html.includes('vx-touch'));
});

test('VxKpiTile without href or onClick is a plain div with no tabindex', () => {
  const html = render(h(VxKpiTile, { label: 'L', value: '1' }));
  assert.match(html, /^<div /);
  assert.doesNotMatch(html, /tabindex/);
  assert.ok(!html.includes('vx-touch'));
});

test('surface sources use tokens only and never format numbers', () => {
  for (const file of ['VxCard.tsx', 'VxKpiTile.tsx']) {
    const src = readFileSync(path.join(__dirname, file), 'utf8');
    assert.ok(!src.includes('dark:'), file);
    assert.ok(!src.includes('toLocaleString'), file);
    assert.doesNotMatch(src, /-vx-[a-z0-9-]+\/\d/, file);
  }
});
