import test from 'node:test';
import assert from 'node:assert/strict';
import { ProgramRunRequests } from './programRunRequests';

const scope = { company: 'A', user: 'U', workspace: 'W', workflow: 'F', program: 'P' };

test('an interrupted request survives reload only for the same owner, workspace, workflow, program and input', () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  const key = new ProgramRunRequests(scope, storage).begin('input');
  assert.deepEqual([...data.values()], [key]);
  const restored = new ProgramRunRequests(scope, storage);
  assert.equal(restored.begin('input'), key);
  assert.equal(restored.read('other'), null);
  for (const field of Object.keys(scope)) {
    assert.equal(new ProgramRunRequests({ ...scope, [field]: 'other' }, storage).read('input'), null);
  }
  restored.finish('input', 'unrelated-history-key');
  assert.equal(restored.read('input'), key);
  restored.finish('input', key);
  assert.equal(data.size, 0);
  const next = restored.begin('input');
  assert.notEqual(next, key);
  restored.finish('input', key);
  assert.equal(restored.read('input'), next);
});

test('storage denial still protects in-panel retries', () => {
  const deny = (): never => { throw new Error('Storage disabled'); };
  const requests = new ProgramRunRequests(scope, { getItem: deny, setItem: deny, removeItem: deny });
  const key = requests.begin('input');
  assert.equal(requests.begin('input'), key);
  requests.finish('input', key);
  assert.notEqual(requests.begin('input'), key);
});
