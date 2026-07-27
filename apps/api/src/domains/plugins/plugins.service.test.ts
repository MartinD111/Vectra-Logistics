import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { RequestContext } from '../../core/auth/request-context';
import * as marketplaceReviewer from '../../core/auth/marketplaceReviewer';
import { pluginsRepository } from './plugins.repository';
import { pluginsService } from './plugins.service';
import type { PluginInstallRow, PluginVersionRow } from './plugins.types';

afterEach(() => {
  mock.restoreAll();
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

function versionRow(overrides: Partial<PluginVersionRow> = {}): PluginVersionRow {
  return {
    id: 'version-1',
    publisher_company_id: null,
    plugin_id: 'vectra.dedupe',
    version: '1.0.0',
    version_major: 1,
    version_minor: 0,
    version_patch: 0,
    origin: 'builtin',
    title: 'Dedupe',
    manifest: {},
    declared_action_kinds: [],
    created_by: null,
    created_at: new Date(),
    status: 'published',
    submitted_at: null,
    reviewed_by: null,
    reviewed_by_email: null,
    reviewed_at: null,
    review_reason: null,
    published_at: null,
    ...overrides,
  };
}

function installRow(overrides: Partial<PluginInstallRow> = {}): PluginInstallRow {
  return {
    id: 'install-1',
    tenant_id: 'tenant-1',
    plugin_id: 'vectra.runworkflow',
    pinned_version: '1.0.0',
    pinned_version_id: 'version-1',
    origin_at_install: 'builtin',
    confirmed_action_kinds: ['action.workflow.run'],
    installed_by: 'user-1',
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function makeFakeClient(): PoolClient {
  return {
    query: async () => ({ rows: [] }),
    release: mock.fn(),
  } as unknown as PoolClient;
}

test('install succeeds when confirmed_action_kinds structurally matches an empty declared set', async () => {
  mock.method(pluginsRepository, 'getVersion', async () => versionRow({ plugin_id: 'vectra.dedupe', declared_action_kinds: [] }));
  const capturedClient = makeFakeClient();
  mock.method(db, 'connect', async () => capturedClient);
  mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'vectra.dedupe', confirmed_action_kinds: [] }),
  );
  mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  const detail = await pluginsService.install(ctx(), 'vectra.dedupe', {
    version: '1.0.0',
    confirmed_action_kinds: [],
  });

  assert.deepEqual(detail.granted_action_kinds, []);
});

test('install rejects 400 when client-supplied confirmed_action_kinds does not match the true declared set (Pitfall 4)', async () => {
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ plugin_id: 'vectra.runworkflow', declared_action_kinds: ['action.workflow.run'] }),
  );
  const insertInstallMock = mock.method(pluginsRepository, 'insertInstall', async () => installRow());

  await assert.rejects(
    pluginsService.install(ctx(), 'vectra.runworkflow', { version: '1.0.0', confirmed_action_kinds: [] }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(insertInstallMock.mock.calls.length, 0);
});

test('install succeeds and runs insertInstall + replaceInstallGrants on the SAME client inside one transaction when confirmed matches declared', async () => {
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ plugin_id: 'vectra.runworkflow', declared_action_kinds: ['action.workflow.run'] }),
  );
  const capturedClient = makeFakeClient();
  const connectMock = mock.method(db, 'connect', async () => capturedClient);
  const insertInstallMock = mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await pluginsService.install(ctx(), 'vectra.runworkflow', {
    version: '1.0.0',
    confirmed_action_kinds: ['action.workflow.run'],
  });

  assert.equal(connectMock.mock.calls.length, 1);
  assert.equal(insertInstallMock.mock.calls.length, 1);
  assert.equal(replaceGrantsMock.mock.calls.length, 1);
  assert.equal(insertInstallMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.equal(replaceGrantsMock.mock.calls[0]!.arguments[0], capturedClient);
});

test('install rejects 404 when the requested version does not exist', async () => {
  mock.method(pluginsRepository, 'getVersion', async () => null);

  await assert.rejects(
    pluginsService.install(ctx(), 'vectra.runworkflow', { version: '9.9.9', confirmed_action_kinds: [] }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
});

test('install rejects 409 when insertInstall returns null (ON CONFLICT no-op — already installed)', async () => {
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ plugin_id: 'vectra.runworkflow', declared_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'insertInstall', async () => null);
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await assert.rejects(
    pluginsService.install(ctx(), 'vectra.runworkflow', {
      version: '1.0.0',
      confirmed_action_kinds: ['action.workflow.run'],
    }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
  assert.equal(replaceGrantsMock.mock.calls.length, 0);
});

test('upgrade succeeds without confirmed_action_kinds and does not touch grants when the declared action set is unchanged', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ version: '2.0.0', declared_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(db, 'connect', async () => makeFakeClient());
  const updateVersionMock = mock.method(pluginsRepository, 'updateInstallVersion', async () =>
    installRow({ pinned_version: '2.0.0', confirmed_action_kinds: ['action.workflow.run'] }),
  );
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  const detail = await pluginsService.upgrade(ctx(), 'install-1', { version: '2.0.0' });

  assert.equal(updateVersionMock.mock.calls.length, 1);
  assert.equal(replaceGrantsMock.mock.calls.length, 0);
  assert.deepEqual(detail.granted_action_kinds, ['action.workflow.run']);
});

test('upgrade rejects 400 and makes zero writes when the declared action set changed and no re-confirmation was supplied (D-04)', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      version: '2.0.0',
      declared_action_kinds: ['action.workflow.run', 'action.notification.create'],
    }),
  );
  const updateVersionMock = mock.method(pluginsRepository, 'updateInstallVersion', async () => installRow());
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await assert.rejects(
    pluginsService.upgrade(ctx(), 'install-1', { version: '2.0.0' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(updateVersionMock.mock.calls.length, 0);
  assert.equal(replaceGrantsMock.mock.calls.length, 0);
});

test('upgrade\'s 400 for a changed-but-unconfirmed action set carries a structured code + details.declared, not just a message string (WR-04)', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      version: '2.0.0',
      declared_action_kinds: ['action.workflow.run', 'action.notification.create'],
    }),
  );

  await assert.rejects(
    pluginsService.upgrade(ctx(), 'install-1', { version: '2.0.0' }),
    (error: unknown) =>
      error instanceof Error &&
      (error as { code?: string }).code === 'action_set_changed' &&
      Array.isArray((error as { details?: { declared?: unknown } }).details?.declared) &&
      (error as { details?: { declared?: string[] } }).details!.declared!.length === 2,
  );
});

test('upgrade succeeds with a matching re-confirmation when the declared action set changed, updating version + grants in one transaction on the same client', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      version: '2.0.0',
      declared_action_kinds: ['action.workflow.run', 'action.notification.create'],
    }),
  );
  const capturedClient = makeFakeClient();
  mock.method(db, 'connect', async () => capturedClient);
  const updateVersionMock = mock.method(pluginsRepository, 'updateInstallVersion', async () =>
    installRow({
      pinned_version: '2.0.0',
      confirmed_action_kinds: ['action.workflow.run', 'action.notification.create'],
    }),
  );
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await pluginsService.upgrade(ctx(), 'install-1', {
    version: '2.0.0',
    confirmed_action_kinds: ['action.workflow.run', 'action.notification.create'],
  });

  assert.equal(updateVersionMock.mock.calls.length, 1);
  assert.equal(replaceGrantsMock.mock.calls.length, 1);
  assert.equal(updateVersionMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.equal(replaceGrantsMock.mock.calls[0]!.arguments[0], capturedClient);
});

test('uninstall rejects with an in-use count and never calls deleteInstall when the plugin is still referenced by programs', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'countProgramsUsingPlugin', async () => 2);
  const deleteInstallMock = mock.method(pluginsRepository, 'deleteInstall', async () => {});

  await assert.rejects(
    pluginsService.uninstall(ctx(), 'install-1'),
    (error: unknown) => error instanceof Error && (error as Error).message.includes('2'),
  );
  assert.equal(deleteInstallMock.mock.calls.length, 0);
});

test('uninstall succeeds and runs countProgramsUsingPlugin + deleteInstall on the SAME client inside one transaction when not in use', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  const capturedClient = makeFakeClient();
  mock.method(db, 'connect', async () => capturedClient);
  const countMock = mock.method(pluginsRepository, 'countProgramsUsingPlugin', async () => 0);
  const deleteInstallMock = mock.method(pluginsRepository, 'deleteInstall', async () => {});

  await pluginsService.uninstall(ctx(), 'install-1');

  assert.equal(countMock.mock.calls.length, 1);
  assert.equal(deleteInstallMock.mock.calls.length, 1);
  assert.equal(countMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.equal(deleteInstallMock.mock.calls[0]!.arguments[0], capturedClient);
});

test('uninstall rejects 404 before any transaction opens when the install does not exist', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => null);
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    pluginsService.uninstall(ctx(), 'missing-install'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  assert.equal(connectMock.mock.calls.length, 0);
});

test('listInstalls calls ensureBuiltinInstalls before listInstalls on the repository (self-heal ordering)', async () => {
  const callOrder: string[] = [];
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {
    callOrder.push('ensureBuiltinInstalls');
  });
  mock.method(pluginsRepository, 'listInstalls', async () => {
    callOrder.push('listInstalls');
    return [];
  });

  await pluginsService.listInstalls(ctx());

  assert.deepEqual(callOrder, ['ensureBuiltinInstalls', 'listInstalls']);
});

test('listAvailable and listVersions both assertCapability(program.build) and reject 403 for a non-authenticated-company context', async () => {
  await assert.rejects(
    pluginsService.listAvailable(ctx({ user: null, companyId: null, roles: [] })),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
  await assert.rejects(
    pluginsService.listVersions(ctx({ user: null, companyId: null, roles: [] }), 'vectra.dedupe'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

// WR-05: AuthorPluginSchema now asserts a minimum structural shape on
// manifest (non-empty settingsSchema/uiSchema arrays, well-formed
// logic.kind/logic.source) — this helper is the one valid baseline every
// authorAndInstall test's manifest is built from.
function authorManifest(overrides: Record<string, unknown> = {}) {
  return {
    id: 'acme.custom',
    title: 'Custom Block',
    version: '1.0.0',
    group: 'process',
    settingsSchema: [],
    uiSchema: [{ node: 'text', text: 'Hello' }],
    logic: { kind: 'transform', source: 'return rows;' },
    ...overrides,
  };
}

function authorBody(overrides: Record<string, unknown> = {}) {
  return {
    pluginId: 'acme.custom',
    manifest: authorManifest(),
    ...overrides,
  };
}

test('authorAndInstall rejects 403 for a context with no company (program.build gate)', async () => {
  await assert.rejects(
    pluginsService.authorAndInstall(ctx({ user: null, companyId: null, roles: [] }), authorBody()),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

test('authorAndInstall calls ensureBuiltinInstalls BEFORE checking for a colliding pluginId (CR-01 self-heal-first ordering)', async () => {
  const callOrder: string[] = [];
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {
    callOrder.push('ensureBuiltinInstalls');
  });
  mock.method(pluginsRepository, 'latestVersionFor', async () => {
    callOrder.push('latestVersionFor');
    return null;
  });
  mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );
  mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.custom', origin_at_install: 'ai', confirmed_action_kinds: [] }),
  );

  await pluginsService.authorAndInstall(ctx(), authorBody());

  assert.deepEqual(callOrder, ['ensureBuiltinInstalls', 'latestVersionFor']);
});

test('authorAndInstall rejects 409 and never calls insertVersion when pluginId already resolves to a visible (e.g. builtin) plugin (CR-01)', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () =>
    versionRow({ plugin_id: 'vectra.dedupe', publisher_company_id: null, origin: 'builtin' }),
  );
  const insertVersionMock = mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'vectra.dedupe', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );

  await assert.rejects(
    pluginsService.authorAndInstall(ctx(), authorBody({ pluginId: 'vectra.dedupe' })),
    (error: unknown) =>
      error instanceof Error &&
      (error as { status?: number }).status === 409 &&
      (error as Error).message.includes('vectra.dedupe'),
  );
  assert.equal(insertVersionMock.mock.calls.length, 0);
});

test('authorAndInstall calls insertVersion with publisherCompanyId equal to the tenant id, never null', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  const insertVersionMock = mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );
  mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.custom', origin_at_install: 'ai', confirmed_action_kinds: [] }),
  );

  await pluginsService.authorAndInstall(ctx(), authorBody());

  assert.equal(insertVersionMock.mock.calls.length, 1);
  assert.equal(
    (insertVersionMock.mock.calls[0]!.arguments[1] as { publisherCompanyId: string | null }).publisherCompanyId,
    'tenant-1',
  );
});

test('authorAndInstall forces origin=ai, version=1.0.0, and overwrites manifest.id/version to the request pluginId regardless of client-sent manifest', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  const insertVersionMock = mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );
  mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.custom', origin_at_install: 'ai', confirmed_action_kinds: [] }),
  );

  await pluginsService.authorAndInstall(
    ctx(),
    authorBody({ manifest: authorManifest({ id: 'stale.mismatched.id' }) }),
  );

  const insertVersionArg = insertVersionMock.mock.calls[0]!.arguments[1] as {
    origin: string;
    version: string;
    manifest: Record<string, unknown>;
  };
  assert.equal(insertVersionArg.origin, 'ai');
  assert.equal(insertVersionArg.version, '1.0.0');
  assert.equal(insertVersionArg.manifest.id, 'acme.custom');
  assert.equal(insertVersionArg.manifest.version, '1.0.0');
});

test('authorAndInstall always forces confirmedActionKinds to [] even when the manifest declares a durableAction (D-09)', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({
      plugin_id: 'acme.custom',
      origin: 'ai',
      publisher_company_id: 'tenant-1',
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  const insertInstallMock = mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.custom', origin_at_install: 'ai', confirmed_action_kinds: [] }),
  );

  await pluginsService.authorAndInstall(
    ctx(),
    authorBody({
      manifest: authorManifest({ durableAction: { kind: 'action.workflow.run' } }),
    }),
  );

  assert.deepEqual(
    (insertInstallMock.mock.calls[0]!.arguments[1] as { confirmedActionKinds: string[] }).confirmedActionKinds,
    [],
  );
});

test('authorAndInstall runs insertVersion + insertInstall on the SAME client inside one transaction', async () => {
  const capturedClient = makeFakeClient();
  const connectMock = mock.method(db, 'connect', async () => capturedClient);
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  const insertVersionMock = mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );
  const insertInstallMock = mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.custom', origin_at_install: 'ai', confirmed_action_kinds: [] }),
  );

  await pluginsService.authorAndInstall(ctx(), authorBody());

  assert.equal(connectMock.mock.calls.length, 1);
  assert.equal(insertVersionMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.equal(insertInstallMock.mock.calls[0]!.arguments[0], capturedClient);
});

test('authorAndInstall never calls replaceInstallGrants — zero grant rows for an AI-authored install', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );
  mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.custom', origin_at_install: 'ai', confirmed_action_kinds: [] }),
  );
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await pluginsService.authorAndInstall(ctx(), authorBody());

  assert.equal(replaceGrantsMock.mock.calls.length, 0);
});

test('authorAndInstall rolls back and rejects 409 when insertInstall returns null (already installed)', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );
  mock.method(pluginsRepository, 'insertInstall', async () => null);
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await assert.rejects(
    pluginsService.authorAndInstall(ctx(), authorBody()),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
  assert.equal(replaceGrantsMock.mock.calls.length, 0);
});

test('authorAndInstall translates a 23505 unique-violation from insertVersion into a 409 mentioning the plugin id (D-13 race-safety net)', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  mock.method(pluginsRepository, 'insertVersion', async () => {
    const err = new Error('duplicate key value violates unique constraint') as Error & { code?: string };
    err.code = '23505';
    throw err;
  });

  await assert.rejects(
    pluginsService.authorAndInstall(ctx(), authorBody()),
    (error: unknown) =>
      error instanceof Error &&
      (error as { status?: number }).status === 409 &&
      (error as Error).message.includes('acme.custom'),
  );
});

test('authorAndInstall passes insertVersion exactly the documented key set — no phase-38-only extra field (AIP-02 structural proof)', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'ensureBuiltinInstalls', async () => {});
  mock.method(pluginsRepository, 'latestVersionFor', async () => null);
  const insertVersionMock = mock.method(pluginsRepository, 'insertVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', origin: 'ai', publisher_company_id: 'tenant-1' }),
  );
  mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.custom', origin_at_install: 'ai', confirmed_action_kinds: [] }),
  );

  await pluginsService.authorAndInstall(ctx(), authorBody());

  assert.deepEqual(
    Object.keys(insertVersionMock.mock.calls[0]!.arguments[1] as object).sort(),
    [
      'publisherCompanyId',
      'pluginId',
      'version',
      'origin',
      'title',
      'manifest',
      'declaredActionKinds',
      'createdBy',
    ].sort(),
  );
});

test('authorAndInstall rejects 400 and never opens a transaction when manifest.durableAction.kind is not in the closed ACTION_KINDS vocabulary (WR-03)', async () => {
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    pluginsService.authorAndInstall(
      ctx(),
      authorBody({ manifest: authorManifest({ durableAction: { kind: 'action.totally.made.up' } }) }),
    ),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(connectMock.mock.calls.length, 0);
});

test('authorAndInstall rejects 400 and never opens a transaction when manifest.uiSchema is missing/empty (WR-05 minimum structural shape)', async () => {
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    pluginsService.authorAndInstall(ctx(), authorBody({ manifest: authorManifest({ uiSchema: [] }) })),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(connectMock.mock.calls.length, 0);
});

test('authorAndInstall rejects 400 and never opens a transaction when manifest.logic is malformed (WR-05 minimum structural shape)', async () => {
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    pluginsService.authorAndInstall(
      ctx(),
      authorBody({ manifest: authorManifest({ logic: { kind: 'not-a-real-kind', source: '' } }) }),
    ),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(connectMock.mock.calls.length, 0);
});

test('grantCapabilities rejects 403 for a non-admin context (same gate as install/upgrade/uninstall)', async () => {
  await assert.rejects(
    pluginsService.grantCapabilities(ctx({ roles: [] }), 'install-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

test('grantCapabilities rejects 404 before any transaction opens when the install does not exist', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => null);
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    pluginsService.grantCapabilities(ctx(), 'missing-install'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  assert.equal(connectMock.mock.calls.length, 0);
});

test('grantCapabilities rejects 404 when the install\'s pinned version no longer resolves', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({ plugin_id: 'acme.custom', pinned_version: '1.0.0', confirmed_action_kinds: [] }),
  );
  mock.method(pluginsRepository, 'getVersion', async () => null);
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    pluginsService.grantCapabilities(ctx(), 'install-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  assert.equal(connectMock.mock.calls.length, 0);
});

test('grantCapabilities always writes the server-derived declared_action_kinds from the stored version row, never client input', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({ plugin_id: 'acme.custom', pinned_version: '1.0.0', pinned_version_id: 'version-1', confirmed_action_kinds: [] }),
  );
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', declared_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(db, 'connect', async () => makeFakeClient());
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});
  mock.method(pluginsRepository, 'updateInstallVersion', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );

  await pluginsService.grantCapabilities(ctx(), 'install-1');

  assert.deepEqual(
    (replaceGrantsMock.mock.calls[0]!.arguments[1] as { actionKinds: string[] }).actionKinds,
    ['action.workflow.run'],
  );
});

test('grantCapabilities runs replaceInstallGrants + updateInstallVersion on the SAME client inside one transaction', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({ plugin_id: 'acme.custom', pinned_version: '1.0.0', pinned_version_id: 'version-1', confirmed_action_kinds: [] }),
  );
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', declared_action_kinds: ['action.workflow.run'] }),
  );
  const capturedClient = makeFakeClient();
  mock.method(db, 'connect', async () => capturedClient);
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});
  const updateVersionMock = mock.method(pluginsRepository, 'updateInstallVersion', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );

  await pluginsService.grantCapabilities(ctx(), 'install-1');

  assert.equal(replaceGrantsMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.equal(updateVersionMock.mock.calls[0]!.arguments[0], capturedClient);
});

// ── submitForReview() ────────────────────────────────────────────────────

test('submitForReview rejects 404 when findInstallById returns null', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => null);

  await assert.rejects(
    pluginsService.submitForReview(ctx(), 'missing-install'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
});

test('submitForReview rejects 404 when getVersion returns null', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () => null);

  await assert.rejects(
    pluginsService.submitForReview(ctx(), 'install-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
});

test('submitForReview rejects 403 when version.publisher_company_id !== tenantId', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ publisher_company_id: 'other-tenant', status: 'draft' }),
  );

  await assert.rejects(
    pluginsService.submitForReview(ctx(), 'install-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

test('submitForReview rejects 409 when version.status !== draft', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ publisher_company_id: 'tenant-1', status: 'submitted' }),
  );

  await assert.rejects(
    pluginsService.submitForReview(ctx(), 'install-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
});

test('submitForReview auto-approves a patch release with an unchanged action set', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'draft',
      version_major: 1,
      version_minor: 2,
      version_patch: 1,
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  mock.method(pluginsRepository, 'latestPublishedVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'published',
      version_major: 1,
      version_minor: 2,
      version_patch: 0,
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  const markPublishedMock = mock.method(pluginsRepository, 'markPublished', async () =>
    versionRow({ status: 'published' }),
  );
  const markSubmittedMock = mock.method(pluginsRepository, 'markSubmitted', async () => versionRow());

  await pluginsService.submitForReview(ctx(), 'install-1');

  assert.equal(markPublishedMock.mock.calls.length, 1);
  assert.deepEqual(markPublishedMock.mock.calls[0]!.arguments[1], {
    reviewedBy: null,
    reviewedByEmail: null,
    reviewReason: 'auto: patch release, no action-set change',
  });
  assert.equal(markSubmittedMock.mock.calls.length, 0);
});

test('submitForReview requires human review when the action set changed on an otherwise-patch release', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'draft',
      version_major: 1,
      version_minor: 2,
      version_patch: 1,
      declared_action_kinds: ['action.notification.create'],
    }),
  );
  mock.method(pluginsRepository, 'latestPublishedVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'published',
      version_major: 1,
      version_minor: 2,
      version_patch: 0,
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  const markPublishedMock = mock.method(pluginsRepository, 'markPublished', async () =>
    versionRow({ status: 'published' }),
  );
  const markSubmittedMock = mock.method(pluginsRepository, 'markSubmitted', async () =>
    versionRow({ status: 'submitted' }),
  );

  await pluginsService.submitForReview(ctx(), 'install-1');

  assert.equal(markSubmittedMock.mock.calls.length, 1);
  assert.equal(markPublishedMock.mock.calls.length, 0);
});

test('submitForReview requires human review on a minor/major bump even with an unchanged action set', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'draft',
      version_major: 1,
      version_minor: 3,
      version_patch: 0,
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  mock.method(pluginsRepository, 'latestPublishedVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'published',
      version_major: 1,
      version_minor: 2,
      version_patch: 0,
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  const markPublishedMock = mock.method(pluginsRepository, 'markPublished', async () =>
    versionRow({ status: 'published' }),
  );
  const markSubmittedMock = mock.method(pluginsRepository, 'markSubmitted', async () =>
    versionRow({ status: 'submitted' }),
  );

  await pluginsService.submitForReview(ctx(), 'install-1');

  assert.equal(markSubmittedMock.mock.calls.length, 1);
  assert.equal(markPublishedMock.mock.calls.length, 0);
});

test('submitForReview always human-gates the first-ever publish, regardless of the submitted version\'s own numbers (MKT-02)', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'draft',
      version_major: 1,
      version_minor: 0,
      version_patch: 0,
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  mock.method(pluginsRepository, 'latestPublishedVersion', async () => null);
  const markPublishedMock = mock.method(pluginsRepository, 'markPublished', async () =>
    versionRow({ status: 'published' }),
  );
  const markSubmittedMock = mock.method(pluginsRepository, 'markSubmitted', async () =>
    versionRow({ status: 'submitted' }),
  );

  await pluginsService.submitForReview(ctx(), 'install-1');

  assert.equal(markSubmittedMock.mock.calls.length, 1);
  assert.equal(markPublishedMock.mock.calls.length, 0);
});

test('submitForReview rejects 409 when markSubmitted returns null (race — already transitioned out of draft)', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () => installRow());
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({
      publisher_company_id: 'tenant-1',
      status: 'draft',
      version_major: 1,
      version_minor: 0,
      version_patch: 0,
      declared_action_kinds: [],
    }),
  );
  mock.method(pluginsRepository, 'latestPublishedVersion', async () => null);
  mock.method(pluginsRepository, 'markSubmitted', async () => null);

  await assert.rejects(
    pluginsService.submitForReview(ctx(), 'install-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
});

test('grantCapabilities calls updateInstallVersion with the install\'s EXISTING pinnedVersion/pinnedVersionId unchanged (D-10 — not a version bump)', async () => {
  mock.method(pluginsRepository, 'findInstallById', async () =>
    installRow({
      plugin_id: 'acme.custom',
      pinned_version: '1.0.0',
      pinned_version_id: 'version-1',
      confirmed_action_kinds: [],
    }),
  );
  mock.method(pluginsRepository, 'getVersion', async () =>
    versionRow({ plugin_id: 'acme.custom', declared_action_kinds: ['action.workflow.run'] }),
  );
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});
  const updateVersionMock = mock.method(pluginsRepository, 'updateInstallVersion', async () =>
    installRow({ confirmed_action_kinds: ['action.workflow.run'] }),
  );

  await pluginsService.grantCapabilities(ctx(), 'install-1');

  const updateArg = updateVersionMock.mock.calls[0]!.arguments[1] as {
    pinnedVersion: string;
    pinnedVersionId: string;
  };
  assert.equal(updateArg.pinnedVersion, '1.0.0');
  assert.equal(updateArg.pinnedVersionId, 'version-1');
});

// ── approve() / reject() / revoke() / listReviewQueue() / listPublishedCatalog() ──

test('approve calls requireMarketplaceReviewer first — a rejection short-circuits with zero repository calls', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => {
    throw new AppError(403, 'Forbidden');
  });
  const findVersionMock = mock.method(pluginsRepository, 'findVersionById', async () => versionRow());
  const markPublishedMock = mock.method(pluginsRepository, 'markPublished', async () => versionRow());

  await assert.rejects(
    pluginsService.approve(ctx(), 'version-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
  assert.equal(findVersionMock.mock.calls.length, 0);
  assert.equal(markPublishedMock.mock.calls.length, 0);
});

test('approve rejects 404 when findVersionById returns null, and 409 when status !== submitted', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  mock.method(pluginsRepository, 'findVersionById', async () => null);

  await assert.rejects(
    pluginsService.approve(ctx(), 'version-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );

  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'draft' }));
  await assert.rejects(
    pluginsService.approve(ctx(), 'version-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
});

test('approve calls markPublished with the resolved reviewer email — never ctx.user.id or another value', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'submitted' }));
  const markPublishedMock = mock.method(pluginsRepository, 'markPublished', async () =>
    versionRow({ status: 'published' }),
  );

  await pluginsService.approve(ctx(), 'version-1');

  assert.deepEqual(markPublishedMock.mock.calls[0]!.arguments[1], {
    reviewedBy: 'user-1',
    reviewedByEmail: 'reviewer@example.com',
    reviewReason: null,
  });
});

test('reject rejects 400 when ReviewDecisionSchema.safeParse fails on an empty/missing reason', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');

  await assert.rejects(
    pluginsService.reject(ctx(), 'version-1', { reason: '' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  await assert.rejects(
    pluginsService.reject(ctx(), 'version-1', {}),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
});

test('reject calls requireMarketplaceReviewer first, enforces status === submitted, and calls markRejected', async () => {
  const reviewerMock = mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => {
    throw new AppError(403, 'Forbidden');
  });
  const findVersionMock = mock.method(pluginsRepository, 'findVersionById', async () => versionRow());

  await assert.rejects(
    pluginsService.reject(ctx(), 'version-1', { reason: 'bad' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
  assert.equal(findVersionMock.mock.calls.length, 0);
  assert.equal(reviewerMock.mock.calls.length, 1);

  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'draft' }));
  await assert.rejects(
    pluginsService.reject(ctx(), 'version-1', { reason: 'bad' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );

  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'submitted' }));
  const markRejectedMock = mock.method(pluginsRepository, 'markRejected', async () =>
    versionRow({ status: 'rejected' }),
  );
  await pluginsService.reject(ctx(), 'version-1', { reason: 'bad manifest' });
  assert.deepEqual(markRejectedMock.mock.calls[0]!.arguments[1], {
    reviewedBy: 'user-1',
    reviewedByEmail: 'reviewer@example.com',
    reason: 'bad manifest',
  });
});

test('reject rejects 409 when markRejected returns null (race — reviewed by another request)', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'submitted' }));
  mock.method(pluginsRepository, 'markRejected', async () => null);

  await assert.rejects(
    pluginsService.reject(ctx(), 'version-1', { reason: 'bad' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
});

test('revoke requires a non-empty reason, rejects 409 when status !== published, and calls markRevoked', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');

  await assert.rejects(
    pluginsService.revoke(ctx(), 'version-1', { reason: '' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );

  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'draft' }));
  await assert.rejects(
    pluginsService.revoke(ctx(), 'version-1', { reason: 'fraud' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );

  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'published' }));
  const markRevokedMock = mock.method(pluginsRepository, 'markRevoked', async () =>
    versionRow({ status: 'revoked' }),
  );
  await pluginsService.revoke(ctx(), 'version-1', { reason: 'fraud' });
  assert.deepEqual(markRevokedMock.mock.calls[0]!.arguments[1], {
    reviewedBy: 'user-1',
    reviewedByEmail: 'reviewer@example.com',
    reason: 'fraud',
  });
});

test('revoke never calls replaceInstallGrants under any code path (D-10 regression guard)', async () => {
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  // Success path.
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'published' }));
  mock.method(pluginsRepository, 'markRevoked', async () => versionRow({ status: 'revoked' }));
  await pluginsService.revoke(ctx(), 'version-1', { reason: 'fraud' });

  // Guard-rejection path (404).
  mock.method(pluginsRepository, 'findVersionById', async () => null);
  await assert.rejects(pluginsService.revoke(ctx(), 'missing', { reason: 'fraud' }));

  // Guard-rejection path (409 — wrong status).
  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'draft' }));
  await assert.rejects(pluginsService.revoke(ctx(), 'version-1', { reason: 'fraud' }));

  // Error path (markRevoked races to null).
  mock.method(pluginsRepository, 'findVersionById', async () => versionRow({ status: 'published' }));
  mock.method(pluginsRepository, 'markRevoked', async () => null);
  await assert.rejects(pluginsService.revoke(ctx(), 'version-1', { reason: 'fraud' }));

  assert.equal(replaceGrantsMock.mock.calls.length, 0);
});

test('listReviewQueue calls requireMarketplaceReviewer first, then returns listReviewQueue()\'s result unmodified', async () => {
  const reviewerMock = mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  const queueRows = [versionRow({ status: 'submitted' })] as unknown as ReturnType<typeof pluginsRepository.listReviewQueue> extends Promise<infer T> ? T : never;
  const listMock = mock.method(pluginsRepository, 'listReviewQueue', async () => queueRows);

  const result = await pluginsService.listReviewQueue(ctx());

  assert.equal(reviewerMock.mock.calls.length, 1);
  assert.equal(result, queueRows);
  assert.equal(listMock.mock.calls.length, 1);
});

test('listPublishedCatalog calls requireMarketplaceReviewer first, then returns listPublishedCatalog()\'s result unmodified', async () => {
  const reviewerMock = mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  const catalogRows = [versionRow({ status: 'published' })] as unknown as ReturnType<typeof pluginsRepository.listPublishedCatalog> extends Promise<infer T> ? T : never;
  const listMock = mock.method(pluginsRepository, 'listPublishedCatalog', async () => catalogRows);

  const result = await pluginsService.listPublishedCatalog(ctx());

  assert.equal(reviewerMock.mock.calls.length, 1);
  assert.equal(result, catalogRows);
  assert.equal(listMock.mock.calls.length, 1);
});

// ── exportCatalog() / importCatalog() / getLastSyncedAt() ───────────────

function bundleVersion(overrides: Record<string, unknown> = {}) {
  return {
    publisher_company_id: '123e4567-e89b-12d3-a456-426614174000',
    publisher_company_name: 'Acme Co',
    plugin_id: 'acme.custom',
    version: '1.0.0',
    version_major: 1,
    version_minor: 0,
    version_patch: 0,
    origin: 'marketplace',
    title: 'Custom Block',
    manifest: {},
    declared_action_kinds: [],
    status: 'published',
    published_at: '2026-01-01T00:00:00.000Z',
    reviewed_by_email: 'reviewer@example.com',
    review_reason: null,
    ...overrides,
  };
}

function validBundle(overrides: Record<string, unknown> = {}) {
  return {
    schema_version: 1,
    exported_at: '2026-01-01T00:00:00.000Z',
    exported_by_email: 'reviewer@example.com',
    versions: [bundleVersion()],
    ...overrides,
  };
}

test('exportCatalog calls requireMarketplaceReviewer first (short-circuit assertion)', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => {
    throw new AppError(403, 'Forbidden');
  });
  const exportMock = mock.method(pluginsRepository, 'exportCatalog', async () => []);

  await assert.rejects(
    pluginsService.exportCatalog(ctx()),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
  assert.equal(exportMock.mock.calls.length, 0);
});

test('exportCatalog returns schema_version/exported_at/exported_by_email plus the repository\'s versions mapped 1:1', async () => {
  mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  const versions = [bundleVersion()];
  mock.method(pluginsRepository, 'exportCatalog', async () => versions as never);

  const result = await pluginsService.exportCatalog(ctx());

  assert.equal(result.schema_version, 1);
  assert.equal(typeof result.exported_at, 'string');
  assert.equal(result.exported_by_email, 'reviewer@example.com');
  assert.equal(result.versions, versions);
});

test('importCatalog rejects 403 when allowsCatalogImport is false, before parsing body or opening a transaction', async () => {
  const connectMock = mock.method(db, 'connect', async () => makeFakeClient());

  await assert.rejects(
    pluginsService.importCatalog(
      ctx({ deploymentCapabilities: { ...ctx().deploymentCapabilities, allowsCatalogImport: false } }),
      // Malformed body — if the 403 check did not run FIRST, this would
      // instead fail with a 400 from ImportBundleSchema.safeParse, proving
      // the ordering.
      { schema_version: 999, not: 'a valid bundle' },
    ),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
  assert.equal(connectMock.mock.calls.length, 0);
});

test('importCatalog gates with assertCapability(workspace.admin) in addition to the deployment-mode check', async () => {
  await assert.rejects(
    pluginsService.importCatalog(
      ctx({
        roles: [],
        deploymentCapabilities: { ...ctx().deploymentCapabilities, allowsCatalogImport: true },
      }),
      validBundle(),
    ),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

test('importCatalog rejects 400 when ImportBundleSchema.safeParse fails, with allowsCatalogImport true', async () => {
  await assert.rejects(
    pluginsService.importCatalog(
      ctx({ deploymentCapabilities: { ...ctx().deploymentCapabilities, allowsCatalogImport: true } }),
      { schema_version: 2 },
    ),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
});

test('importCatalog runs importCatalog + recordSyncLog on the SAME client inside one transaction', async () => {
  const capturedClient = makeFakeClient();
  const connectMock = mock.method(db, 'connect', async () => capturedClient);
  const importMock = mock.method(pluginsRepository, 'importCatalog', async () => ({ imported: 1, skipped: 0 }));
  const recordSyncLogMock = mock.method(pluginsRepository, 'recordSyncLog', async () => {});

  await pluginsService.importCatalog(
    ctx({ deploymentCapabilities: { ...ctx().deploymentCapabilities, allowsCatalogImport: true } }),
    validBundle(),
  );

  assert.equal(connectMock.mock.calls.length, 1);
  assert.equal(importMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.equal(recordSyncLogMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.deepEqual(recordSyncLogMock.mock.calls[0]!.arguments[1], {
    importedBy: 'user-1',
    bundleExportedAt: '2026-01-01T00:00:00.000Z',
    versionsImported: 1,
    versionsSkipped: 0,
  });
});

test('importCatalog returns pluginsRepository.importCatalog()\'s { imported, skipped } result unmodified', async () => {
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'importCatalog', async () => ({ imported: 2, skipped: 1 }));
  mock.method(pluginsRepository, 'recordSyncLog', async () => {});

  const result = await pluginsService.importCatalog(
    ctx({ deploymentCapabilities: { ...ctx().deploymentCapabilities, allowsCatalogImport: true } }),
    validBundle(),
  );

  assert.deepEqual(result, { imported: 2, skipped: 1 });
});

test('getLastSyncedAt requires only assertCapability(program.build) and returns getLastSyncedAt()\'s result unmodified — never reviewer-gated', async () => {
  const reviewerMock = mock.method(marketplaceReviewer, 'requireMarketplaceReviewer', async () => 'reviewer@example.com');
  const lastSynced = new Date('2026-01-01T00:00:00.000Z');
  mock.method(pluginsRepository, 'getLastSyncedAt', async () => lastSynced);

  const result = await pluginsService.getLastSyncedAt(ctx());

  assert.equal(result, lastSynced);
  assert.equal(reviewerMock.mock.calls.length, 0);

  await assert.rejects(
    pluginsService.getLastSyncedAt(ctx({ user: null, companyId: null, roles: [] })),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 403,
  );
});

// ── installFromCatalog() (D-06) ──────────────────────────────────────────

test('installFromCatalog rejects 400 when InstallFromCatalogSchema.safeParse fails', async () => {
  await assert.rejects(
    pluginsService.installFromCatalog(ctx(), 'version-1', { confirmed_action_kinds: 'not-an-array' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  await assert.rejects(
    pluginsService.installFromCatalog(ctx(), 'version-1', {}),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
});

test('installFromCatalog rejects 404 when getVersionById returns null', async () => {
  mock.method(pluginsRepository, 'getVersionById', async () => null);

  await assert.rejects(
    pluginsService.installFromCatalog(ctx(), 'version-1', { confirmed_action_kinds: [] }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
});

test('installFromCatalog rejects 409 when the resolved version status !== published', async () => {
  mock.method(pluginsRepository, 'getVersionById', async () => versionRow({ status: 'draft' }));

  await assert.rejects(
    pluginsService.installFromCatalog(ctx(), 'version-1', { confirmed_action_kinds: [] }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
});

test('installFromCatalog rejects 400 when confirmed_action_kinds does not exactly match declared_action_kinds', async () => {
  mock.method(pluginsRepository, 'getVersionById', async () =>
    versionRow({ status: 'published', declared_action_kinds: ['action.workflow.run'] }),
  );

  await assert.rejects(
    pluginsService.installFromCatalog(ctx(), 'version-1', { confirmed_action_kinds: [] }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
});

test('installFromCatalog calls insertInstall + replaceInstallGrants on the SAME client inside one transaction on success', async () => {
  mock.method(pluginsRepository, 'getVersionById', async () =>
    versionRow({
      id: 'version-9',
      plugin_id: 'acme.remote',
      version: '1.0.0',
      origin: 'marketplace',
      status: 'published',
      declared_action_kinds: ['action.workflow.run'],
    }),
  );
  const capturedClient = makeFakeClient();
  const connectMock = mock.method(db, 'connect', async () => capturedClient);
  const insertInstallMock = mock.method(pluginsRepository, 'insertInstall', async () =>
    installRow({ plugin_id: 'acme.remote', pinned_version_id: 'version-9', confirmed_action_kinds: ['action.workflow.run'] }),
  );
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await pluginsService.installFromCatalog(ctx(), 'version-9', {
    confirmed_action_kinds: ['action.workflow.run'],
  });

  assert.equal(connectMock.mock.calls.length, 1);
  assert.deepEqual(insertInstallMock.mock.calls[0]!.arguments[1], {
    tenantId: 'tenant-1',
    pluginId: 'acme.remote',
    pinnedVersion: '1.0.0',
    pinnedVersionId: 'version-9',
    originAtInstall: 'marketplace',
    confirmedActionKinds: ['action.workflow.run'],
    installedBy: 'user-1',
  });
  assert.equal(insertInstallMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.equal(replaceGrantsMock.mock.calls[0]!.arguments[0], capturedClient);
  assert.deepEqual(
    (replaceGrantsMock.mock.calls[0]!.arguments[1] as { actionKinds: string[] }).actionKinds,
    ['action.workflow.run'],
  );
});

test('installFromCatalog rejects 409 when insertInstall returns null (already installed)', async () => {
  mock.method(pluginsRepository, 'getVersionById', async () =>
    versionRow({ status: 'published', declared_action_kinds: [] }),
  );
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'insertInstall', async () => null);
  const replaceGrantsMock = mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await assert.rejects(
    pluginsService.installFromCatalog(ctx(), 'version-1', { confirmed_action_kinds: [] }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 409,
  );
  assert.equal(replaceGrantsMock.mock.calls.length, 0);
});

test('installFromCatalog resolves exclusively via getVersionById(tenantId, versionId) — getVersion (plugin_id-string lookup) is never called (collision-safety regression guard)', async () => {
  const getVersionByIdMock = mock.method(pluginsRepository, 'getVersionById', async () =>
    versionRow({ status: 'published', declared_action_kinds: [] }),
  );
  const getVersionMock = mock.method(pluginsRepository, 'getVersion', async () => versionRow());
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'insertInstall', async () => installRow({ confirmed_action_kinds: [] }));
  mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  await pluginsService.installFromCatalog(ctx(), 'version-1', { confirmed_action_kinds: [] });

  assert.equal(getVersionByIdMock.mock.calls.length, 1);
  assert.deepEqual(getVersionByIdMock.mock.calls[0]!.arguments, ['tenant-1', 'version-1']);
  assert.equal(getVersionMock.mock.calls.length, 0);
});

test('installFromCatalog returns a PluginInstallDetail-shaped object with pinned_version_status: published and revoked_reason: null on success', async () => {
  mock.method(pluginsRepository, 'getVersionById', async () =>
    versionRow({ status: 'published', declared_action_kinds: [] }),
  );
  mock.method(db, 'connect', async () => makeFakeClient());
  mock.method(pluginsRepository, 'insertInstall', async () => installRow({ confirmed_action_kinds: [] }));
  mock.method(pluginsRepository, 'replaceInstallGrants', async () => {});

  const detail = await pluginsService.installFromCatalog(ctx(), 'version-1', { confirmed_action_kinds: [] });

  assert.equal(detail.pinned_version_status, 'published');
  assert.equal(detail.revoked_reason, null);
});
