import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EvaluationScheduler } from './evaluationScheduler';
import { executionSignature } from './executionSignature';
import type { Block } from './blocks';

const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const unexpectedError = (error: unknown) => { assert.fail(String(error)); };

test('rapid edits execute only the newest trailing preview', async () => {
  const tasks = new Set<() => void>();
  const scheduler = new EvaluationScheduler<number>((task) => {
    tasks.add(task); return () => { tasks.delete(task); };
  });
  const calls: number[] = [];
  const published: number[] = [];
  for (let i = 0; i < 20; i++) scheduler.schedule(async () => { calls.push(i); return i; }, (x) => published.push(x), unexpectedError, 200);
  assert.equal(tasks.size, 1);
  for (const task of tasks) task();
  await settle();
  assert.deepEqual(calls, [19]);
  assert.deepEqual(published, [19]);
});

test('superseded worker results and errors are ignored and receive abort', async () => {
  const scheduler = new EvaluationScheduler<string>();
  let resolve!: (value: string) => void;
  let previousSignal!: AbortSignal;
  const result = new Promise<string>((yes) => { resolve = yes; });
  const published: string[] = [];
  scheduler.schedule(async (signal) => { previousSignal = signal; return result; }, (x) => published.push(x), unexpectedError);
  await settle();
  scheduler.schedule(async () => 'new', (x) => published.push(x), unexpectedError);
  resolve('old');
  await settle();
  assert.equal(previousSignal.aborted, true);
  assert.deepEqual(published, ['new']);
  let reject!: (error: Error) => void;
  scheduler.schedule(() => new Promise((_yes, no) => { reject = no; }), assert.fail, unexpectedError);
  await settle();
  scheduler.cancel();
  reject(new Error('obsolete'));
  await settle();
});

test('cancellation before execution prevents work; current errors remain visible', async () => {
  const scheduler = new EvaluationScheduler<string>();
  scheduler.schedule(async () => { assert.fail('cancelled work must not start'); }, assert.fail, unexpectedError);
  scheduler.cancel();
  await settle();
  const errors: unknown[] = [];
  scheduler.schedule(async () => { throw new Error('invalid column'); }, assert.fail, (error) => errors.push(error));
  await settle();
  assert.equal((errors[0] as Error).message, 'invalid column');
});

test('visual edits leave execution stable, computational edits and order invalidate it', () => {
  const blocks: Block[] = [{ id: 'input', kind: 'file-input', label: 'Upload', accept: ['xlsx'], multiple: false, headerAutoDetect: false },
    { id: 'table', kind: 'table', columns: [], maxHeight: 400 }];
  const original = executionSignature(blocks);
  assert.equal(executionSignature([{ ...blocks[0], label: 'New label' } as Block, { ...blocks[1], maxHeight: 800 } as Block]), original);
  assert.notEqual(executionSignature([...blocks].reverse()), original);
  assert.notEqual(executionSignature([blocks[0], { ...blocks[1], dataSource: { blockId: 'input' } } as Block]), original);
  assert.notEqual(executionSignature([{ id: 'code', kind: 'code', code: 'row.a = 1' }]), executionSignature([{ id: 'code', kind: 'code', code: 'row.a = 2' }]));
});
