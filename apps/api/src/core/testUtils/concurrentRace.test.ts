import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raceLockedTransactions } from './concurrentRace';

interface FakeClient {
  query: (...args: unknown[]) => unknown;
  release: () => void;
  releaseCalls: number;
}

function makeFakeClient(): FakeClient {
  const client: FakeClient = {
    query: () => undefined,
    release: () => {
      client.releaseCalls += 1;
    },
    releaseCalls: 0,
  };
  return client;
}

function makeFakePool(clients: FakeClient[]): { connect: () => Promise<FakeClient> } {
  let i = 0;
  return {
    connect: async () => {
      const client = clients[i];
      i += 1;
      return client;
    },
  };
}

test('both connect() calls happen before either txnA/txnB body starts executing', async () => {
  const callOrder: string[] = [];
  const clientA = makeFakeClient();
  const clientB = makeFakeClient();

  let connectCount = 0;
  const pool = {
    connect: async () => {
      connectCount += 1;
      callOrder.push(`connect-${connectCount}`);
      return connectCount === 1 ? clientA : clientB;
    },
  };

  await raceLockedTransactions(
    pool as any,
    async () => {
      callOrder.push('txnA-start');
      return 'A';
    },
    async () => {
      callOrder.push('txnB-start');
      return 'B';
    },
  );

  const connectIdxA = callOrder.indexOf('connect-1');
  const connectIdxB = callOrder.indexOf('connect-2');
  const txnAIdx = callOrder.indexOf('txnA-start');
  const txnBIdx = callOrder.indexOf('txnB-start');

  assert.ok(connectIdxA < txnAIdx);
  assert.ok(connectIdxA < txnBIdx);
  assert.ok(connectIdxB < txnAIdx);
  assert.ok(connectIdxB < txnBIdx);
});

test('bStartedAt precedes B completion while A remains blocked on an explicit gate', { timeout: 1000 }, async (t) => {
  const clientA = makeFakeClient();
  const clientB = makeFakeClient();
  const pool = makeFakePool([clientA, clientB]);

  let bResolvedAt = 0;
  let clock = 0;
  t.mock.method(Date, 'now', () => ++clock);
  let releaseA!: () => void;
  let bReturned!: () => void;
  const holdA = new Promise<void>(resolve => { releaseA = resolve; });
  const completedB = new Promise<void>(resolve => { bReturned = resolve; });

  const pending = raceLockedTransactions(
    pool as any,
    async () => {
      await holdA;
      return 'A';
    },
    async () => {
      bResolvedAt = Date.now();
      bReturned();
      return 'B';
    },
  );
  await completedB;
  // Let B's completion continuation run before releasing A, without wall-clock delays.
  await Promise.resolve();
  releaseA();
  const result = await pending;

  assert.ok(result.bStartedAt <= bResolvedAt);
  assert.ok(result.bFinishedAt >= bResolvedAt);
  // The logical clock distinguishes completions even within one millisecond.
  assert.ok(result.bFinishedAt < result.aFinishedAt);
});

test('resultA/resultB exactly equal each callback resolved value', async () => {
  const clientA = makeFakeClient();
  const clientB = makeFakeClient();
  const pool = makeFakePool([clientA, clientB]);

  const result = await raceLockedTransactions(
    pool as any,
    async () => ({ value: 'alpha' }),
    async () => ({ value: 'beta' }),
  );

  assert.deepEqual(result.resultA, { value: 'alpha' });
  assert.deepEqual(result.resultB, { value: 'beta' });
});

test('both fake clients release() is called exactly once each, even when one callback throws', async () => {
  const clientA = makeFakeClient();
  const clientB = makeFakeClient();
  const pool = makeFakePool([clientA, clientB]);

  await assert.rejects(
    raceLockedTransactions(
      pool as any,
      async () => {
        throw new Error('txnA failed');
      },
      async () => 'B',
    ),
  );

  assert.equal(clientA.releaseCalls, 1);
  assert.equal(clientB.releaseCalls, 1);
});
