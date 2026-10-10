import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxButton, guardClick } from './VxButton';
import { VxIconButton } from './VxIconButton';
import { VxTooltip } from './VxTooltip';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);
const source = (file: string): string => readFileSync(path.join(__dirname, file), 'utf8');

test('VxButton defaults to secondary md type=button with token classes', () => {
  const html = render(h(VxButton, { children: 'Save client' }));
  for (const cls of ['bg-vx-surface', 'text-vx-ink', 'border-vx-line-strong', 'h-8', 'text-vx-body', 'font-semibold', 'rounded-vx-md', 'vx-touch', 'focus-visible:outline']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.match(html, /type="button"/);
  assert.ok(html.includes('Save client'));
  assert.ok(!html.includes('aria-busy'));
  assert.ok(!html.includes('aria-disabled'));
});

test('VxButton variants map to literal classes', () => {
  assert.ok(render(h(VxButton, { variant: 'primary', children: 'x' })).includes('bg-vx-accent text-vx-accent-fg'));
  assert.ok(render(h(VxButton, { variant: 'ghost', children: 'x' })).includes('bg-transparent text-vx-ink'));
  assert.ok(render(h(VxButton, { variant: 'danger', children: 'x' })).includes('bg-vx-danger text-vx-danger-fg'));
});

test('VxButton sizes map to heights and label sizes', () => {
  const sm = render(h(VxButton, { size: 'sm', children: 'x' }));
  assert.ok(sm.includes('h-7') && sm.includes('text-vx-label'));
  const lg = render(h(VxButton, { size: 'lg', children: 'x' }));
  assert.ok(lg.includes('h-10') && lg.includes('text-vx-body'));
});

test('VxButton loading sets aria-busy, spinner and keeps children invisible in the DOM', () => {
  const html = render(h(VxButton, { loading: true, children: 'Create load' }));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /aria-disabled="true"/);
  assert.ok(html.includes('animate-vx-spin'));
  assert.match(html, /animate-vx-spin[^>]*aria-hidden="true"|aria-hidden="true"[^>]*animate-vx-spin/);
  assert.ok(html.includes('Loading…'));
  assert.ok(html.includes('sr-only'));
  assert.match(html, /class="[^"]*invisible[^"]*"[^>]*>Create load/);
});

test('VxButton disabled uses aria-disabled and stays focusable', () => {
  const html = render(h(VxButton, { disabled: true, children: 'x' }));
  assert.match(html, /aria-disabled="true"/);
  assert.ok(html.includes('opacity-50') && html.includes('cursor-not-allowed'));
  assert.ok(!/\sdisabled(=|\s|>)/.test(html));
  assert.ok(!html.includes('aria-busy'));
});

test('VxButton renders icons in aria-hidden wrappers, appends className and spreads props', () => {
  const html = render(h(VxButton, { leftIcon: h('i', null, 'L'), rightIcon: h('i', null, 'R'), className: 'mine', 'data-testid': 'b', children: 'x' } as never));
  assert.match(html, /<span[^>]*aria-hidden="true"[^>]*><i>L<\/i><\/span>/);
  assert.match(html, /<span[^>]*aria-hidden="true"[^>]*><i>R<\/i><\/span>/);
  assert.match(html, /rounded-vx-md[^"]*mine"/);
  assert.match(html, /data-testid="b"/);
});

test('guardClick blocks the handler and prevents default when blocked', () => {
  let called = 0;
  let prevented = 0;
  const event = { preventDefault: () => { prevented += 1; } };
  guardClick(() => { called += 1; }, true)(event);
  assert.equal(called, 0);
  assert.equal(prevented, 1);
});

test('guardClick calls the handler with the event when not blocked', () => {
  let received: unknown = null;
  let prevented = 0;
  const event = { preventDefault: () => { prevented += 1; } };
  guardClick((e) => { received = e; }, false)(event);
  assert.equal(received, event);
  assert.equal(prevented, 0);
  assert.doesNotThrow(() => guardClick(undefined, false)(event));
});

test('VxTooltip closed renders only the child without role or aria-describedby', () => {
  const html = render(h(VxTooltip, { content: 'Edit client', children: h('button', null, 'x') }));
  assert.ok(!html.includes('role="tooltip"'));
  assert.ok(!html.includes('aria-describedby'));
  assert.ok(html.includes('relative inline-flex'));
});

test('VxTooltip open renders role=tooltip, content, classes and links the trigger', () => {
  const html = render(h(VxTooltip, { content: 'Edit client', open: true, children: h('button', null, 'x') }));
  assert.match(html, /role="tooltip"/);
  assert.ok(html.includes('Edit client'));
  for (const cls of ['bg-vx-ink', 'text-vx-canvas', 'rounded-vx-sm', 'text-vx-label', 'animate-vx-fade-in', 'pointer-events-none']) {
    assert.ok(html.includes(cls), cls);
  }
  const id = /<[^>]*role="tooltip"[^>]*id="([^"]+)"|<[^>]*id="([^"]+)"[^>]*role="tooltip"/.exec(html);
  assert.ok(id);
  const tooltipId = id![1] ?? id![2];
  assert.ok(html.includes(`aria-describedby="${tooltipId}"`));
});

test('VxTooltip side maps to literal position classes', () => {
  const sides: Array<[string, string]> = [
    ['top', 'bottom-full left-1/2 -translate-x-1/2 mb-2'],
    ['bottom', 'top-full left-1/2 -translate-x-1/2 mt-2'],
    ['left', 'right-full top-1/2 -translate-y-1/2 mr-2'],
    ['right', 'left-full top-1/2 -translate-y-1/2 ml-2'],
  ];
  for (const [side, cls] of sides) {
    const html = render(h(VxTooltip, { content: 'x', side: side as 'top', open: true, children: h('button', null, 'b') }));
    assert.ok(html.includes(cls), `${side}: ${cls}`);
  }
});

test('VxTooltip source wires hover, focus, blur, leave, Escape and timer cleanup', () => {
  const src = source('VxTooltip.tsx');
  for (const token of ['onMouseEnter', 'onFocus', 'onBlur', 'onMouseLeave', "'Escape'", 'clearTimeout', 'useEffect', 'useId']) {
    assert.ok(src.includes(token), token);
  }
  assert.ok(!src.includes('dark:'));
});

test('VxIconButton renders aria-label, hidden icon and hit-area classes', () => {
  const html = render(h(VxIconButton, { 'aria-label': 'Edit client', icon: h('i', null, 'I'), tooltip: false }));
  assert.match(html, /aria-label="Edit client"/);
  assert.match(html, /<span[^>]*aria-hidden="true"[^>]*><i>I<\/i><\/span>/);
  assert.ok(html.includes('h-8') && html.includes('w-8') && html.includes('vx-touch'));
  assert.ok(!html.includes('role="tooltip"'));
  assert.ok(!html.includes('relative inline-flex'));
  assert.ok(render(h(VxIconButton, { 'aria-label': 'Edit client', icon: 'I', size: 'sm', tooltip: false })).includes('h-7 w-7'));
  assert.ok(render(h(VxIconButton, { 'aria-label': 'Edit client', icon: 'I', size: 'lg', tooltip: false })).includes('h-10 w-10'));
});

test('VxIconButton wraps in a tooltip showing the aria-label', () => {
  const html = render(h(VxIconButton, { 'aria-label': 'Edit client', icon: 'I', tooltipOpen: true }));
  assert.match(html, /role="tooltip"[^>]*>Edit client</);
});

test('VxIconButton throws for empty or generic labels outside production', () => {
  assert.throws(() => render(h(VxIconButton, { 'aria-label': 'Close', icon: 'I' })), /\[vx\] label/);
  assert.throws(() => render(h(VxIconButton, { 'aria-label': '', icon: 'I' })), /\[vx\] label/);
});

test('button sources have no dark: variants, template-built vx classes or opacity suffixes', () => {
  const sources = ['VxButton.tsx', 'VxIconButton.tsx', 'VxTooltip.tsx'].map(source);
  const src = sources.join('\n');
  assert.ok(!src.includes('dark:'));
  assert.ok(!/vx-[a-z0-9-]+\/\d+/.test(src));
  assert.ok(!/(bg|text|border)-vx-\$\{/.test(src));
  assert.ok(source('VxIconButton.tsx').includes("'aria-label': string"));
  assert.ok(source('VxIconButton.tsx').includes('assertSpecificLabel'));
});
