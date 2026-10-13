import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import IntakeChatBox from './IntakeChatBox';

// Minimal hook harness exercises the component's actual event callbacks without
// adding a browser/test-renderer dependency. Browser layout is not covered here.
test('file replacement/removal ignores late readers and parsing blocks submission', async () => {
  const hooks = React as unknown as Record<string, unknown>;
  const saved = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  const values: unknown[] = [];
  let cursor = 0;
  const cleanups: (() => void)[] = [];
  hooks.useState = (initial: unknown) => {
    const index = cursor++;
    if (!(index in values)) values[index] = initial;
    return [values[index], (value: unknown) => { values[index] = value; }];
  };
  hooks.useRef = (initial: unknown) => {
    const index = cursor++;
    if (!(index in values)) values[index] = { current: initial };
    return values[index];
  };
  hooks.useEffect = (effect: () => (() => void)) => {
    const index = cursor++;
    if (!(index in values)) { values[index] = true; cleanups.push(effect()); }
  };
  class Reader {
    static instances: Reader[] = [];
    onload?: (event: unknown) => Promise<void>;
    onerror?: () => void;
    aborted = false;
    constructor() { Reader.instances.push(this); }
    readAsArrayBuffer() {}
    abort() { this.aborted = true; }
    async finish(csv: string) {
      const bytes = new TextEncoder().encode(csv);
      await this.onload?.({ target: { result: bytes.buffer } });
    }
  }
  const originalReader = globalThis.FileReader;
  globalThis.FileReader = Reader as unknown as typeof FileReader;
  const submitted: unknown[][] = [];
  const render = () => {
    cursor = 0;
    return IntakeChatBox({ onAnalyze: (...args: unknown[]) => submitted.push(args) });
  };
  type Element = { type: unknown; props: Record<string, any> };
  const find = (node: unknown, predicate: (element: Element) => boolean): Element | undefined => {
    if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
    if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
    const element = node as Element;
    return predicate(element) ? element : find(element.props.children, predicate);
  };
  const select = (name: string) => {
    const tree = render();
    find(tree, e => e.type === 'input' && e.props.type === 'file')!.props.onChange({ target: { files: [{ name, size: 10 }] } });
  };
  try {
    select('old.csv');
    let tree = render();
    assert.equal(find(tree, e => e.type === 'button' && e.props.type === 'submit')!.props.disabled, true);
    find(tree, e => e.type === 'form')!.props.onSubmit({ preventDefault() {} });
    assert.equal(submitted.length, 0);
    select('new.CSV');
    assert.equal(Reader.instances[0].aborted, true);
    await Reader.instances[0].finish('Client\nOLD');
    await Reader.instances[1].finish('Client\nNEW');
    tree = render();
    find(tree, e => e.type === 'form')!.props.onSubmit({ preventDefault() {} });
    assert.equal((submitted[0][1] as { Client: string }[])[0].Client, 'NEW');
    assert.equal((submitted[0][2] as { name: string }).name, 'new.CSV');
    select('removed.csv');
    tree = render();
    find(tree, e => e.type === 'button' && e.props.children === 'Remove')!.props.onClick();
    await Reader.instances[2].finish('Client\nREMOVED');
    tree = render();
    assert.equal(find(tree, e => e.type === 'button' && e.props.type === 'submit')!.props.disabled, true);
    select('bad.pdf');
    tree = render();
    assert.equal(find(tree, e => e.type === 'button' && e.props.type === 'submit')!.props.disabled, true);
    assert.ok(find(tree, e => e.props.role === 'alert'));
  } finally {
    cleanups.forEach(cleanup => cleanup());
    Object.assign(hooks, saved);
    globalThis.FileReader = originalReader;
  }
});
