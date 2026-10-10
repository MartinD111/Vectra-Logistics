import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxSwitch, toggleValue } from './VxSwitch';
import { VxTabs, resolveTabTarget, type VxTabItem } from './VxTabs';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);
const source = (file: string): string => readFileSync(path.join(__dirname, file), 'utf8');
const noop = (): void => undefined;

test('VxSwitch is a button role=switch with aria-checked reflecting state', () => {
  const on = render(h(VxSwitch, { checked: true, onCheckedChange: noop, 'aria-label': 'Enable invoicing' }));
  assert.match(on, /<button[^>]*type="button"/);
  assert.match(on, /role="switch"/);
  assert.match(on, /aria-checked="true"/);
  const off = render(h(VxSwitch, { checked: false, onCheckedChange: noop, 'aria-label': 'Enable invoicing' }));
  assert.match(off, /aria-checked="false"/);
});

test('VxSwitch track and thumb carry state by position and border, not colour alone', () => {
  const on = render(h(VxSwitch, { checked: true, onCheckedChange: noop, 'aria-label': 'x' }));
  assert.ok(on.includes('bg-vx-accent'));
  assert.ok(on.includes('translate-x-5'));
  const off = render(h(VxSwitch, { checked: false, onCheckedChange: noop, 'aria-label': 'x' }));
  assert.ok(off.includes('bg-vx-surface-2') && off.includes('border-vx-ink-3'));
  assert.ok(off.includes('translate-x-0'));
  assert.ok(!off.includes('translate-x-5'));
  for (const cls of ['h-6', 'w-11', 'rounded-vx-full', 'vx-touch', 'focus-visible:outline', 'bg-vx-surface']) {
    assert.ok(off.includes(cls), cls);
  }
});

test('VxSwitch visible label is linked with aria-labelledby', () => {
  const html = render(h(VxSwitch, { checked: false, onCheckedChange: noop, label: 'Auto-assign loads' }));
  const labelled = /aria-labelledby="([^"]+)"/.exec(html);
  assert.ok(labelled);
  assert.ok(html.includes(`id="${labelled![1]}"`));
  assert.ok(html.includes('Auto-assign loads'));
  assert.ok(!html.includes('aria-label='));
});

test('VxSwitch disabled sets native disabled and opacity-50', () => {
  const html = render(h(VxSwitch, { checked: false, onCheckedChange: noop, 'aria-label': 'x', disabled: true }));
  assert.match(html, /<button[^>]*\sdisabled=""/);
  assert.ok(html.includes('opacity-50'));
});

test('toggleValue inverts the value', () => {
  assert.equal(toggleValue(true), false);
  assert.equal(toggleValue(false), true);
});

test('VxSwitch appends className last and spreads props', () => {
  const html = render(h(VxSwitch, { checked: false, onCheckedChange: noop, 'aria-label': 'x', className: 'mine', 'data-testid': 's' } as never));
  assert.match(html, /rounded-vx-full[^"]*mine"/);
  assert.match(html, /data-testid="s"/);
});

const tabs: VxTabItem[] = [
  { id: 'overview', label: 'Overview', panel: h('p', null, 'Overview body') },
  { id: 'emails', label: 'Emails', panel: h('p', null, 'Emails body') },
  { id: 'notes', label: 'Notes', disabled: true },
];

test('VxTabs renders tablist with aria-label, orientation and role=tab buttons', () => {
  const html = render(h(VxTabs, { tabs, value: 'overview', onValueChange: noop, 'aria-label': 'Client sections', idBase: 'ct' }));
  assert.match(html, /role="tablist"/);
  assert.match(html, /aria-orientation="horizontal"/);
  assert.match(html, /aria-label="Client sections"/);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 3);
  assert.equal((html.match(/<button[^>]*type="button"/g) ?? []).length, 3);
});

test('VxTabs uses roving tabindex and aria-selected', () => {
  const html = render(h(VxTabs, { tabs, value: 'emails', onValueChange: noop, 'aria-label': 'Client sections', idBase: 'ct' }));
  assert.match(html, /id="ct-tab-emails"[^>]*aria-selected="true"[^>]*tabindex="0"|aria-selected="true"[^>]*tabindex="0"[^>]*id="ct-tab-emails"|id="ct-tab-emails"[^>]*tabindex="0"/);
  assert.equal((html.match(/tabindex="-1"/g) ?? []).length, 2);
  assert.equal((html.match(/aria-selected="true"/g) ?? []).length, 1);
});

test('VxTabs panels: aria-controls only for tabs with panels, hidden for unselected', () => {
  const html = render(h(VxTabs, { tabs, value: 'overview', onValueChange: noop, 'aria-label': 'Client sections', idBase: 'ct' }));
  assert.ok(html.includes('aria-controls="ct-panel-overview"'));
  assert.ok(html.includes('aria-controls="ct-panel-emails"'));
  assert.ok(!html.includes('ct-panel-notes'));
  assert.equal((html.match(/role="tabpanel"/g) ?? []).length, 2);
  assert.match(html, /id="ct-panel-overview"[^>]*aria-labelledby="ct-tab-overview"|aria-labelledby="ct-tab-overview"[^>]*id="ct-panel-overview"/);
  assert.match(html, /<div[^>]*id="ct-panel-emails"[^>]*hidden=""[^>]*><\/div>|<div[^>]*hidden=""[^>]*id="ct-panel-emails"[^>]*><\/div>/);
  assert.ok(html.includes('Overview body'));
  assert.ok(!html.includes('Emails body'));
});

test('VxTabs underline and segmented variants use literal classes', () => {
  const underline = render(h(VxTabs, { tabs, value: 'overview', onValueChange: noop, 'aria-label': 'x' }));
  for (const cls of ['border-b border-vx-line', 'border-b-2 border-vx-accent text-vx-ink', 'border-b-2 border-transparent text-vx-ink-2', 'text-vx-body', 'font-semibold', 'vx-touch', 'focus-visible:outline']) {
    assert.ok(underline.includes(cls), cls);
  }
  const segmented = render(h(VxTabs, { tabs, value: 'overview', onValueChange: noop, 'aria-label': 'x', variant: 'segmented' }));
  for (const cls of ['inline-flex rounded-vx-md bg-vx-surface-2 p-1', 'bg-vx-surface text-vx-ink shadow-vx-1 rounded-vx-sm', 'text-vx-ink-2 rounded-vx-sm']) {
    assert.ok(segmented.includes(cls), cls);
  }
});

test('VxTabs view toggles without panels omit aria-controls and panels', () => {
  const html = render(h(VxTabs, { tabs: [{ id: 'table', label: 'Table' }, { id: 'board', label: 'Board' }], value: 'table', onValueChange: noop, 'aria-label': 'View' }));
  assert.ok(!html.includes('aria-controls'));
  assert.ok(!html.includes('tabpanel'));
});

test('resolveTabTarget skips disabled tabs', () => {
  assert.equal(resolveTabTarget([false, true, false], 0, 'ArrowRight'), 2);
  assert.equal(resolveTabTarget([false, true, false], 2, 'ArrowLeft'), 0);
  assert.equal(resolveTabTarget([false, true, false], 2, 'ArrowRight'), 0);
});

test('resolveTabTarget handles Home, End, all-disabled and unknown keys', () => {
  assert.equal(resolveTabTarget([true, false, false, true], 1, 'Home'), 1);
  assert.equal(resolveTabTarget([true, false, false, true], 1, 'End'), 2);
  assert.equal(resolveTabTarget([true, true], 0, 'ArrowRight'), null);
  assert.equal(resolveTabTarget([true, true], 0, 'Home'), null);
  assert.equal(resolveTabTarget([false, false], 0, 'a'), null);
  assert.equal(resolveTabTarget([], 0, 'ArrowRight'), null);
});

test('VxTabs source imports nextTabIndex and avoids legacy classes', () => {
  const src = source('VxTabs.tsx');
  assert.ok(src.includes("from './a11y/roving'"));
  assert.ok(src.includes('role="tab"') && src.includes('role="tablist"'));
  for (const file of ['VxTabs.tsx', 'VxSwitch.tsx']) {
    const s = source(file);
    assert.ok(!/primary-|gray-|dark:/.test(s), file);
    assert.ok(!/vx-[a-z0-9-]+\/\d+/.test(s), file);
    assert.ok(!/(bg|text|border)-vx-\$\{/.test(s), file);
  }
});
