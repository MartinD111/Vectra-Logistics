import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import type { Block } from '../../lib/miniProgram/blocks';

interface Element { type: unknown; key: string | null; props: Record<string, any> }
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const element = tree as Element;
  return [element, ...nodes(element.props.children)];
}

test('page navigation keeps input subtrees mounted, supports keyboard navigation and conditional page fallback', () => {
  const hooks = React as unknown as Record<string, any>;
  const saved = { useState: hooks.useState, useId: hooks.useId };
  let selected: string | null = null;
  hooks.useState = () => [selected, (next: string) => { selected = next; }];
  hooks.useId = () => 'fixture';
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  const vars = { showReports: true };
  loader._load = (name, parent, main) => {
    if (name === '@/lib/miniProgram/runtime') return { useRuntime: () => ({ state: { vars } }) };
    if (name === '@/lib/miniProgram/dataOperations') return require('../../lib/miniProgram/dataOperations');
    return original(name, parent, main);
  };
  const blocks: Block[] = [
    { id: 'input-page', kind: 'page', label: 'Inputs' },
    { id: 'file', kind: 'file-input', label: 'Excel', accept: ['xlsx'], multiple: false, headerAutoDetect: false },
    { id: 'reports-page', kind: 'page', label: 'Reports', when: { variable: 'showReports' } },
    { id: 'table', kind: 'table', columns: [], emptyText: 'Empty' },
  ];
  let changes = 0, focused = '';
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: (id: string) => ({ focus: () => { focused = id; } }) } });
  try {
    const { ProgramPages } = require('./ProgramPages');
    const render = () => nodes(ProgramPages({ blocks, renderBlock: (block: Block) => React.createElement('input-fixture', { key: block.id, id: block.id }), onPageChange: () => { changes++; } }));
    let tree = render();
    const renderedIds = () => tree.filter(n => n.type === 'input-fixture').map(n => n.props.id);
    assert.deepEqual(renderedIds(), ['file', 'table']);
    assert.equal(tree.find(n => n.props.role === 'tabpanel' && n.props.id.includes('input-page'))!.props.hidden, false);
    tree.find(n => n.props.role === 'tab' && n.props.children === 'Inputs')!.props.onKeyDown({ key: 'ArrowRight', preventDefault() {} });
    tree = render();
    assert.equal(focused, 'fixture-tab-reports-page');
    assert.equal(changes, 1);
    assert.deepEqual(renderedIds(), ['file', 'table']);
    assert.equal(tree.find(n => n.props.role === 'tabpanel' && n.props.id.includes('input-page'))!.props.hidden, true);
    assert.equal(tree.find(n => n.props.role === 'tabpanel' && n.props.id.includes('reports-page'))!.props.hidden, false);
    vars.showReports = false; tree = render();
    assert.equal(tree.filter(n => n.props.role === 'tab').length, 1);
    assert.equal(tree.find(n => n.props.role === 'tabpanel' && n.props.id.includes('input-page'))!.props.hidden, false);
    assert.deepEqual(renderedIds(), ['file', 'table']);
  } finally {
    loader._load = original; Object.assign(hooks, saved);
    if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else Reflect.deleteProperty(globalThis, 'document');
  }
});
