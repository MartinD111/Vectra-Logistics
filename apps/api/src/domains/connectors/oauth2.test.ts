import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { connectorsRepository } from './connectors.repository';
import { exchangeCode, ensureFreshToken, beginAuthorize, type OAuth2ProviderConfig, type OAuth2TokenCredentials } from './oauth2';
import type { ConnectionLogRow, ConnectionRow } from './connectors.types';

const CFG: OAuth2ProviderConfig = {
  configured: true,
  clientId: 'client-id',
  clientSecret: 'client-secret',
  redirectUri: 'https://app.local/callback',
  authorizeUrl: 'https://provider.local/authorize',
  tokenUrl: 'https://provider.local/token',
  scopes: 'scope.a scope.b',
};

const CONNECTION_ROW: ConnectionRow = {
  id: 'conn-1',
  tenant_id: 'tenant-1',
  connector_id: 'outlook',
  status: 'connected',
  enabled: true,
  credentials_json: null,
  granted_action_kinds: [],
  connected_at: new Date(),
  last_health_check_at: null,
  last_sync_at: null,
  next_health_check_at: new Date(),
  locked_at: new Date(),
  locked_by: 'worker-1',
  last_error: null,
  created_by: null,
  created_at: new Date(),
  updated_at: new Date(),
};

let originalFetch: typeof fetch;

beforeEach(() => {
  originalFetch = global.fetch;
});

afterEach(() => {
  mock.restoreAll();
  global.fetch = originalFetch;
});

test('ensureFreshToken: still-fresh token returns null without claiming or fetching', async () => {
  const claimMock = mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => CONNECTION_ROW);
  const fetchMock = mock.fn();
  global.fetch = fetchMock as unknown as typeof fetch;

  const creds: OAuth2TokenCredentials = {
    access_token: 'tok', refresh_token: 'rt', expires_at: Date.now() + 3600_000,
  };
  const result = await ensureFreshToken(CFG, 'tenant-1', 'conn-1', creds, 'worker-1', async () => {});

  assert.equal(result, null);
  assert.equal(claimMock.mock.calls.length, 0);
  assert.equal(fetchMock.mock.calls.length, 0);
});

test('ensureFreshToken: lock miss (another refresh in flight) returns null without fetching', async () => {
  mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => null);
  const fetchMock = mock.fn();
  global.fetch = fetchMock as unknown as typeof fetch;

  const creds: OAuth2TokenCredentials = {
    access_token: 'tok', refresh_token: 'rt', expires_at: Date.now() - 1000,
  };
  const result = await ensureFreshToken(CFG, 'tenant-1', 'conn-1', creds, 'worker-1', async () => {});

  assert.equal(result, null);
  assert.equal(fetchMock.mock.calls.length, 0);
});

test('ensureFreshToken: successful claim refreshes, persists before releasing lock, in the correct order', async () => {
  const order: string[] = [];
  mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => {
    order.push('claim');
    return CONNECTION_ROW;
  });
  mock.method(connectorsRepository, 'releaseLock', async () => {
    order.push('release');
  });

  const fetchMock = mock.fn(async () => {
    order.push('fetch');
    return {
      ok: true,
      json: async () => ({
        access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600, scope: 'scope.a scope.b',
      }),
    } as unknown as Response;
  });
  global.fetch = fetchMock as unknown as typeof fetch;

  const onRefreshed = mock.fn(async (_tok: OAuth2TokenCredentials) => {
    order.push('onRefreshed');
  });

  const creds: OAuth2TokenCredentials = {
    access_token: 'old-access', refresh_token: 'old-refresh', expires_at: Date.now() - 1000,
  };
  const result = await ensureFreshToken(CFG, 'tenant-1', 'conn-1', creds, 'worker-1', onRefreshed);

  assert.equal(fetchMock.mock.calls.length, 1);
  assert.equal(onRefreshed.mock.calls.length, 1);
  assert.deepEqual(order, ['claim', 'fetch', 'onRefreshed', 'release']);
  assert.deepEqual(result, {
    access_token: 'new-access', refresh_token: 'new-refresh', expires_at: result!.expires_at, scope: 'scope.a scope.b',
  });
  assert.ok(result!.expires_at! > Date.now());
});

test('ensureFreshToken: failed refresh logs, flips to needs_reauth, releases lock, and resolves null (never throws)', async () => {
  const order: string[] = [];
  mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => {
    order.push('claim');
    return CONNECTION_ROW;
  });
  const insertLogMock = mock.method(connectorsRepository, 'insertLog', async () => {
    order.push('insertLog');
    return {} as ConnectionLogRow;
  });
  const setStatusMock = mock.method(connectorsRepository, 'setStatus', async () => {
    order.push('setStatus');
    return CONNECTION_ROW;
  });
  mock.method(connectorsRepository, 'releaseLock', async () => {
    order.push('release');
  });

  const fetchMock = mock.fn(async () => {
    order.push('fetch');
    return { ok: false, status: 502 } as unknown as Response;
  });
  global.fetch = fetchMock as unknown as typeof fetch;

  const onRefreshed = mock.fn(async (_tok: OAuth2TokenCredentials) => {});

  const creds: OAuth2TokenCredentials = {
    access_token: 'old-access', refresh_token: 'old-refresh', expires_at: Date.now() - 1000,
  };
  const result = await ensureFreshToken(CFG, 'tenant-1', 'conn-1', creds, 'worker-1', onRefreshed);

  assert.equal(result, null);
  assert.equal(insertLogMock.mock.calls.length, 1);
  assert.equal(insertLogMock.mock.calls[0]!.arguments[0]!.kind, 'refresh');
  assert.equal(insertLogMock.mock.calls[0]!.arguments[0]!.status, 'failed');
  assert.equal(setStatusMock.mock.calls.length, 1);
  assert.equal(setStatusMock.mock.calls[0].arguments[2], 'needs_reauth');
  assert.deepEqual(order, ['claim', 'fetch', 'insertLog', 'setStatus', 'release']);
});

test('ensureFreshToken: failed refresh never invokes the onRefreshed callback', async () => {
  mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => CONNECTION_ROW);
  mock.method(connectorsRepository, 'insertLog', async () => ({} as ConnectionLogRow));
  mock.method(connectorsRepository, 'setStatus', async () => CONNECTION_ROW);
  mock.method(connectorsRepository, 'releaseLock', async () => {});

  global.fetch = (async () => ({ ok: false, status: 502 } as unknown as Response)) as unknown as typeof fetch;

  const onRefreshed = mock.fn(async (_tok: OAuth2TokenCredentials) => {});

  const creds: OAuth2TokenCredentials = {
    access_token: 'old-access', refresh_token: 'old-refresh', expires_at: Date.now() - 1000,
  };
  await ensureFreshToken(CFG, 'tenant-1', 'conn-1', creds, 'worker-1', onRefreshed);

  assert.equal(onRefreshed.mock.calls.length, 0);
});

test('exchangeCode: non-ok response throws AppError with status 502', async () => {
  global.fetch = (async () => ({ ok: false } as unknown as Response)) as unknown as typeof fetch;

  await assert.rejects(
    async () => exchangeCode(CFG, 'auth-code'),
    (err: unknown) => {
      assert.equal((err as { status: number }).status, 502);
      return true;
    },
  );
});

test('beginAuthorize: without extraAuthorizeParams produces standard URL query params', async () => {
  const urlStr = await beginAuthorize(CFG, 'state-abc');
  const url = new URL(urlStr);
  assert.equal(url.searchParams.get('client_id'), 'client-id');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.local/callback');
  assert.equal(url.searchParams.get('scope'), 'scope.a scope.b');
  assert.equal(url.searchParams.get('state'), 'state-abc');
  assert.equal(url.searchParams.has('access_type'), false);
  assert.equal(url.searchParams.has('prompt'), false);
});

test('beginAuthorize: with extraAuthorizeParams includes access_type and prompt params', async () => {
  const cfgWithExtra: OAuth2ProviderConfig = {
    ...CFG,
    extraAuthorizeParams: { access_type: 'offline', prompt: 'consent' },
  };
  const urlStr = await beginAuthorize(cfgWithExtra, 'state-abc');
  const url = new URL(urlStr);
  assert.equal(url.searchParams.get('client_id'), 'client-id');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.local/callback');
  assert.equal(url.searchParams.get('scope'), 'scope.a scope.b');
  assert.equal(url.searchParams.get('state'), 'state-abc');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('prompt'), 'consent');
});

