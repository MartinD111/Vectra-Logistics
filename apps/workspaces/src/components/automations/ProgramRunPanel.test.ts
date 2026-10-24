import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';

interface Element { type: unknown; props: Record<string, any> }
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const value = tree as Element;
  return [value, ...nodes(value.props.children)];
}
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };

test('program panel is inert on open, recovers a lost completion response without another start and stops after unmount', async () => {
  const hooks = React as unknown as Record<string, any>;
  const previous = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  const state: any[] = [], effects: { deps: unknown[]; cleanup?: () => void }[] = [];
  let index = 0, unmounted = false, lateUpdates = 0;
  hooks.useState = (initial: unknown) => {
    const slot = index++; if (!(slot in state)) state[slot] = initial;
    return [state[slot], (value: unknown) => { if (unmounted) lateUpdates++; state[slot] = typeof value === 'function' ? value(state[slot]) : value; }];
  };
  hooks.useRef = (initial: unknown) => { const slot = index++; return state[slot] ?? (state[slot] = { current: initial }); };
  hooks.useEffect = (effect: () => (() => void) | void, deps: unknown[]) => {
    const slot = index++, old = effects[slot];
    if (!old || deps.some((value, i) => old.deps[i] !== value)) { old?.cleanup?.(); effects[slot] = { deps, cleanup: effect() || undefined }; }
  };
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown }, original = loader._load;
  const workflow = { id: 'workflow', name: 'Synthetic', status: 'active', graph: { nodes: [{ id: 'p', kind: 'action.program.run', config: { program_id: 'program' } }] } };
  let starts = 0, evaluations = 0, completions = 0, failCompletion = true, blockEvaluation = false;
  let release: ((value: unknown) => void) | undefined;
  const detail = { run: { id: 'run', status: 'running' }, execution: { input_snapshot_id: 'input', result_snapshot_id: null } };
  loader._load = (name, parent, main) => {
    if (name === 'next/navigation') return { useParams: () => ({ slug: 'tenant' }) };
    if (name === 'next/link') return { __esModule: true, default: 'a' };
    if (name === '@/lib/api/client') return { apiFetch: async () => ({ snapshots: [{ id: 'input', label: 'Inputs', status: 'draft', created_at: '2026-10-24' }] }) };
    if (name === '@/lib/api/workflows.api') return { workflowsApi: {
      history: async () => [], startProgram: async () => { starts++; return detail; }, programExecution: async () => detail,
      completeProgram: async () => { completions++; if (failCompletion) throw new Error('Lost HTTP response'); return { ...detail, run: { id: 'run', status: 'succeeded' } }; },
    } };
    if (name === '@/lib/automations/programExecution') return { evaluateProgramExecution: async () => {
      evaluations++; if (blockEvaluation) return new Promise(resolve => { release = resolve; });
      return { outputOf: {}, vars: {} };
    } };
    return original(name, parent, main);
  };
  try {
    const { ProgramRunPanel } = require('./ProgramRunPanel');
    const render = () => { index = 0; return nodes(ProgramRunPanel({ workflow, onChanged: async () => {}, onClose: () => {} })); };
    let tree = render(); await flush(); tree = render();
    assert.equal(starts, 0); assert.equal(evaluations, 0);
    tree.find(node => node.type === 'select')!.props.onChange({ target: { value: 'input' } });
    tree = render(); tree.find(node => node.type === 'button' && node.props.children === 'Zaženi')!.props.onClick();
    await flush(); tree = render();
    assert.equal(starts, 1); assert.equal(completions, 1);
    assert.ok(tree.some(node => node.props.role === 'alert'));
    failCompletion = false;
    tree.find(node => node.type === 'button' && node.props.children === 'Nadaljuj izvedbo')!.props.onClick();
    await flush(); tree = render();
    assert.equal(starts, 1); assert.equal(completions, 2);
    blockEvaluation = true;
    tree.find(node => node.type === 'button' && node.props.children === 'Zaženi')!.props.onClick();
    await flush(); assert.ok(release);
    effects.forEach(effect => effect?.cleanup?.()); unmounted = true;
    release!({ outputOf: {}, vars: {} }); await flush();
    assert.equal(completions, 2); assert.equal(lateUpdates, 0);
  } finally { loader._load = original; Object.assign(hooks, previous); }
});
