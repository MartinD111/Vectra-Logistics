import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveQueue, serializeSaveGroup, type SaveState } from './saveQueue';

function deferred() {
  let resolve!: () => void;
  let reject!: () => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = () => no(new Error('offline')); });
  return { promise, resolve, reject };
}

test('serializes saves and coalesces newest edits without reporting stale Saved', async () => {
  const first = deferred();
  const calls: Array<{ config?: string; title?: string }> = [];
  const states: SaveState[] = [];
  const queue = new SaveQueue<{ config?: string; title?: string }>(async (patch) => {
    calls.push(patch);
    if (calls.length === 1) await first.promise;
  }, (old, next) => ({ ...old, ...next }), (state) => states.push(state));
  queue.enqueue({ config: 'old' }, 60_000);
  const saving = queue.flush();
  queue.enqueue({ config: 'middle' }, 60_000);
  queue.enqueue({ config: 'new', title: 'new title' }, 60_000);
  assert.equal(calls.length, 1);
  assert.equal(queue.flush(), saving);
  first.resolve();
  await saving;
  assert.deepEqual(calls, [{ config: 'old' }, { config: 'new', title: 'new title' }]);
  assert.equal(states.filter((state) => state.status === 'saved').length, 1);
  assert.deepEqual(states.at(-1), { revision: 3, savedRevision: 3, status: 'saved' });
  await queue.flush();
});

test('failed save retains fields and latest edits for explicit retry', async () => {
  const first = deferred();
  const calls: Array<{ config?: string; title?: string }> = [];
  const states: SaveState[] = [];
  const queue = new SaveQueue<{ config?: string; title?: string }>(async (patch) => {
    calls.push(patch);
    if (calls.length === 1) await first.promise;
  }, (old, next) => ({ ...old, ...next }), (state) => states.push(state));
  queue.enqueue({ config: 'old', title: 'retained' }, 60_000);
  const saving = queue.flush();
  queue.enqueue({ config: 'latest' }, 60_000);
  first.reject();
  await saving;
  assert.deepEqual(states.at(-1), { revision: 2, savedRevision: 0, status: 'error' });
  assert.equal(queue.errorMessage, 'offline');
  await queue.flush();
  assert.deepEqual(calls[1], { config: 'latest', title: 'retained' });
  assert.equal(states.at(-1)?.status, 'saved');
  assert.equal(queue.errorMessage, null);
});

test('independent page queues never send a previous draft to the new page', async () => {
  const calls: Array<[string, string]> = [];
  const create = (id: string) => new SaveQueue<{ config: string }>(async (patch) => {
    calls.push([id, patch.config]);
  }, (_old, next) => next);
  const old = create('page-a');
  old.enqueue({ config: 'draft-a' }, 60_000);
  const next = create('page-b');
  next.enqueue({ config: 'draft-b' }, 60_000);
  await Promise.all([old.flush(), next.flush()]);
  assert.deepEqual(calls, [['page-a', 'draft-a'], ['page-b', 'draft-b']]);
});

test('remounting the same page waits for all old session edits before writing new edits', async () => {
  const first = deferred();
  const calls: string[] = [];
  const create = () => new SaveQueue<{ config: string }>(async (patch) => {
    calls.push(patch.config);
    if (patch.config === 'old-first') await first.promise;
  }, (_old, next) => next, () => {}, (work) => serializeSaveGroup('same-page', work));
  const old = create();
  old.enqueue({ config: 'old-first' }, 60_000);
  const oldSaving = old.flush();
  await Promise.resolve();
  await Promise.resolve();
  old.enqueue({ config: 'old-final' }, 60_000);
  const next = create();
  next.enqueue({ config: 'new-session' }, 60_000);
  const nextSaving = next.flush();
  assert.deepEqual(calls, ['old-first']);
  first.resolve();
  await Promise.all([oldSaving, nextSaving]);
  assert.deepEqual(calls, ['old-first', 'old-final', 'new-session']);
  await old.flush();
});
