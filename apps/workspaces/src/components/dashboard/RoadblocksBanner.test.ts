import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { RoadblockItem } from './RoadblocksBanner';

type ElementNode = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
type BannerProps = {
  items: RoadblockItem[];
  summaryState: 'loading' | 'error' | 'success';
  onRefresh: () => void;
  onApprove?: (id: string) => void;
  onRetry?: (id: string) => void;
  onResolve?: (id: string) => void;
};

function nodes(tree: unknown): ElementNode[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as ElementNode;
  return [node, ...nodes(node.props.children)];
}

function textContent(tree: unknown): string {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree);
  if (Array.isArray(tree)) return tree.map(textContent).join('');
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return '';
  return textContent((tree as ElementNode).props.children);
}

function setup(props: BannerProps) {
  const hooks = React as unknown as Record<string, (...args: never[]) => unknown>;
  const originalUseState = hooks.useState;
  const slots: unknown[] = [];
  let cursor = 0;
  hooks.useState = ((initial: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return [slots[index], (next: unknown) => {
      slots[index] = typeof next === 'function'
        ? (next as (previous: unknown) => unknown)(slots[index])
        : next;
    }];
  }) as (...args: never[]) => unknown;

  const { RoadblocksBanner } = require('./RoadblocksBanner') as typeof import('./RoadblocksBanner');
  return {
    render() {
      cursor = 0;
      return RoadblocksBanner(props);
    },
    buttons() {
      return nodes(this.render()).filter(node => node.type === 'button');
    },
    restore() {
      hooks.useState = originalUseState;
    },
  };
}

function clickButton(button: ElementNode) {
  const onClick = button.props.onClick;
  assert.equal(typeof onClick, 'function');
  (onClick as () => void)();
}

test('loading remains neutral until the dashboard summary arrives', () => {
  const s = setup({ items: [], summaryState: 'loading', onRefresh() {} });
  try {
    const markup = renderToStaticMarkup(s.render());
    assert.match(markup, /role="status"/);
    assert.match(markup, /Checking for blockers and pending approvals/);
    assert.doesNotMatch(markup, /All clear|emerald|text-green/);
  } finally {
    s.restore();
  }
});

test('summary error is unavailable and its Retry action requests a refresh', () => {
  let refreshCount = 0;
  const s = setup({ items: [], summaryState: 'error', onRefresh: () => { refreshCount++; } });
  try {
    const markup = renderToStaticMarkup(s.render());
    assert.match(markup, /role="alert"/);
    assert.match(markup, /Action items couldn’t be loaded/);
    assert.doesNotMatch(markup, /All clear|emerald|text-green/);
    const retry = s.buttons().find(button => textContent(button).trim() === 'Retry');
    assert.ok(retry, 'summary retry button is rendered');
    clickButton(retry);
    assert.equal(refreshCount, 1);
  } finally {
    s.restore();
  }
});

test('successful empty summary is the only state that reports all clear', () => {
  const s = setup({ items: [], summaryState: 'success', onRefresh() {} });
  try {
    const markup = renderToStaticMarkup(s.render());
    assert.match(markup, /All clear — no blockers or pending approvals/);
    assert.match(markup, /emerald/);
  } finally {
    s.restore();
  }
});

test('successful populated summary preserves roadblock actions', () => {
  const actions: string[] = [];
  const s = setup({
    summaryState: 'success',
    onRefresh() {},
    items: [
      { id: 'approval-1', title: 'Awaiting sign-off', description: 'Approval is required', status: 'awaiting_approval' },
      { id: 'failed-1', title: 'Failed run', description: 'The run failed', status: 'failed' },
      { id: 'metric-1', title: 'Missing metric', description: 'Provide the missing value', qualityStatus: 'missing' },
    ],
    onApprove: id => { actions.push(`approve:${id}`); },
    onRetry: id => { actions.push(`retry:${id}`); },
    onResolve: id => { actions.push(`resolve:${id}`); },
  });
  try {
    const markup = renderToStaticMarkup(s.render());
    assert.match(markup, /Awaiting sign-off/);
    assert.match(markup, /Failed run/);
    assert.match(markup, /Missing metric/);

    clickButton(s.buttons().find(button => textContent(button).includes('Approve Run'))!);
    clickButton(s.buttons().find(button => textContent(button).includes('Retry Run'))!);
    assert.ok(s.buttons().some(button => textContent(button).includes('Confirm Retry')));
    clickButton(s.buttons().find(button => textContent(button).includes('Confirm Retry'))!);
    clickButton(s.buttons().find(button => textContent(button).includes('Resolve Issue'))!);

    assert.deepEqual(actions, ['approve:approval-1', 'retry:failed-1', 'resolve:metric-1']);
  } finally {
    s.restore();
  }
});
