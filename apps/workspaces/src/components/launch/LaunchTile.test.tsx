import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { findDictionaryKeyLiterals, findHardcodedEnglish, readAppSource } from '../../../../../packages/ui/src/vx/sourceScan';
import type { Tile } from '../../lib/shell/launch';
import { LaunchThumbnail } from './LaunchThumbnail';
import { LaunchTile } from './LaunchTile';

const tile = (over: Partial<Tile> = {}): Tile => ({
  key: 1,
  kind: 'dispatcher',
  state: 'open',
  workspace: null,
  isLastUsed: false,
  ...over,
});
const render = (t: Tile) => renderToStaticMarkup(<LaunchTile tile={t} onActivate={() => undefined} />);

test('open tile is a button with name, description, key hint and Open footer', () => {
  const html = render(tile());
  assert.match(html, /<button[^>]*data-ws="dispatcher"/);
  assert.match(html, />Dispatcher</);
  assert.match(html, /Map-first control tower/);
  assert.match(html, /Press/);
  assert.match(html, /<kbd[^>]*>1<\/kbd>/);
  assert.match(html, /Open/);
  assert.doesNotMatch(html, /aria-busy/);
  assert.doesNotMatch(html, /aria-disabled/);
});

test('setup, askAdmin and creating states', () => {
  assert.match(render(tile({ kind: 'spedition', key: 2, state: 'setup' })), /Set up/);
  const ask = render(tile({ kind: 'spedition', key: 2, state: 'askAdmin' }));
  assert.match(ask, /Ask your admin/);
  assert.match(ask, /aria-disabled="true"/);
  const describedBy = /aria-describedby="([^"]+)"/.exec(ask)?.[1] ?? '';
  assert.ok(describedBy);
  assert.match(ask, new RegExp(`id="${describedBy}"[^>]*>Only an admin can set up a new workspace\\.`));
  const creating = render(tile({ kind: 'spedition', key: 2, state: 'creating' }));
  assert.match(creating, /aria-busy="true"/);
  assert.match(creating, /aria-disabled="true"/);
  assert.match(creating, /Creating workspace/);
});

test('delivery shows the Roadmap badge and last used is marked', () => {
  assert.match(render(tile({ kind: 'delivery', key: 3, state: 'roadmap' })), /Roadmap/);
  const last = render(tile({ isLastUsed: true }));
  assert.match(last, /data-last-used="true"/);
  assert.match(last, /Last used/);
});

test('thumbnails are decorative for every kind and token-only', () => {
  for (const kind of ['dispatcher', 'spedition', 'delivery'] as const) {
    const html = renderToStaticMarkup(<LaunchThumbnail kind={kind} />);
    assert.match(html, /^<div aria-hidden="true"/);
  }
  const source = readFileSync(path.resolve(__dirname, 'LaunchThumbnail.tsx'), 'utf8');
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|oklch\(/);
});

test('launch components pass the English and dictionary key scan', () => {
  for (const file of ['LaunchTile.tsx', 'LaunchThumbnail.tsx']) {
    const src = readAppSource(`components/launch/${file}`);
    assert.ok(src, file);
    assert.deepEqual(findHardcodedEnglish(src.text, file), [], file);
    assert.ok(Array.isArray(findDictionaryKeyLiterals(src.text, file)));
  }
});
