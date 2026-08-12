import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { connectorsService } from './connectors.service';
import { connectorsRepository } from './connectors.repository';
import { encryptSecret } from '../../core/crypto/secretBox';
import { buildServiceRequestContext } from '../../core/auth/request-context';
import type { ConnectionRow, ConnectorDefinitionRow } from './connectors.types';

// secretBox.getEncryptionKey() requires a 64-char hex ENCRYPTION_KEY at call
// time — set once here so real encryptSecret calls below succeed without
// mocking the crypto module itself. getDeploymentMode() similarly requires
// DEPLOYMENT_MODE set before buildServiceRequestContext() is called below.
process.env.ENCRYPTION_KEY = 'a'.repeat(64);
process.env.DEPLOYMENT_MODE = process.env.DEPLOYMENT_MODE || 'cloud';
process.env.JWT_SECRET = 'a'.repeat(32);

const ctx = buildServiceRequestContext('company-1');

function baseConnection(overrides: Partial<ConnectionRow> = {}): ConnectionRow {
  return {
    id: 'conn-1',
    tenant_id: 'company-1',
    connector_id: 'test-connector',
    status: 'connected',
    enabled: true,
    credentials_json: null,
    granted_action_kinds: [],
    connected_at: new Date(),
    last_health_check_at: null,
    next_health_check_at: new Date(),
    last_sync_at: null,
    locked_at: null,
    locked_by: null,
    last_error: null,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function definitionRow(demoOnly: boolean): ConnectorDefinitionRow {
  return {
    id: 'test-connector',
    name: 'Test Connector',
    description: null,
    auth_type: 'oauth2',
    declared_action_kinds: [],
    demo_only: demoOnly,
    created_at: new Date(),
    updated_at: new Date(),
  };
}

// Already-expired credentials envelope — proves the demo_only guard fires
// BEFORE ensureFreshToken's "still fresh" early return, not just for
// already-fresh connections.
function expiredCredentialsJson(): string {
  return encryptSecret(
    JSON.stringify({ demo: false, access_token: 'tok', refresh_token: 'rt', expires_at: Date.now() - 1000 }),
  );
}

let originalFetch: typeof fetch;

beforeEach(() => {
  originalFetch = global.fetch;
});

afterEach(() => {
  mock.restoreAll();
  global.fetch = originalFetch;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.GOOGLE_REDIRECT_URI;
});

test('ensureFreshToken (via testConnection): non-demo connector with expired creds is returned unchanged, no updateCredentials', async () => {
  const connection = baseConnection({ credentials_json: expiredCredentialsJson(), status: 'connected' });
  mock.method(connectorsRepository, 'getConnection', async () => connection);
  mock.method(connectorsRepository, 'getDefinition', async () => definitionRow(false));
  const claimMock = mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => connection);
  const updateCredentialsMock = mock.method(connectorsRepository, 'updateCredentials', async () => connection);
  const insertLogMock = mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);
  const setStatusMock = mock.method(connectorsRepository, 'setStatus', async () => connection);
  mock.method(connectorsRepository, 'completeHealthCheck', async () => {});
  mock.method(connectorsRepository, 'releaseLock', async () => {});

  const result = await connectorsService.testConnection(ctx, 'conn-1');

  assert.equal(result, connection);
  assert.equal(updateCredentialsMock.mock.calls.length, 0);
  // Defense-in-depth guard short-circuits before the claim/lock path too.
  assert.equal(claimMock.mock.calls.length, 0);
  assert.equal(insertLogMock.mock.calls.length, 0);
  assert.equal(setStatusMock.mock.calls.length, 0);
});

test('ensureFreshToken (via testConnection): demo_only connector with expired creds still runs simulated refresh (regression)', async () => {
  let getConnectionCalls = 0;
  const initial = baseConnection({ credentials_json: expiredCredentialsJson(), status: 'connected' });
  const afterRefresh = baseConnection({ credentials_json: expiredCredentialsJson(), status: 'connected' });
  mock.method(connectorsRepository, 'getConnection', async () => {
    getConnectionCalls += 1;
    return getConnectionCalls === 1 ? initial : afterRefresh;
  });
  mock.method(connectorsRepository, 'getDefinition', async () => definitionRow(true));
  mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => initial);
  const updateCredentialsMock = mock.method(connectorsRepository, 'updateCredentials', async () => afterRefresh);
  mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);
  mock.method(connectorsRepository, 'completeHealthCheck', async () => {});

  const result = await connectorsService.testConnection(ctx, 'conn-1');

  assert.equal(updateCredentialsMock.mock.calls.length, 1);
  assert.equal(result.status, 'connected');
});

test('testConnection: non-demo connector with prior error status never logs fake success or clears status', async () => {
  const connection = baseConnection({ credentials_json: null, status: 'error', last_error: 'boom' });
  mock.method(connectorsRepository, 'getConnection', async () => connection);
  mock.method(connectorsRepository, 'getDefinition', async () => definitionRow(false));
  const insertLogMock = mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);
  const setStatusMock = mock.method(connectorsRepository, 'setStatus', async () => connection);

  const result = await connectorsService.testConnection(ctx, 'conn-1');

  assert.equal(result, connection);
  assert.equal(insertLogMock.mock.calls.length, 0);
  assert.equal(setStatusMock.mock.calls.length, 0);
});

test('testConnection: demo_only connector with prior error status logs succeeded health_check and clears status back to connected (regression)', async () => {
  let getConnectionCalls = 0;
  const initial = baseConnection({ credentials_json: expiredCredentialsJson(), status: 'error', last_error: 'boom' });
  const afterRefresh = baseConnection({ credentials_json: expiredCredentialsJson(), status: 'connected' });
  const cleared = baseConnection({ credentials_json: expiredCredentialsJson(), status: 'connected', last_error: null });
  mock.method(connectorsRepository, 'getConnection', async () => {
    getConnectionCalls += 1;
    return getConnectionCalls === 1 ? initial : afterRefresh;
  });
  mock.method(connectorsRepository, 'getDefinition', async () => definitionRow(true));
  mock.method(connectorsRepository, 'claimConnectionForRefresh', async () => initial);
  mock.method(connectorsRepository, 'updateCredentials', async () => afterRefresh);
  mock.method(connectorsRepository, 'completeHealthCheck', async () => {});
  const insertLogMock = mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);
  const setStatusMock = mock.method(connectorsRepository, 'setStatus', async () => cleared);

  const result = await connectorsService.testConnection(ctx, 'conn-1');

  const healthCheckLogCall = insertLogMock.mock.calls.find(
    (call) => (call.arguments[0] as any).kind === 'health_check',
  );
  assert.ok(healthCheckLogCall, 'expected a health_check insertLog call');
  assert.equal((healthCheckLogCall!.arguments[0] as any).status, 'succeeded');
  assert.equal(setStatusMock.mock.calls.length, 1);
  assert.deepEqual(setStatusMock.mock.calls[0].arguments, ['company-1', 'conn-1', 'connected', null]);
  assert.equal(result, cleared);
});

const userCtx = {
  ...ctx,
  user: { id: 'user-1', role: 'admin', company_id: 'company-1', is_verified: true },
  roles: ['admin'],
};

test('connect: gmail with GOOGLE_* env vars unset resolves {mode: "connected"} immediately (demo mode)', async () => {
  const fetchMock = mock.fn();
  global.fetch = fetchMock as unknown as typeof fetch;

  const conn = baseConnection({ connector_id: 'gmail', status: 'connected' });
  mock.method(connectorsRepository, 'getDefinition', async () => ({
    ...definitionRow(false), id: 'gmail', name: 'Gmail',
  }));
  mock.method(connectorsRepository, 'upsertConnection', async () => conn);
  mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);

  const result = await connectorsService.connect(userCtx, 'gmail');

  assert.equal(result.mode, 'connected');
  if (result.mode === 'connected') {
    assert.equal(result.connection.status, 'connected');
  }
  assert.equal(fetchMock.mock.calls.length, 0);
});

test('connect: gmail with GOOGLE_* env vars set resolves {mode: "redirect", authorizeUrl} with Google params', async () => {
  process.env.GOOGLE_CLIENT_ID = 'google-id';
  process.env.GOOGLE_CLIENT_SECRET = 'google-secret';
  process.env.GOOGLE_REDIRECT_URI = 'http://localhost:8080/api/v1/connectors/callback';

  mock.method(connectorsRepository, 'getDefinition', async () => ({
    ...definitionRow(false), id: 'gmail', name: 'Gmail',
  }));

  const result = await connectorsService.connect(userCtx, 'gmail');

  assert.equal(result.mode, 'redirect');
  if (result.mode === 'redirect') {
    assert.ok(result.authorizeUrl.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
    const parsed = new URL(result.authorizeUrl);
    assert.equal(parsed.searchParams.get('access_type'), 'offline');
    assert.equal(parsed.searchParams.get('prompt'), 'consent');
    assert.equal(parsed.searchParams.get('scope'), 'https://www.googleapis.com/auth/gmail.readonly');
  }
});

test('testConnection: real gmail connection with 200 profile probe sets status connected and logs succeeded', async () => {
  const realCredsJson = encryptSecret(
    JSON.stringify({ demo: false, access_token: 'valid-google-tok', refresh_token: 'rt', expires_at: Date.now() + 3600_000 }),
  );
  const conn = baseConnection({ connector_id: 'gmail', credentials_json: realCredsJson, status: 'connected' });

  mock.method(connectorsRepository, 'getConnection', async () => conn);
  mock.method(connectorsRepository, 'getDefinition', async () => ({
    ...definitionRow(false), id: 'gmail', name: 'Gmail',
  }));
  const insertLogMock = mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);

  const fetchMock = mock.fn(async (url: string | URL) => {
    assert.equal(url.toString(), 'https://www.googleapis.com/gmail/v1/users/me/profile');
    return {
      ok: true,
      json: async () => ({ emailAddress: 'a@b.com', messagesTotal: 1, threadsTotal: 1, historyId: '1' }),
    } as unknown as Response;
  });
  global.fetch = fetchMock as unknown as typeof fetch;

  const result = await connectorsService.testConnection(ctx, 'conn-1');

  assert.equal(result.status, 'connected');
  assert.equal(fetchMock.mock.calls.length, 1);
  const healthCheckLogCall = insertLogMock.mock.calls.find(
    (call) => (call.arguments[0] as any).kind === 'health_check',
  );
  assert.ok(healthCheckLogCall);
  assert.equal((healthCheckLogCall!.arguments[0] as any).status, 'succeeded');
});

test('testConnection: real gmail connection with 403 profile probe sets status needs_reauth and logs failed', async () => {
  const realCredsJson = encryptSecret(
    JSON.stringify({ demo: false, access_token: 'invalid-google-tok', refresh_token: 'rt', expires_at: Date.now() + 3600_000 }),
  );
  const conn = baseConnection({ connector_id: 'gmail', credentials_json: realCredsJson, status: 'connected' });
  const needsReauthConn = { ...conn, status: 'needs_reauth' as const, last_error: 'Gmail profile probe failed' };

  mock.method(connectorsRepository, 'getConnection', async () => conn);
  mock.method(connectorsRepository, 'getDefinition', async () => ({
    ...definitionRow(false), id: 'gmail', name: 'Gmail',
  }));
  const insertLogMock = mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);
  const setStatusMock = mock.method(connectorsRepository, 'setStatus', async () => needsReauthConn);

  const fetchMock = mock.fn(async () => {
    return { ok: false, status: 403 } as unknown as Response;
  });
  global.fetch = fetchMock as unknown as typeof fetch;

  const result = await connectorsService.testConnection(ctx, 'conn-1');

  assert.equal(result.status, 'needs_reauth');
  assert.equal(fetchMock.mock.calls.length, 1);
  assert.equal(setStatusMock.mock.calls.length, 1);
  const healthCheckLogCall = insertLogMock.mock.calls.find(
    (call) => (call.arguments[0] as any).kind === 'health_check',
  );
  assert.ok(healthCheckLogCall);
  assert.equal((healthCheckLogCall!.arguments[0] as any).status, 'failed');
});

test('testConnection: demo-mode gmail connection never calls global.fetch and logs succeeded health_check', async () => {
  const demoCredsJson = encryptSecret(
    JSON.stringify({ demo: true, access_token: 'demo_at_123', refresh_token: 'demo_rt_123', expires_at: Date.now() + 3600_000 }),
  );
  const conn = baseConnection({ connector_id: 'gmail', credentials_json: demoCredsJson, status: 'connected' });

  mock.method(connectorsRepository, 'getConnection', async () => conn);
  mock.method(connectorsRepository, 'getDefinition', async () => ({
    ...definitionRow(false), id: 'gmail', name: 'Gmail',
  }));
  const insertLogMock = mock.method(connectorsRepository, 'insertLog', async () => ({}) as any);

  const fetchMock = mock.fn();
  global.fetch = fetchMock as unknown as typeof fetch;

  const result = await connectorsService.testConnection(ctx, 'conn-1');

  assert.equal(result.status, 'connected');
  assert.equal(fetchMock.mock.calls.length, 0);
  const healthCheckLogCall = insertLogMock.mock.calls.find(
    (call) => (call.arguments[0] as any).kind === 'health_check',
  );
  assert.ok(healthCheckLogCall);
  assert.equal((healthCheckLogCall!.arguments[0] as any).status, 'succeeded');
});

