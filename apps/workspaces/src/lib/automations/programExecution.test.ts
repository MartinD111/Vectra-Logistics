import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ProgramExecutionDetail } from '../api/workflows.api';
import { emptyMiniProgram, type Block } from '../miniProgram/blocks';
import { emptyRuntimeState } from '../miniProgram/evaluate';
import { evaluateProgramExecution } from './programExecution';

const fixture = (): ProgramExecutionDetail => ({
  run: { id: 'run', workflow_id: 'workflow', workflow_version: 1, trigger_type: 'program', status: 'running',
    idempotency_key: 'key', correlation_id: 'correlation', event_id: 'event', attempts: 1,
    started_at: null, completed_at: null, failed_at: null, error_text: null, created_at: '2026-10-24' },
  execution: { run_id: 'run', program_id: 'program', input_snapshot_id: 'input', result_snapshot_id: null,
    definition: { ...emptyMiniProgram('Generic match'), blocks: [
      ...['left', 'right'].map(id => ({ id, kind: 'paste-input', label: id, delimiter: 'tab', hasHeader: true } as Block)),
      { id: 'match', kind: 'lookup', label: 'Match', dataSource: { blockId: 'left' }, lookupSource: { blockId: 'right' },
        leftKey: 'VIN', rightKey: 'VIN', normalization: 'trim-upper', columns: [{ from: 'Mass', into: 'Weight' }],
        duplicates: 'error', unmatched: 'error', statusColumn: 'Match' },
    ] },
    state: { ...emptyRuntimeState(), inputs: { left: [{ VIN: ' a ' }, { VIN: 'B' }], right: [{ VIN: 'B', Mass: 1500 }, { VIN: 'A', Mass: 1000 }] } },
  },
});
test('frozen workflow uses the real multi-input evaluator without mutating input snapshots', async () => {
  const input = fixture(), before = structuredClone(input);
  const result = await evaluateProgramExecution(input);
  assert.deepEqual(result.outputOf.match.map(row => row.Weight), [1000, 1500]);
  assert.deepEqual(input, before);
});
test('workflow computation fails on missing input and duplicate keys rather than producing success', async () => {
  const missing = fixture(); delete missing.execution.state.inputs.right;
  await assert.rejects(evaluateProgramExecution(missing), /both match inputs/);
  const duplicates = fixture(); duplicates.execution.state.inputs.right.push({ VIN: 'A', Mass: 2000 });
  await assert.rejects(evaluateProgramExecution(duplicates), /Duplicate/);
});
test('workflow refuses executable or live blocks and honors cancellation', async () => {
  const unsafe = fixture(); unsafe.execution.definition.blocks.push({ id: 'code', kind: 'code', code: 'return row' } as Block);
  await assert.rejects(evaluateProgramExecution(unsafe), /executable/);
  const plugin = fixture(); plugin.execution.state.pluginOutputs.injected = [{ secret: true }];
  await assert.rejects(evaluateProgramExecution(plugin), /nepodprt/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(evaluateProgramExecution(fixture(), controller.signal), { name: 'AbortError' });
});
