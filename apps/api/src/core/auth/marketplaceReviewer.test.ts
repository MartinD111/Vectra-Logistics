import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../db';
import type { RequestContext } from './request-context';
import { getReviewerAllowlist, requireMarketplaceReviewer, requireMarketplaceReviewerMw } from './marketplaceReviewer';

afterEach(() => {
  mock.restoreAll();
  delete process.env.MARKETPLACE_REVIEWERS;
});

function ctx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    user: {
      id: 'user-1',
      role: 'admin',
      company_id: 'tenant-1',
      is_verified: true,
    },
    companyId: 'tenant-1',
    roles: ['admin'],
    workspaceId: 'tenant-1',
    requestId: 'request-1',
    deploymentMode: 'cloud',
    deploymentCapabilities: {
      mode: 'cloud',
      allowsLocalAiProxy: false,
      allowsSelfSignup: true,
      allowsExplicitFallbacks: true,
      requiresTrustedPublicEdges: true,
      allowsCatalogImport: false,
    },
    ...overrides,
  };
}

test('getReviewerAllowlist returns [] when MARKETPLACE_REVIEWERS is unset', () => {
  delete process.env.MARKETPLACE_REVIEWERS;
  assert.deepEqual(getReviewerAllowlist(), []);
});

test('getReviewerAllowlist lowercase-normalizes and trims entries', () => {
  process.env.MARKETPLACE_REVIEWERS = 'alice@company.com, Bob@Company.com';
  assert.deepEqual(getReviewerAllowlist(), ['alice@company.com', 'bob@company.com']);
});

test('requireMarketplaceReviewer throws 403 on an empty allow-list, without ever querying the database', async () => {
  delete process.env.MARKETPLACE_REVIEWERS;
  const queryMock = mock.method(db, 'query', async () => ({ rows: [] }));

  await assert.rejects(
    requireMarketplaceReviewer(ctx()),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
  assert.equal(queryMock.mock.calls.length, 0);
});

test('requireMarketplaceReviewer throws 401 when ctx.user is null, before checking the allow-list or querying the database', async () => {
  process.env.MARKETPLACE_REVIEWERS = 'alice@company.com';
  const queryMock = mock.method(db, 'query', async () => ({ rows: [] }));

  await assert.rejects(
    requireMarketplaceReviewer(ctx({ user: null })),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 401,
  );
  assert.equal(queryMock.mock.calls.length, 0);
});

test('requireMarketplaceReviewer throws 403 when the resolved email is not on the allow-list', async () => {
  process.env.MARKETPLACE_REVIEWERS = 'alice@company.com,bob@company.com';
  mock.method(db, 'query', async () => ({ rows: [{ email: 'someone-else@company.com' }] }));

  await assert.rejects(
    requireMarketplaceReviewer(ctx()),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

test('requireMarketplaceReviewer resolves and returns the lowercase-normalized email on a case-insensitive match', async () => {
  process.env.MARKETPLACE_REVIEWERS = 'alice@company.com,bob@company.com';
  mock.method(db, 'query', async () => ({ rows: [{ email: 'Alice@Company.com' }] }));

  const email = await requireMarketplaceReviewer(ctx());
  assert.equal(email, 'alice@company.com');
});

test('requireMarketplaceReviewer queries SELECT email FROM users WHERE id = $1 with [ctx.user.id]', async () => {
  process.env.MARKETPLACE_REVIEWERS = 'alice@company.com';
  const queryMock = mock.method(db, 'query', async () => ({ rows: [{ email: 'alice@company.com' }] }));

  await requireMarketplaceReviewer(ctx());

  assert.equal(queryMock.mock.calls.length, 1);
  const [sql, params] = queryMock.mock.calls[0]!.arguments as unknown as [string, unknown[]];
  assert.match(sql, /SELECT\s+email\s+FROM\s+users\s+WHERE\s+id\s*=\s*\$1/i);
  assert.deepEqual(params, ['user-1']);
});

test('requireMarketplaceReviewerMw calls next() on success', async () => {
  process.env.MARKETPLACE_REVIEWERS = 'alice@company.com';
  mock.method(db, 'query', async () => ({ rows: [{ email: 'alice@company.com' }] }));

  const req = { context: ctx() } as unknown as Parameters<typeof requireMarketplaceReviewerMw>[0];
  const nextCalls: unknown[] = [];
  const next = (error?: unknown) => nextCalls.push(error);

  requireMarketplaceReviewerMw(req, {} as never, next);

  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(nextCalls.length, 1);
  assert.equal(nextCalls[0], undefined);
});

test('requireMarketplaceReviewerMw calls next(error) with an AppError on failure', async () => {
  delete process.env.MARKETPLACE_REVIEWERS;
  mock.method(db, 'query', async () => ({ rows: [] }));

  const req = { context: ctx() } as unknown as Parameters<typeof requireMarketplaceReviewerMw>[0];
  const nextCalls: unknown[] = [];
  const next = (error?: unknown) => nextCalls.push(error);

  requireMarketplaceReviewerMw(req, {} as never, next);

  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(nextCalls.length, 1);
  assert.ok(nextCalls[0] instanceof Error);
  assert.equal((nextCalls[0] as { status?: number }).status, 403);
});
