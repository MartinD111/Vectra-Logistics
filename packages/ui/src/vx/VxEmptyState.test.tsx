import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxEmptyState } from './VxEmptyState';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);
const source = (file: string): string => readFileSync(path.join(__dirname, file), 'utf8');

const empty = (props: Record<string, unknown> = {}): string =>
  render(
    h(VxEmptyState, {
      variant: 'empty',
      title: 'No loads match these filters',
      body: 'Clear the filters or create a load to get started.',
      ...props,
    } as never),
  );

test('empty renders the given title and body with root classes', () => {
  const html = empty();
  assert.ok(html.includes('No loads match these filters'));
  assert.ok(html.includes('Clear the filters or create a load to get started.'));
  for (const cls of ['flex flex-col items-center text-center py-12 gap-3', 'text-vx-heading font-semibold text-vx-ink', 'text-vx-body text-vx-ink-2']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.ok(!html.includes('role='));
});

test('empty icon is decorative and the action is rendered when given', () => {
  const html = empty({ action: h('button', null, 'Create load') });
  assert.match(html, /<svg[^>]*aria-hidden="true"/);
  assert.ok(html.includes('Create load'));
});

test('empty rejects generic titles and empty bodies outside production', () => {
  assert.throws(() => empty({ title: 'Nothing here' }), /\[vx\] label/);
  assert.throws(() => empty({ title: 'No data' }), /\[vx\] label/);
  assert.throws(() => empty({ body: '' }), /\[vx\] label/);
});

test('roadmap shows the badge and dictionary defaults', () => {
  const html = render(h(VxEmptyState, { variant: 'roadmap' }));
  assert.ok(html.includes('Roadmap'));
  assert.ok(html.includes('bg-vx-accent-soft'));
  assert.ok(html.includes('On the roadmap'));
  assert.ok(html.includes('This part of Vectra isn’t available yet. It’s planned for a later release.'));
  assert.ok(!html.includes('role="alert"'));
});

test('roadmap title and body are overridable', () => {
  const html = render(h(VxEmptyState, { variant: 'roadmap', title: 'Fleet maintenance', body: 'Planned for Q3.' }));
  assert.ok(html.includes('Fleet maintenance'));
  assert.ok(html.includes('Planned for Q3.'));
  assert.ok(!html.includes('On the roadmap'));
});

test('error is an alert with dictionary defaults and a retry action', () => {
  const html = render(h(VxEmptyState, { variant: 'error', onRetry: () => undefined }));
  assert.match(html, /role="alert"/);
  assert.ok(html.includes('Something went wrong'));
  assert.ok(html.includes('We couldn’t load this. Check your connection and try again.'));
  assert.ok(html.includes('Try again'));
  assert.ok(html.includes('<button'));
});

test('error without onRetry has no retry button and an explicit action replaces it', () => {
  assert.ok(!render(h(VxEmptyState, { variant: 'error' })).includes('Try again'));
  const html = render(h(VxEmptyState, { variant: 'error', onRetry: () => undefined, action: h('a', { href: '/x' }, 'Go back') }));
  assert.ok(html.includes('Go back'));
  assert.ok(!html.includes('Try again'));
});

test('headingAs lets callers emit h2 directly below a page h1 without skipping levels', () => {
  const html = empty({ headingAs: 'h2' });
  assert.match(html, /<h2[^>]*>No loads match these filters<\/h2>/);
  assert.doesNotMatch(html, /<h3/);
});

test('source has no legacy classes, dark: variants or unsafe HTML and no Error prop', () => {
  const text = source('VxEmptyState.tsx');
  for (const bad of ['saas-card', 'dark:', 'dangerouslySetInnerHTML', ': Error']) assert.ok(!text.includes(bad), bad);
});
