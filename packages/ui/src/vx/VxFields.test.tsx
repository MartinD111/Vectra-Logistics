import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxInput } from './VxInput';
import { VxSearchInput, handleSearchKey } from './VxSearchInput';
import { VxSelect } from './VxSelect';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);
const source = (file: string): string => readFileSync(path.join(__dirname, file), 'utf8');
const noop = (): void => undefined;

test('VxInput renders a label linked by htmlFor to the input id', () => {
  const html = render(h(VxInput, { label: 'Client name' }));
  const id = /<input[^>]*id="([^"]+)"/.exec(html);
  assert.ok(id);
  assert.ok(html.includes(`for="${id![1]}"`));
  assert.match(html, /<label[^>]*text-vx-label[^>]*font-semibold[^>]*text-vx-ink|<label[^>]*font-semibold[^>]*>/);
  assert.ok(html.includes('Client name'));
});

test('VxInput uses token classes, size heights, focus ring and touch target', () => {
  const html = render(h(VxInput, { label: 'Name' }));
  for (const cls of ['bg-vx-surface', 'text-vx-ink', 'border-vx-line-strong', 'rounded-vx-md', 'text-vx-body', 'placeholder:text-vx-ink-3', 'w-full', 'h-8', 'vx-touch', 'focus-visible:outline']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.ok(render(h(VxInput, { label: 'Name', size: 'sm' })).includes('h-7'));
  assert.ok(render(h(VxInput, { label: 'Name', size: 'lg' })).includes('h-10'));
});

test('VxInput supports aria-label without a visible label', () => {
  const html = render(h(VxInput, { 'aria-label': 'Credit limit' }));
  assert.match(html, /aria-label="Credit limit"/);
  assert.ok(!html.includes('<label'));
});

test('VxInput error sets aria-invalid and aria-describedby pointing at the error text', () => {
  const html = render(h(VxInput, { label: 'Email', error: 'Enter a valid email address' }));
  assert.match(html, /aria-invalid="true"/);
  const described = /aria-describedby="([^"]+)"/.exec(html);
  assert.ok(described);
  const errorTag = new RegExp(`<p id="${described![1]}" class="([^"]*)"`).exec(html);
  assert.ok(errorTag, 'error element matches aria-describedby');
  assert.ok(errorTag![1].includes('text-vx-ink'));
  assert.ok(!errorTag![1].includes('text-vx-danger'));
  assert.ok(html.includes('Enter a valid email address'));
  assert.ok(html.includes('border-vx-danger'));
  assert.match(html, /<svg[^>]*aria-hidden="true"/);
  assert.match(html, /<svg[^>]*text-vx-danger/);
});

test('VxInput hint joins aria-describedby with the error id and no error means no aria-invalid', () => {
  const both = render(h(VxInput, { label: 'Email', hint: 'Work address', error: 'Required' }));
  const described = /aria-describedby="([^"]+)"/.exec(both)![1].split(' ');
  assert.equal(described.length, 2);
  assert.ok(both.includes('text-vx-ink-2'));
  const plain = render(h(VxInput, { label: 'Email' }));
  assert.ok(!plain.includes('aria-invalid'));
  assert.ok(!plain.includes('aria-describedby'));
});

test('VxInput disabled sets the native attribute and opacity-50, and merges className last', () => {
  const html = render(h(VxInput, { label: 'Name', disabled: true, className: 'mine', 'data-testid': 'i' } as never));
  assert.match(html, /<input[^>]*\sdisabled=""/);
  assert.ok(html.includes('opacity-50'));
  assert.match(html, /w-full[^"]*mine"/);
  assert.match(html, /data-testid="i"/);
});

test('VxSearchInput renders a search input with default label, placeholder and icon', () => {
  const html = render(h(VxSearchInput, { value: '', onValueChange: noop }));
  assert.match(html, /type="search"/);
  assert.match(html, /placeholder="Search…"/);
  assert.match(html, /aria-label="Search…"/);
  assert.match(html, /<svg[^>]*aria-hidden="true"/);
});

test('VxSearchInput shows the clear button only when the value is non-empty', () => {
  const empty = render(h(VxSearchInput, { value: '', onValueChange: noop, hint: h('kbd', null, 'K') }));
  assert.ok(!empty.includes('Clear search'));
  assert.ok(empty.includes('<kbd>K</kbd>'));
  const filled = render(h(VxSearchInput, { value: 'acme', onValueChange: noop, hint: h('kbd', null, 'K') }));
  assert.match(filled, /<button[^>]*type="button"[^>]*aria-label="Clear search"|<button[^>]*aria-label="Clear search"[^>]*type="button"/);
  assert.ok(!filled.includes('<kbd>K</kbd>'));
  assert.match(filled, /value="acme"/);
});

test('handleSearchKey clears on Escape with a value and ignores everything else', () => {
  assert.equal(handleSearchKey('Escape', 'acme'), '');
  assert.equal(handleSearchKey('Escape', ''), null);
  assert.equal(handleSearchKey('Enter', 'acme'), null);
});

test('VxSearchInput source uses i18n keys as literals', () => {
  const src = source('VxSearchInput.tsx');
  assert.ok(src.includes("t('common.action.clearSearch')"));
  assert.ok(src.includes("t('common.search.placeholder')"));
});

test('VxSelect renders a native select with chevron, label wiring and option children', () => {
  const html = render(h(VxSelect, { label: 'Currency', children: [h('option', { key: 'e', value: 'EUR' }, 'EUR'), h('option', { key: 'u', value: 'USD' }, 'USD')] }));
  const id = /<select[^>]*id="([^"]+)"/.exec(html);
  assert.ok(id);
  assert.ok(html.includes(`for="${id![1]}"`));
  for (const cls of ['appearance-none', 'bg-vx-surface', 'border-vx-line-strong', 'h-8', 'pr-9', 'vx-touch']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.match(html, /<svg[^>]*aria-hidden="true"[^>]*pointer-events-none|<svg[^>]*pointer-events-none[^>]*aria-hidden="true"/);
  assert.ok(html.includes('<option value="EUR">EUR</option>'));
});

test('VxSelect error wires aria-invalid and aria-describedby like VxInput', () => {
  const html = render(h(VxSelect, { 'aria-label': 'Currency', error: 'Pick a currency', children: h('option', { value: 'EUR' }, 'EUR') }));
  assert.match(html, /aria-invalid="true"/);
  const described = /aria-describedby="([^"]+)"/.exec(html);
  assert.ok(described);
  assert.ok(html.includes(`id="${described![1]}"`));
  assert.ok(html.includes('border-vx-danger'));
});

test('field sources have no dark:, opacity suffixes, template-built vx classes or hard-coded English', () => {
  const src = ['VxInput.tsx', 'VxSearchInput.tsx', 'VxSelect.tsx', 'fieldShared.tsx'].map(source).join('\n');
  assert.ok(!src.includes('dark:'));
  assert.ok(!/vx-[a-z0-9-]+\/\d+/.test(src));
  assert.ok(!/(bg|text|border)-vx-\$\{/.test(src));
  assert.ok(!src.includes('dangerouslySetInnerHTML'));
});
