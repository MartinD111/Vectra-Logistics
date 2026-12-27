import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { formatDate, formatNumber, translate, translatePlural, type VxLocale } from '../../../../../packages/ui/src/i18n/translate';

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
  const workflow = { id: 'workflow', tenant_id: 'company', name: 'Synthetic', status: 'active', graph: { nodes: [{ id: 'p', kind: 'action.program.run', config: { program_id: 'program' } }] } };
  let starts = 0, evaluations = 0, completions = 0, failCompletion = true, blockEvaluation = false;
  let release: ((value: unknown) => void) | undefined;
  const detail = { run: { id: 'run', idempotency_key: '', status: 'running' }, execution: { program_id: 'program', input_snapshot_id: 'input', result_snapshot_id: null } };
  const keys: string[] = [];
  let loseStart = false, committed = false, changes = 0, missingResult = false;
  const finished = () => ({ run: { ...detail.run, status: 'succeeded' }, execution: { ...detail.execution, result_snapshot_id: 'final' } });
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return {
      useT: () => ({
        locale: 'sl' as VxLocale,
        t: (key: string, vars?: Record<string, string | number>) => translate(key as never, vars, 'sl'),
        tn: (key: string, count: number, vars?: Record<string, string | number>) => translatePlural(key as never, count, vars, 'sl'),
        formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => formatDate(value, 'sl', options),
        formatNumber: (value: number, options?: Intl.NumberFormatOptions) => formatNumber(value, 'sl', options),
      }),
    };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { company_id: 'company', id: 'user' } }) };
    if (name === '@/lib/automations/programRunRequests') return require('../../lib/automations/programRunRequests');
    if (name === 'next/navigation') return { useParams: () => ({ slug: 'tenant' }) };
    if (name === 'next/link') return { __esModule: true, default: 'a' };
    if (name === '@/lib/api/client') return { apiFetch: async (url: string) => {
      if (url.endsWith('/snapshots/final')) {
        if (missingResult) throw new Error('Temporary read failure');
        return { snapshot: { definition: { blocks: [{ id: 'rawInput' }, { id: 'sum' }] },
          results: { outputOf: { sum: [{ total: 3700 }], rawInput: [{ weight: 1500 }] } } } };
      }
      return { snapshots: [{ id: 'input', label: 'Inputs', status: 'draft', created_at: '2026-10-24' }] };
    } };
    if (name === '@/lib/api/workflows.api') return { workflowsApi: {
      history: async () => [], startProgram: async (_id: string, _source: string, key: string) => {
        starts++; keys.push(key); detail.run.idempotency_key = key;
        if (loseStart) throw new Error('Lost start response');
        return committed ? finished() : detail;
      }, programExecution: async () => committed ? finished() : detail,
      completeProgram: async () => { completions++; if (failCompletion) throw new Error('Lost HTTP response'); return finished(); },
    } };
    if (name === '@/lib/automations/programExecution') return { evaluateProgramExecution: async () => {
      evaluations++; if (blockEvaluation) return new Promise(resolve => { release = resolve; });
      return { outputOf: {}, vars: {} };
    } };
    return original(name, parent, main);
  };
  try {
    const { ProgramRunPanel } = require('./ProgramRunPanel');
    const render = () => { index = 0; return nodes(ProgramRunPanel({ workflow, onChanged: async () => { changes++; }, onClose: () => {} })); };
    let tree = render(); await flush(); tree = render();
    assert.equal(starts, 0); assert.equal(evaluations, 0);
    tree.find(node => node.type === 'select')!.props.onChange({ target: { value: 'input' } });
    tree = render(); tree.find(node => node.type === 'button' && node.props.children === 'Zaženi')!.props.onClick();
    await flush(); tree = render();
    assert.equal(starts, 1); assert.equal(completions, 1);
    assert.ok(tree.some(node => node.props.role === 'alert'));
    const duplicate = tree.find(node => node.props.children === 'Preveri in nadaljuj zagon')!;
    assert.equal(duplicate.props.disabled, true);
    duplicate.props.onClick();
    assert.equal(starts, 1);
    failCompletion = false;
    workflow.status = 'paused';
    tree.find(node => node.type === 'button' && node.props.children === 'Nadaljuj izvedbo')!.props.onClick();
    await flush(); tree = render();
    assert.equal(starts, 1); assert.equal(completions, 2);
    assert.deepEqual(JSON.parse(tree.find(node => node.type === 'pre')!.props.children), [{ total: 3700 }]);
    assert.equal(tree.find(node => node.props.children === 'Zaženi')!.props.disabled, true);
    tree.find(node => node.props.children === 'Zaženi')!.props.onClick();
    assert.equal(starts, 1);
    workflow.status = 'active';
    loseStart = true;
    render().find(node => node.props.children === 'Zaženi')!.props.onClick();
    await flush(); tree = render();
    assert.equal(starts, 2);
    assert.notEqual(keys[0], keys[1]);
    // Reselecting the same input cannot discard an unacknowledged request.
    tree.find(node => node.type === 'select')!.props.onChange({ target: { value: '' } });
    render().find(node => node.type === 'select')!.props.onChange({ target: { value: 'input' } });
    loseStart = false; committed = true; missingResult = true;
    render().find(node => node.props.children === 'Preveri in nadaljuj zagon')!.props.onClick();
    await flush(); tree = render();
    assert.equal(keys[1], keys[2]); assert.equal(completions, 2); assert.equal(evaluations, 2);
    assert.equal(changes, 2);
    assert.equal(tree.find(node => node.props.children === 'Zaženi')!.props.disabled, true);
    missingResult = false;
    tree.find(node => node.props.children === 'Ponovno naloži rezultat')!.props.onClick();
    await flush(); tree = render();
    assert.equal(starts, 3); assert.equal(completions, 2); assert.equal(evaluations, 2);
    assert.deepEqual(JSON.parse(tree.find(node => node.type === 'pre')!.props.children), [{ total: 3700 }]);
    committed = false;
    blockEvaluation = true;
    tree.find(node => node.type === 'button' && node.props.children === 'Zaženi')!.props.onClick();
    await flush(); assert.ok(release); assert.notEqual(keys[2], keys[3]);
    effects.forEach(effect => effect?.cleanup?.()); unmounted = true;
    release!({ outputOf: {}, vars: {} }); await flush();
    assert.equal(completions, 2); assert.equal(lateUpdates, 0);
  } finally { loader._load = original; Object.assign(hooks, previous); }
});

test('program panel follows active locale and renders grammatically accurate Slovenian and English row counts', async () => {
  const cases: Array<{ locale: VxLocale; rows: number; expected: string }> = [
    { locale: 'sl', rows: 0, expected: '0 vrstic' },
    { locale: 'sl', rows: 1, expected: '1 vrstico' },
    { locale: 'sl', rows: 2, expected: '2 vrstici' },
    { locale: 'sl', rows: 3, expected: '3 vrstice' },
    { locale: 'sl', rows: 4, expected: '4 vrstice' },
    { locale: 'sl', rows: 5, expected: '5 vrstic' },
    { locale: 'en', rows: 0, expected: '0 rows' },
    { locale: 'en', rows: 1, expected: '1 row' },
    { locale: 'en', rows: 3, expected: '3 rows' },
  ];

  for (const item of cases) {
    const hooks = React as unknown as Record<string, any>;
    const previous = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
    const state: any[] = [], effects: { deps: unknown[]; cleanup?: () => void }[] = [];
    let index = 0;
    hooks.useState = (initial: unknown) => {
      const slot = index++; if (!(slot in state)) state[slot] = initial;
      return [state[slot], (value: unknown) => { state[slot] = typeof value === 'function' ? value(state[slot]) : value; }];
    };
    hooks.useRef = (initial: unknown) => { const slot = index++; return state[slot] ?? (state[slot] = { current: initial }); };
    hooks.useEffect = (effect: () => (() => void) | void, deps: unknown[]) => {
      const slot = index++, old = effects[slot];
      if (!old || deps.some((value, i) => old.deps[i] !== value)) { old?.cleanup?.(); effects[slot] = { deps, cleanup: effect() || undefined }; }
    };
    const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown }, original = loader._load;
    const workflow = { id: 'wf-i18n', tenant_id: 'company', name: 'Test WF', status: 'active', graph: { nodes: [{ id: 'p', kind: 'action.program.run', config: { program_id: 'prog' } }] } };
    const sampleRows = Array.from({ length: item.rows }, (_, i) => ({ idx: i }));
    loader._load = (name, parent, main) => {
      if (name === '@vectra/ui') return {
        useT: () => ({
          locale: item.locale,
          t: (key: string, vars?: Record<string, string | number>) => translate(key as never, vars, item.locale),
          tn: (key: string, count: number, vars?: Record<string, string | number>) => translatePlural(key as never, count, vars, item.locale),
          formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => formatDate(value, item.locale, options),
          formatNumber: (value: number, options?: Intl.NumberFormatOptions) => formatNumber(value, item.locale, options),
        }),
      };
      if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { company_id: 'company', id: 'user' } }) };
      if (name === '@/lib/automations/programRunRequests') return require('../../lib/automations/programRunRequests');
      if (name === 'next/navigation') return { useParams: () => ({ slug: 'tenant' }) };
      if (name === 'next/link') return { __esModule: true, default: 'a' };
      if (name === '@/lib/api/client') return {
        apiFetch: async (url: string) => {
          if (url.endsWith('/snapshots/final')) {
            return { snapshot: { definition: { blocks: [{ id: 'sum' }] }, results: { outputOf: { sum: sampleRows } } } };
          }
          return { snapshots: [{ id: 'input', label: 'Inputs', status: 'final', created_at: '2026-12-27T12:00:00Z' }] };
        },
      };
      if (name === '@/lib/api/workflows.api') return {
        workflowsApi: {
          history: async () => [{ id: 'run-1', trigger_type: 'program', status: 'succeeded', created_at: '2026-12-27T12:00:00Z' }],
          programExecution: async () => ({
            run: { id: 'run-1', idempotency_key: 'k', status: 'succeeded' },
            execution: { program_id: 'prog', input_snapshot_id: 'input', result_snapshot_id: 'final' },
          }),
          startProgram: async () => { throw new Error('unexpected'); },
          completeProgram: async () => { throw new Error('unexpected'); },
        },
      };
      if (name === '@/lib/automations/programExecution') return { evaluateProgramExecution: async () => ({ outputOf: {}, vars: {} }) };
      return original(name, parent, main);
    };
    try {
      delete require.cache[require.resolve('./ProgramRunPanel')];
      const { ProgramRunPanel } = require('./ProgramRunPanel');
      const render = () => { index = 0; return nodes(ProgramRunPanel({ workflow, onChanged: async () => {}, onClose: () => {} })); };
      let tree = render(); await flush(); tree = render();
      const historyBtn = tree.find(node => node.type === 'li') ? tree.find(node => node.type === 'button' && String(node.props.className).includes('w-full text-left')) : undefined;
      assert.ok(historyBtn, `history button rendered for ${item.locale}`);
      historyBtn.props.onClick();
      await flush(); tree = render();
      const summary = tree.find(node => node.type === 'p' && typeof node.props.children === 'string' && node.props.children.includes(item.expected));
      assert.ok(summary, `expected "${item.expected}" in summary for locale=${item.locale}, rows=${item.rows}`);
      const runBtnText = translate('automations.programPanel.run', undefined, item.locale);
      assert.ok(tree.some(node => node.type === 'button' && node.props.children === runBtnText), `expected localized run button "${runBtnText}"`);
    } finally {
      effects.forEach(effect => effect?.cleanup?.());
      delete require.cache[require.resolve('./ProgramRunPanel')];
      loader._load = original;
      Object.assign(hooks, previous);
    }
  }
});
