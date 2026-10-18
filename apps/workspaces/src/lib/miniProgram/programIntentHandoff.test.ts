import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearProgramIntentHandoff,
  PROGRAM_INTENT_TTL_MS,
  readProgramIntentHandoff,
  writeProgramIntentHandoff,
  type ProgramIntentScope,
  type ProgramIntentStorage,
} from './programIntentHandoff';

function memoryStorage(): ProgramIntentStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
}

const scope: ProgramIntentScope = {
  userId: 'user-1',
  companyId: 'company-1',
  workspaceSlug: 'dispatch',
  programId: 'program-1',
};

test('handoff survives a route reload in session storage and clears without changing program data', () => {
  const storage = memoryStorage();
  const now = 1_800_000_000_000;
  const prompt = 'Build a CSV checker for shipment references.';

  assert.equal(writeProgramIntentHandoff(scope, prompt, storage, now), true);
  assert.deepEqual(readProgramIntentHandoff(scope, storage, now + 1000), { prompt, createdAt: now });
  assert.equal(storage.values.size, 1);
  assert.equal(clearProgramIntentHandoff(scope, storage), true);
  assert.equal(readProgramIntentHandoff(scope, storage, now + 1000), null);
  assert.equal(storage.values.size, 0);
});

test('handoff is isolated by user, company, workspace, and program', () => {
  const storage = memoryStorage();
  const now = 1_800_000_000_000;
  assert.equal(writeProgramIntentHandoff(scope, 'Only for this program', storage, now), true);
  const mismatches: ProgramIntentScope[] = [
    { ...scope, userId: 'user-2' },
    { ...scope, companyId: 'company-2' },
    { ...scope, workspaceSlug: 'spedition' },
    { ...scope, programId: 'program-2' },
  ];
  for (const mismatch of mismatches) assert.equal(readProgramIntentHandoff(mismatch, storage, now), null);
  assert.equal(readProgramIntentHandoff(scope, storage, now)?.prompt, 'Only for this program');
});

test('expired, future-dated, and malformed records are ignored and removed', () => {
  const storage = memoryStorage();
  const now = 1_800_000_000_000;
  assert.equal(writeProgramIntentHandoff(scope, 'Expired request', storage, now - PROGRAM_INTENT_TTL_MS - 1), true);
  assert.equal(readProgramIntentHandoff(scope, storage, now), null);
  assert.equal(storage.values.size, 0);
  assert.equal(writeProgramIntentHandoff(scope, 'Future request', storage, now + 61_000), true);
  assert.equal(readProgramIntentHandoff(scope, storage, now), null);
  assert.equal(writeProgramIntentHandoff(scope, 'Malformed request', storage, now), true);
  const key = [...storage.values.keys()][0];
  assert.ok(key);
  storage.values.set(key, '{broken');
  assert.equal(readProgramIntentHandoff(scope, storage, now), null);
  assert.equal(storage.values.size, 0);
});

test('session storage denial is reported without throwing or losing a retryable caller prompt', () => {
  const denied: ProgramIntentStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(writeProgramIntentHandoff(scope, 'Keep this in launcher state', denied), false);
  assert.equal(readProgramIntentHandoff(scope, denied), null);
  assert.equal(clearProgramIntentHandoff(scope, denied), false);
  assert.equal(writeProgramIntentHandoff(scope, ' ', memoryStorage()), false);
});
