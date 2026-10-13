import test from 'node:test';
import assert from 'node:assert/strict';
import { runAiRequest } from './requestLifetime';

test('AI requests pass a real signal, cancel promptly and ignore late success', async () => {
  const parent = new AbortController();
  let actual: AbortSignal | undefined;
  let resolveLate: (value: string) => void = () => {};
  const pending = runAiRequest(signal => {
    actual = signal;
    return new Promise<string>(resolve => { resolveLate = resolve; });
  }, { signal: parent.signal });
  parent.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(actual?.aborted, true);
  resolveLate('old reply');
});

test('AI timeout bounds an uncooperative transport and reports a distinct timeout', async () => {
  let signal: AbortSignal | undefined;
  await assert.rejects(runAiRequest(active => {
    signal = active;
    return new Promise<never>(() => {});
  }, { timeoutMs: 5 }), { name: 'TimeoutError' });
  assert.equal(signal?.aborted, true);
});

test('pre-cancelled requests never start; completed requests release abort listeners', async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(runAiRequest(async () => { called = true; }, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(called, false);
  const fresh = new AbortController();
  let actual: AbortSignal | undefined;
  assert.equal(await runAiRequest(async signal => { actual = signal; return 'done'; }, { signal: fresh.signal }), 'done');
  fresh.abort();
  assert.equal(actual?.aborted, false);
  await assert.rejects(runAiRequest(async () => 'done', { timeoutMs: Infinity }), /timeout/);
});
