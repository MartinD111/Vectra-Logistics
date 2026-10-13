import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionCacheBoundary, createSessionGuard, sessionIdentity } from '../../../../packages/auth/src/sessionCache';
import { QueryClient } from '@tanstack/react-query';

test('initial session does not wipe queries; company/user changes and logout cancel then clear', () => {
  const calls: string[] = [];
  const boundary = createSessionCacheBoundary({
    cancelQueries: () => { calls.push('cancel'); return Promise.resolve(); },
    clear: () => { calls.push('clear'); },
  });
  boundary.session(null);
  assert.deepEqual(calls, []);
  boundary.session({ id: 'user-a', company_id: 'company-a' });
  assert.deepEqual(calls, ['cancel', 'clear']);
  boundary.session({ id: 'user-a', company_id: 'company-a' });
  assert.equal(calls.length, 2);
  boundary.session({ id: 'user-a', company_id: 'company-b' });
  boundary.session({ id: 'user-b', company_id: 'company-b' });
  boundary.logout();
  assert.deepEqual(calls, Array(4).fill(['cancel', 'clear']).flat());
  boundary.session({ id: 'user-c', company_id: 'company-c' });
  assert.equal(calls.length, 10);
});

test('late query response cannot repopulate a cleared prior-session cache', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const boundary = createSessionCacheBoundary(cache);
  boundary.session({ id: 'old-user', company_id: 'old-company' });
  cache.setQueryData(['cached-records'], ['old-company-record']);
  let resolve!: (value: string[]) => void;
  const response = new Promise<string[]>((yes) => { resolve = yes; });
  const fetching = cache.fetchQuery({ queryKey: ['pending-records'], queryFn: () => response }).catch(() => {});
  boundary.session({ id: 'new-user', company_id: 'new-company' });
  assert.equal(cache.getQueryData(['cached-records']), undefined);
  resolve(['late-old-company-record']);
  await fetching;
  assert.equal(cache.getQueryData(['pending-records']), undefined);
  cache.clear();
});

test('late mutation response cannot repopulate cache after logout or identity change', async () => {
  const cache = new QueryClient();
  const oldUser = { id: 'old-user', company_id: 'old-company' };
  let active: { user: typeof oldUser | null; token: string | null } = { user: oldUser, token: 'old-token' };
  const guard = createSessionGuard(oldUser, 'old-token', () => active);
  let resolve!: (value: string) => void;
  const response = new Promise<string>((yes) => { resolve = yes; });
  let markStarted!: () => void;
  const started = new Promise<void>((yes) => { markStarted = yes; });
  const oldKey = ['project-page', 'same-page', sessionIdentity(oldUser)];
  const mutation = cache.getMutationCache().build(cache, {
    mutationFn: () => guard.run(() => { markStarted(); return response; }),
    onSuccess: (result) => { if (guard.isCurrent()) cache.setQueryData(oldKey, result); },
  });
  const saving = mutation.execute(undefined);
  await started;
  active = { user: null, token: null };
  cache.clear();
  active = { user: { id: 'new-user', company_id: 'new-company' }, token: 'new-token' };
  const newKey = ['project-page', 'same-page', sessionIdentity(active.user)];
  cache.setQueryData(newKey, 'new-session-draft');
  resolve('late-old-response');
  await assert.rejects(saving, /Session changed/);
  assert.equal(cache.getQueryData(oldKey), undefined);
  assert.equal(cache.getQueryData(newKey), 'new-session-draft');
  cache.clear();
});

test('queued stale session mutation is blocked before making its request, including same-user relogin', async () => {
  const user = { id: 'same-user', company_id: 'company' };
  let token = 'old-token';
  const guard = createSessionGuard(user, token, () => ({ user, token }));
  token = 'new-token';
  let requests = 0;
  await assert.rejects(guard.run(async () => { requests += 1; return 'saved'; }), /Session changed/);
  assert.equal(requests, 0);
});
