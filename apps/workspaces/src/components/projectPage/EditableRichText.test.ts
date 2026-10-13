import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Module from 'node:module';

type Element = { type: unknown; props: Record<string, any> };
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element;
  return [node, ...nodes(node.props.children)];
}

test('typing commit does not dismiss an open command menu; close resumes commit and unmount still flushes', () => {
  const hooks = React as unknown as Record<string, any>;
  const saved = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect, useCallback: hooks.useCallback };
  const values: any[] = [], setters: ((next: any) => void)[] = [], refs: any[] = [];
  const effects: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0, timer = 0;
  const timers = new Map<number, () => void>();
  const oldSet = globalThis.setTimeout, oldClear = globalThis.clearTimeout;
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  const SlashMenuPanel = () => null;
  globalThis.document = { createElement: () => ({ innerHTML: '', textContent: '' }) } as unknown as Document;
  const textNode = { textContent: '/heading' };
  globalThis.window = { getSelection: () => ({ rangeCount: 1, isCollapsed: true, getRangeAt: () => ({ startContainer: textNode, startOffset: 8 }) }) } as unknown as Window & typeof globalThis;
  globalThis.setTimeout = ((callback: () => void) => { timers.set(++timer, callback); return timer; }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => { timers.delete(id); }) as unknown as typeof clearTimeout;
  hooks.useState = (initial: any) => {
    const slot = cursor++;
    if (!(slot in values)) values[slot] = typeof initial === 'function' ? initial() : initial;
    const set = (next: any) => { values[slot] = typeof next === 'function' ? next(values[slot]) : next; };
    setters.push(set);
    return [values[slot], set];
  };
  hooks.useRef = (initial: any) => { const slot = cursor++; if (!(slot in values)) values[slot] = { current: initial }; refs.push(values[slot]); return values[slot]; };
  hooks.useCallback = (fn: unknown) => fn;
  hooks.useEffect = (fn: () => (() => void) | void, deps?: unknown[]) => {
    const slot = cursor++, previous = effects[slot];
    if (!previous || !deps || deps.some((value, i) => value !== previous.deps?.[i])) {
      previous?.cleanup?.(); effects[slot] = { deps, cleanup: fn() || undefined };
    }
  };
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown }, oldLoad = loader._load;
  loader._load = (name, parent, main) => {
    if (name === 'dompurify') return { sanitize: (html: string) => html };
    if (name === '@/lib/projectPage/slashMenu') return { filterSlashMenuItems: () => [] };
    if (name === '@/lib/projectPage/mentionMenu') return { buildMentionItems: async () => [] };
    if (name === './SlashMenu') return { SlashMenuPanel };
    if (name === './MentionMenu') return { MentionMenuPanel: () => null };
    return oldLoad(name, parent, main);
  };
  try {
    delete require.cache[require.resolve('./EditableRichText')];
    const { EditableRichText } = require('./EditableRichText');
    const commits: string[] = [];
    const render = () => { cursor = 0; setters.length = 0; refs.length = 0; return nodes(EditableRichText({ html: '', onChange: (html: string) => commits.push(html), slashItems: [], onSlashSelect() {} })); };
    const editor = () => render().find(node => node.props.contentEditable)!;
    editor(); refs[0].current = { innerHTML: '<p>/heading</p>', textContent: '/heading' };
    setters[0]({ node: textNode, offset: 0, position: {} }); // Slash menu open.
    editor().props.onInput({ nativeEvent: { isComposing: false } });
    [...timers.values()].forEach(fn => fn()); timers.clear();
    assert.deepEqual(commits, []);
    let prevented = false;
    editor().props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: true }, preventDefault() { prevented = true; } });
    assert.equal(prevented, false, 'IME confirmation stays native');
    editor().props.onKeyDown({ key: 'Escape', nativeEvent: {}, preventDefault() {} });
    render(); [...timers.values()].forEach(fn => fn()); timers.clear();
    assert.deepEqual(commits, ['<p>/heading</p>']);
    editor().props.onCompositionStart();
    editor().props.onKeyDown({ key: '/', nativeEvent: { isComposing: false }, preventDefault() {} });
    editor().props.onInput({ nativeEvent: { isComposing: true } });
    assert.equal(nodes(render()).some(node => node.type === SlashMenuPanel), false, 'composition text never opens a slash command');
    editor().props.onCompositionEnd();
    setters[0]({ node: textNode, offset: 0, position: {} }); editor().props.onInput({ nativeEvent: { isComposing: false } });
    effects.forEach(effect => effect?.cleanup?.());
    assert.equal(commits.length, 2, 'unmount still flushes the latest draft');
  } finally {
    loader._load = oldLoad; Object.assign(hooks, saved);
    globalThis.setTimeout = oldSet; globalThis.clearTimeout = oldClear;
    globalThis.window = oldWindow;
    globalThis.document = oldDocument;
  }
});
