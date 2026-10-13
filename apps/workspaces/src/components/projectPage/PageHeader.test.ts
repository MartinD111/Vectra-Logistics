import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Module from 'node:module';
import { readFileSync } from 'node:fs';

type Element = { type: unknown; props: Record<string, unknown> };
function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element;
  return [node, ...elements(node.props.children)];
}

test('header actions are named, touch-sized, and the direct editing panels have no viewport backdrop', () => {
  const hooks = React as unknown as Record<string, unknown>;
  const saved = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  hooks.useState = (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}];
  hooks.useRef = (current: unknown) => ({ current });
  hooks.useEffect = () => {};
  loader._load = (name, parent, main) => {
    if (name === 'lucide-react') return new Proxy({}, { get: () => () => null });
    if (name === '@/lib/projectPage/blocks') return { parseHeaderSettings: () => ({ cover_position: 50, full_width: false }) };
    return original(name, parent, main);
  };
  try {
    delete require.cache[require.resolve('./PageHeader')];
    const { PageHeader } = require('./PageHeader');
    const tree = elements(PageHeader({
      page: { id: 'page', title: 'Page', icon: '📋', cover_image_url: 'gradient:aurora', header_settings: {}, company_id: 'company', project_id: 'project' },
      onUpdate() {},
    }));
    const controls = tree.filter((node) => typeof node.props['aria-label'] === 'string' || typeof node.props.label === 'string');
    for (const label of ['Change page icon', 'Change cover', 'Remove cover', 'Page layout settings']) {
      const control = controls.find((node) => node.props['aria-label'] === label || node.props.label === label);
      assert.ok(control, `${label} is named`);
    }
    assert.equal(tree.some((node) => String(node.props.className).includes('fixed inset-0')), false);
    const source = readFileSync(require.resolve('./PageHeader'), 'utf8');
    assert.match(source, /min-h-\[44px\]/, 'header actions are touch sized');
  } finally {
    loader._load = original;
    Object.assign(hooks, saved);
  }
});
