const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const test: typeof import('node:test') = require('node:test');
const {
  cmrTenantPdfKey,
  cmrTenantStateKey,
  createCmrObjectUrlRegistry,
  createCmrTenantArchive,
} = require('./cmrTenantArchive.ts') as typeof import('./cmrTenantArchive');

type CmrArchiveSession = import('./cmrTenantArchive').CmrArchiveSession;
type CmrArchiveStorage = import('./cmrTenantArchive').CmrArchiveStorage;

const signedIn = (userId: string, companyId: string, token: string): CmrArchiveSession => ({
  userId,
  companyId,
  token,
});

function createMemoryStorage() {
  const values = new Map<string, unknown>();
  const reads: string[] = [];
  const writes: string[] = [];
  const storage: CmrArchiveStorage = {
    async get<T>(key: string): Promise<T | undefined> {
      reads.push(key);
      return values.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T): Promise<void> {
      writes.push(key);
      values.set(key, value);
    },
  };
  return { storage, values, reads, writes };
}

test('tenant archive keys isolate companies and share keys within one company', () => {
  assert.equal(cmrTenantStateKey('company-a'), cmrTenantStateKey('company-a'));
  assert.notEqual(cmrTenantStateKey('company-a'), cmrTenantStateKey('company-b'));
  assert.match(cmrTenantStateKey('company-a'), /company-a/);
  assert.notEqual(cmrTenantPdfKey('company-a', 'CMR-1'), cmrTenantPdfKey('company-b', 'CMR-1'));
  assert.notEqual(cmrTenantPdfKey('company-a', 'CMR/1'), cmrTenantPdfKey('company-a', 'CMR-1'));
  assert.throws(() => cmrTenantStateKey('  '), /Company ID is required/);
});

test('different platform users in one company resolve the same archive namespace', async () => {
  const { storage, writes } = createMemoryStorage();
  const firstUser = createCmrTenantArchive(signedIn('user-a', 'shared-company', 'token-a'), () => signedIn('user-a', 'shared-company', 'token-a'), storage);
  const secondUser = createCmrTenantArchive(signedIn('user-b', 'shared-company', 'token-b'), () => signedIn('user-b', 'shared-company', 'token-b'), storage);

  await firstUser.setState({ operators: ['same tenant'] });
  await secondUser.setState({ operators: ['same tenant'] });

  assert.deepEqual(writes, [cmrTenantStateKey('shared-company'), cmrTenantStateKey('shared-company')]);
});

test('tenant operations never inspect, migrate, or modify legacy unowned keys', async () => {
  const { storage, values, reads, writes } = createMemoryStorage();
  const legacyState = { users: ['unassigned'] };
  const legacyPdf = new Blob(['unassigned']);
  values.set('vectra_cmr_state_v2', legacyState);
  values.set('cmr_pdf_temp', legacyPdf);
  values.set('cmr_pdf_CMR-1', legacyPdf);
  const current = signedIn('user-a', 'company-a', 'token-a');
  const archive = createCmrTenantArchive(current, () => current, storage);

  await archive.getState();
  await archive.setState({ history: [] });
  await archive.getPdf('CMR-1');
  await archive.setPdf('CMR-1', new Blob(['pdf']));

  assert.deepEqual(reads, [cmrTenantStateKey('company-a'), cmrTenantPdfKey('company-a', 'CMR-1')]);
  assert.deepEqual(writes, [cmrTenantStateKey('company-a'), cmrTenantPdfKey('company-a', 'CMR-1')]);
  assert.equal([...reads, ...writes].some(key => /vectra_cmr_state_v2|cmr_pdf_temp|cmr_pdf_CMR/.test(key)), false);
  assert.equal(values.get('vectra_cmr_state_v2'), legacyState);
  assert.equal(values.get('cmr_pdf_temp'), legacyPdf);
  assert.equal(values.get('cmr_pdf_CMR-1'), legacyPdf);
});

test('signed-out archive operations make zero storage calls', async () => {
  const { storage, reads, writes } = createMemoryStorage();
  const anonymous: CmrArchiveSession = { userId: null, companyId: null, token: null };
  const archive = createCmrTenantArchive(anonymous, () => anonymous, storage);

  assert.equal(archive.available, false);
  assert.equal(await archive.getState(), null);
  assert.equal(await archive.setState({ history: [] }), false);
  assert.equal(await archive.getPdf('CMR-1'), null);
  assert.equal(await archive.setPdf('CMR-1', new Blob(['pdf'])), false);
  assert.deepEqual(reads, []);
  assert.deepEqual(writes, []);
});

test('a delayed archive read cannot return data under a changed user, company, or token', async () => {
  let current = signedIn('user-a', 'company-a', 'token-a');
  let resolveRequest!: () => void;
  const delayed = new Promise<void>(resolve => { resolveRequest = resolve; });
  const memory = createMemoryStorage();
  memory.values.set(cmrTenantStateKey('company-a'), { history: ['private'] });
  const storage: CmrArchiveStorage = {
    async get<T>(key: string): Promise<T | undefined> {
      await delayed;
      return memory.storage.get<T>(key);
    },
    set: async () => undefined,
  };
  const archive = createCmrTenantArchive(current, () => current, storage);
  const pending = archive.getState<{ history: string[] }>();

  current = signedIn('user-b', 'company-b', 'token-b');
  resolveRequest();
  await assert.rejects(pending, /session changed/i);
  assert.equal(archive.guard.isCurrent(), false);
});

test('a stale archive session does not start new storage writes', async () => {
  let current = signedIn('user-a', 'company-a', 'token-a');
  const { storage, writes } = createMemoryStorage();
  const archive = createCmrTenantArchive(current, () => current, storage);

  current = signedIn('user-b', 'company-b', 'token-b');
  await assert.rejects(archive.setState({ history: ['private'] }), /session changed/i);
  assert.deepEqual(writes, []);
});

test('object URL registry revokes each tracked URL once at a boundary', () => {
  const revoked: string[] = [];
  let nextId = 0;
  const registry = createCmrObjectUrlRegistry({
    createObjectURL: () => `blob:${++nextId}`,
    revokeObjectURL: url => revoked.push(url),
  });
  const first = registry.create(new Blob(['preview']));
  const second = registry.create(new Blob(['template']));
  const third = registry.create(new Blob(['zip']));

  registry.revoke(second);
  registry.revokeAll();
  registry.revokeAll();
  registry.revoke(second);

  assert.deepEqual(revoked, [second, first, third]);
  assert.equal(registry.size, 0);
});
