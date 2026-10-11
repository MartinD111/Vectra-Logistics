import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VxKbd } from './VxKbd';
import { VxAvatar, initialsFor } from './VxAvatar';
import { VxSkeleton } from './VxSkeleton';

const h = React.createElement;
const render = (el: React.ReactElement): string => renderToStaticMarkup(el);

test('VxKbd renders Ctrl on the server for Mod combos and never the command glyph', () => {
  const html = render(h(VxKbd, { keys: 'Mod+K' }));
  assert.ok(html.includes('Ctrl'));
  assert.ok(html.includes('>K<'));
  assert.ok(!html.includes('⌘'));
  assert.equal((html.match(/<kbd/g) ?? []).length, 2);
});

test('VxKbd parts carry the token classes', () => {
  const html = render(h(VxKbd, { keys: 'Mod+K' }));
  for (const cls of ['font-mono', 'text-vx-label', 'rounded-vx-sm', 'border', 'border-vx-line-strong', 'bg-vx-surface-2']) {
    assert.ok(html.includes(cls), cls);
  }
});

test('VxKbd renders non-Mod key names verbatim in a single kbd', () => {
  const html = render(h(VxKbd, { keys: 'Enter' }));
  assert.equal((html.match(/<kbd/g) ?? []).length, 1);
  assert.ok(html.includes('>Enter<'));
});

test('VxKbd reads navigator only after useEffect appears in the source', () => {
  const src = readFileSync(path.join(__dirname, 'VxKbd.tsx'), 'utf8');
  const effectAt = src.indexOf('useEffect(');
  const navAt = src.indexOf('navigator');
  assert.ok(effectAt >= 0, 'useEffect present');
  assert.ok(navAt > effectAt, 'navigator first used after useEffect(');
});

test('initialsFor uses first and last word and handles blanks', () => {
  assert.equal(initialsFor('Ana Berg'), 'AB');
  assert.equal(initialsFor('Ana'), 'A');
  assert.equal(initialsFor('Marko Kovač Novak'), 'MK');
  assert.equal(initialsFor('   '), '');
  assert.equal(initialsFor(''), '');
});

test('VxAvatar without src shows initials with an accessible name', () => {
  const html = render(h(VxAvatar, { name: 'Ana Berg' }));
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="Ana Berg"/);
  assert.ok(html.includes('>AB<'));
  assert.match(html, /h-8 w-8/);
  assert.match(html, /rounded-vx-full/);
  assert.match(html, /font-semibold/);
  assert.match(html, /text-vx-label/);
});

test('VxAvatar decorative hides initials from assistive tech', () => {
  const html = render(h(VxAvatar, { name: 'Ana Berg', decorative: true }));
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /role="img"/);
  assert.doesNotMatch(html, /aria-label=/);
});

test('VxAvatar with src renders an image whose alt is the name', () => {
  const html = render(h(VxAvatar, { name: 'Ana Berg', src: '/a.png' }));
  assert.match(html, /<img/);
  assert.match(html, /src="\/a\.png"/);
  assert.match(html, /alt="Ana Berg"/);
  assert.match(html, /loading="lazy"/);
});

test('VxAvatar decorative image has empty alt and aria-hidden', () => {
  const html = render(h(VxAvatar, { name: 'Ana Berg', src: '/a.png', decorative: true }));
  assert.match(html, /alt=""/);
  assert.match(html, /aria-hidden="true"/);
});

test('VxAvatar size maps to literal dimension classes', () => {
  assert.match(render(h(VxAvatar, { name: 'A B', size: 24 })), /h-6 w-6/);
  assert.match(render(h(VxAvatar, { name: 'A B', size: 40 })), /h-10 w-10/);
});

test('VxSkeleton is aria-hidden and shimmering with shape-specific radius', () => {
  const line = render(h(VxSkeleton, null));
  assert.match(line, /aria-hidden="true"/);
  assert.match(line, /animate-vx-shimmer/);
  assert.match(line, /rounded-vx-sm/);
  assert.match(render(h(VxSkeleton, { shape: 'circle' })), /rounded-vx-full/);
  assert.match(render(h(VxSkeleton, { shape: 'block' })), /rounded-vx-md/);
});

test('VxSkeleton numeric sizes become px and strings pass through', () => {
  assert.match(render(h(VxSkeleton, { width: 120, height: 8 })), /width:120px;height:8px/);
  assert.match(render(h(VxSkeleton, { width: '50%' })), /width:50%/);
});

test('VxSkeleton is silent by default and announces Loading only when asked', () => {
  assert.ok(!render(h(VxSkeleton, null)).includes('Loading'));
  const html = render(h(VxSkeleton, { announce: true }));
  assert.match(html, /<span class="sr-only">Loading…<\/span>/);
});

test('atom sources use no dark variants or hard-coded Loading text', () => {
  for (const file of ['VxKbd.tsx', 'VxAvatar.tsx', 'VxSkeleton.tsx']) {
    const src = readFileSync(path.join(__dirname, file), 'utf8');
    assert.ok(!src.includes('dark:'), file);
    assert.doesNotMatch(src, /-vx-[a-z0-9-]+\/\d/, file);
  }
});

test('VxKbd renders Alt as the non-Apple label on first paint', () => {
  const html = render(h(VxKbd, { keys: 'Alt+2' }));
  assert.match(html, />Alt</);
  assert.match(html, />2</);
  assert.doesNotMatch(html, /⌥/);
});
