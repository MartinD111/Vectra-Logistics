import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyRuntimeState, evaluateAsync, ProgramEvaluationError } from './evaluate';
import type { Block } from './blocks';
import type { PluginBlockManifest } from './plugins/manifest';

const source = { id: 'input', kind: 'paste-input', label: 'Source' } as Block;
const code = { id: 'code', kind: 'code', code: 'row.total = row.quantity * 2' } as Block;
const state = () => ({ ...emptyRuntimeState(), inputs: { input: [{ quantity: 3 }] } });

test('custom code executes once before downstream blocks and preserves source rows', async () => {
  const calls: string[] = [];
  const input = state();
  const result = await evaluateAsync([source, code, { id: 'out', kind: 'transform', steps: [{ id: 'rename', op: 'rename', column: 'total', to: 'Total' }] } as Block], input, {
    runCode: async (_source, value) => { calls.push('code'); return { rows: value.rows.map((row) => ({ ...row, total: Number(row.quantity) * 2 })) }; },
  });
  assert.deepEqual(calls, ['code']);
  assert.deepEqual(result.final, [{ quantity: 3, Total: 6 }]);
  assert.deepEqual(input.inputs.input, [{ quantity: 3 }]);
});

test('execution waits for approval and executes the approved final step', async () => {
  let approve!: () => void;
  const gate = new Promise<void>((resolve) => { approve = resolve; });
  let executed = false;
  const execution = evaluateAsync([source, code], state(), {
    beforeBlock: async (block) => { if (block.id === 'code') await gate; },
    runCode: async () => { executed = true; return { rows: [{ approved: true }] }; },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(executed, false);
  approve();
  assert.deepEqual((await execution).final, [{ approved: true }]);
  assert.equal(executed, true);
});

test('failed custom code stops downstream work with step context', async () => {
  const completed: string[] = [];
  await assert.rejects(evaluateAsync([source, code, { id: 'out', kind: 'records' } as Block], state(), {
    runCode: async () => { throw new Error('Invalid amount'); },
    afterBlock: (block) => { completed.push(block.id); },
  }), (error: unknown) => error instanceof ProgramEvaluationError && error.blockId === 'code' && error.stepIndex === 1 && error.message === 'Invalid amount');
  assert.deepEqual(completed, ['input']);
});

test('cancelled execution cannot publish a late worker result', async () => {
  const controller = new AbortController();
  let publish = false;
  await assert.rejects(evaluateAsync([source, code], state(), {
    signal: controller.signal,
    runCode: async () => { controller.abort(); return { rows: [{ stale: true }] }; },
    afterBlock: (block) => { if (block.id === 'code') publish = true; },
  }), { name: 'AbortError' });
  assert.equal(publish, false);
});

test('missing plugins and invalid data dependencies fail visibly', async () => {
  await assert.rejects(evaluateAsync([{ id: 'plugin', kind: 'plugin', pluginId: 'missing', config: {} } as Block], state()), /not installed/);
  await assert.rejects(evaluateAsync([{ ...code, dataSource: { blockId: 'future' } } as Block, source], state()), /earlier block/);
  await assert.rejects(evaluateAsync([source, source], state()), /Duplicate block/);
});

test('plugin output and variables feed subsequent transforms', async () => {
  const plugin = { id: 'price', logic: { kind: 'transform', source: 'return result' } } as PluginBlockManifest;
  const result = await evaluateAsync([source, { id: 'plugin', kind: 'plugin', pluginId: 'price', version: '1.0.0', config: { currency: 'EUR' } }, code], state(), {
    getPlugin: () => plugin,
    runCode: async (_source, input) => input.config.currency
      ? { rows: [{ quantity: 5 }], vars: { currency: 'EUR' } }
      : { rows: [{ quantity: input.rows[0].quantity, currency: input.vars.currency }] },
  });
  assert.deepEqual(result.final, [{ quantity: 5, currency: 'EUR' }]);
});
