import test from 'node:test';
import assert from 'node:assert/strict';
import { PageDraftRecovery, pageRecoveryKey } from './draftRecovery';
import { SaveQueue } from './saveQueue';

test('recovery separates identity/project/page and ignores an old acknowledgment', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  const key = pageRecoveryKey('user-a:tenant-a', 'project', 'page');
  const recovery = new PageDraftRecovery<{ config: string }>(key, () => storage);
  const old = recovery.write({ config: 'old' });
  const latest = recovery.write({ config: 'newest' });
  recovery.acknowledge(old.id);
  assert.equal(recovery.read()?.patch.config, 'newest');
  assert.equal(new PageDraftRecovery(pageRecoveryKey('user-b:tenant-b', 'project', 'page'), () => storage).read(), null);
  assert.equal(new PageDraftRecovery(pageRecoveryKey('user-a:tenant-a', 'other', 'page'), () => storage).read(), null);
  assert.equal(new PageDraftRecovery(pageRecoveryKey('user-a:tenant-a', 'project', 'other'), () => storage).read(), null);
  recovery.acknowledge(latest.id); assert.equal(recovery.read(), null);
});

test('save failure survives remount; retry persists newest edits before clearing recovery', async () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  const key = pageRecoveryKey('queue-user', 'p', 'test-recovery');
  const recovery = new PageDraftRecovery<{ config: string; title?: string }>(key, () => storage);
  let snapshot = recovery.write({ config: 'accepted AI', title: 'Handover' });
  const failed = new SaveQueue(async () => { throw new Error('offline'); }, (a, b) => ({ ...a, ...b }));
  failed.enqueue(snapshot.patch, 10000); await failed.flush();
  const reopened = new PageDraftRecovery<{ config: string; title?: string }>(key, () => storage);
  assert.deepEqual(reopened.read()?.patch, snapshot.patch);
  let persisted: unknown;
  const retry = new SaveQueue<{ config: string; title?: string }>(async patch => { persisted = patch; }, (a, b) => ({ ...a, ...b }), state => { if (state.status === 'saved') reopened.acknowledge(snapshot.id); });
  snapshot = reopened.write({ ...reopened.read()!.patch, config: 'manually edited' });
  retry.enqueue(snapshot.patch, 10000); await retry.flush();
  assert.deepEqual(persisted, { config: 'manually edited', title: 'Handover' });
  assert.equal(reopened.read(), null);
});

test('unavailable browser storage retains SPA recovery and reports limited durability', () => {
  const recovery = new PageDraftRecovery<{ title: string }>(pageRecoveryKey('memory-user', 'p', 'page'), () => { throw new Error('quota'); });
  const snapshot = recovery.write({ title: 'Still here' });
  assert.equal(recovery.durable, false);
  assert.equal(recovery.read()?.patch.title, 'Still here');
  recovery.acknowledge(snapshot.id); assert.equal(recovery.read(), null);
});
