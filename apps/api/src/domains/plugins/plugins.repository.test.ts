import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { pluginsRepository } from './plugins.repository';
import type { PluginInstallRow, PluginVersionRow } from './plugins.types';

afterEach(() => {
  mock.restoreAll();
});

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
    title: 'Deduplicate rows',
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
    plugin_id: 'vectra.dedupe',
    pinned_version: '1.0.0',
    pinned_version_id: 'version-1',
    origin_at_install: 'builtin',
    confirmed_action_kinds: [],
    installed_by: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

// Test 1
test('listVisiblePlugins issues one DISTINCT ON query routed through plugin_versions_visible(), semver-ordered', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    capturedParams = params;
    return { rows: [versionRow()] };
  });

  const result = await pluginsRepository.listVisiblePlugins('tenant-1');

  assert.match(capturedSql, /FROM plugin_versions_visible\(\$1\)/);
  assert.match(capturedSql, /DISTINCT ON \(publisher_company_id, plugin_id\)/);
  assert.match(capturedSql, /version_major DESC, version_minor DESC, version_patch DESC/);
  assert.doesNotMatch(capturedSql, /ORDER BY version DESC/);
  assert.doesNotMatch(capturedSql, /publisher_company_id IS NULL/);
  assert.deepEqual(capturedParams, ['tenant-1']);
  assert.equal(result.length, 1);
});

// Plan 39-03 Task 1, Tests 1-7
test('39-03 Task 1: listVisiblePlugins/getVersion/latestVersionFor/listVersions/getVersionById all route through plugin_versions_visible() with no hand-duplicated predicate', async () => {
  const calls: { sql: string; params: unknown[] }[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    return { rows: [versionRow()] };
  });

  // Test 1
  await pluginsRepository.listVisiblePlugins('tenant-1');
  assert.match(calls[0].sql, /FROM plugin_versions_visible\(\$1\)/);
  assert.doesNotMatch(calls[0].sql, /FROM plugin_versions\s+WHERE/);

  // Test 2
  assert.match(calls[0].sql, /DISTINCT ON \(publisher_company_id, plugin_id\)/);
  assert.doesNotMatch(calls[0].sql, /DISTINCT ON \(plugin_id\)/);

  // Test 3
  await pluginsRepository.getVersion('tenant-1', 'vectra.dedupe', '1.0.0');
  assert.match(calls[1].sql, /FROM plugin_versions_visible\(\$1\)/);
  assert.deepEqual(calls[1].params, ['tenant-1', 'vectra.dedupe', '1.0.0']);

  // Test 4
  await pluginsRepository.latestVersionFor('tenant-1', 'vectra.dedupe');
  await pluginsRepository.listVersions('tenant-1', 'vectra.dedupe');
  assert.match(calls[2].sql, /FROM plugin_versions_visible\(\$1\)/);
  assert.match(calls[3].sql, /FROM plugin_versions_visible\(\$1\)/);

  // Test 5 - none of the 4 rewritten methods' SQL contains the hand-duplicated predicate
  for (const call of calls.slice(0, 4)) {
    assert.doesNotMatch(call.sql, /publisher_company_id IS NULL/);
  }

  // Test 6
  await pluginsRepository.getVersionById('tenant-1', 'version-1');
  const lastCall = calls[calls.length - 1];
  assert.match(lastCall.sql, /FROM plugin_versions_visible\(\$1\)\s+WHERE id = \$2/);
  assert.deepEqual(lastCall.params, ['tenant-1', 'version-1']);
});

// Test 7
test('getVersionById returns rows[0] ?? null', async () => {
  mock.method(db, 'query', async () => ({ rows: [] }));
  const empty = await pluginsRepository.getVersionById('tenant-1', 'missing-id');
  assert.equal(empty, null);
  mock.restoreAll();

  mock.method(db, 'query', async () => ({ rows: [versionRow({ id: 'version-1' })] }));
  const found = await pluginsRepository.getVersionById('tenant-1', 'version-1');
  assert.equal(found?.id, 'version-1');
});

// Test 2
test('latestVersionFor returns null on zero rows and the row on a single match', async () => {
  mock.method(db, 'query', async () => ({ rows: [] }));
  const empty = await pluginsRepository.latestVersionFor('tenant-1', 'vectra.runworkflow');
  assert.equal(empty, null);
  mock.restoreAll();

  mock.method(db, 'query', async () => ({ rows: [versionRow({ plugin_id: 'vectra.runworkflow' })] }));
  const found = await pluginsRepository.latestVersionFor('tenant-1', 'vectra.runworkflow');
  assert.deepEqual(found, versionRow({ plugin_id: 'vectra.runworkflow' }));
});

test('getVersion and listVersions apply the same centralized visibility function and semver ordering', async () => {
  const calls: string[] = [];
  mock.method(db, 'query', async (sql: string) => {
    calls.push(sql);
    return { rows: [versionRow()] };
  });

  await pluginsRepository.getVersion('tenant-1', 'vectra.dedupe', '1.0.0');
  await pluginsRepository.listVersions('tenant-1', 'vectra.dedupe');

  assert.match(calls[0], /FROM plugin_versions_visible\(\$1\)/);
  assert.match(calls[1], /FROM plugin_versions_visible\(\$1\)/);
  assert.match(calls[1], /version_major DESC, version_minor DESC, version_patch DESC/);
});

// Tests 3 + 4
test('listInstalls issues exactly 2 SQL statements regardless of row count, tenant-scoped, computes update_available_version, batches grants (no N+1)', async () => {
  const calls: { sql: string; params: unknown[] }[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    if (/FROM plugin_installs pi/.test(sql)) {
      return {
        rows: [
          {
            ...installRow({ id: 'install-1', plugin_id: 'vectra.dedupe', pinned_version: '1.0.0' }),
            manifest: { id: 'vectra.dedupe' },
            latest_version: '1.0.0',
          },
          {
            ...installRow({ id: 'install-2', plugin_id: 'vectra.wordcount', pinned_version: '1.0.0' }),
            manifest: { id: 'vectra.wordcount' },
            latest_version: '2.0.0',
          },
        ],
      };
    }
    return { rows: [{ plugin_install_id: 'install-1', kinds: ['action.workflow.run'] }] };
  });

  const result = await pluginsRepository.listInstalls('tenant-1');

  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /WHERE pi\.tenant_id = \$1/);
  assert.match(calls[0].sql, /JOIN plugin_versions pv ON pv\.id = pi\.pinned_version_id/);
  assert.deepEqual(calls[0].params, ['tenant-1']);
  assert.match(calls[1].sql, /plugin_install_id = ANY\(\$1::uuid\[\]\)/);
  assert.deepEqual(calls[1].params, [['install-1', 'install-2']]);

  assert.equal(result.length, 2);
  assert.equal(result[0].update_available_version, null);
  assert.equal(result[1].update_available_version, '2.0.0');
  assert.deepEqual(result[0].granted_action_kinds, ['action.workflow.run']);
  assert.deepEqual(result[1].granted_action_kinds, []);
});

test('findInstallById is tenant-scoped', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    capturedParams = params;
    return { rows: [installRow()] };
  });

  const result = await pluginsRepository.findInstallById('tenant-1', 'install-1');

  assert.match(capturedSql, /WHERE id = \$1 AND tenant_id = \$2/);
  assert.deepEqual(capturedParams, ['install-1', 'tenant-1']);
  assert.equal(result?.id, 'install-1');
});

// Test 5
test('insertInstall runs on the passed-in client (never db.query) and returns null on ON CONFLICT DO NOTHING no-op', async () => {
  let ranOnDb = false;
  mock.method(db, 'query', async () => {
    ranOnDb = true;
    return { rows: [] };
  });

  let capturedSql = '';
  const fakeClient = {
    query: async (sql: string) => {
      capturedSql = sql;
      return { rows: [] };
    },
  } as unknown as PoolClient;

  const result = await pluginsRepository.insertInstall(fakeClient, {
    tenantId: 'tenant-1',
    pluginId: 'vectra.dedupe',
    pinnedVersion: '1.0.0',
    pinnedVersionId: 'version-1',
    originAtInstall: 'builtin',
    confirmedActionKinds: [],
    installedBy: null,
  });

  assert.equal(result, null);
  assert.match(capturedSql, /INSERT INTO plugin_installs/);
  assert.match(capturedSql, /ON CONFLICT \(tenant_id, plugin_id\) DO NOTHING/);
  assert.match(capturedSql, /RETURNING \*/);
  assert.equal(ranOnDb, false);
});

// insertVersion tests (Plan 38-01)
test('insertVersion runs on the passed-in client (never db.query)', async () => {
  let ranOnDb = false;
  mock.method(db, 'query', async () => {
    ranOnDb = true;
    return { rows: [] };
  });

  const fakeClient = {
    query: async () => ({ rows: [versionRow({ publisher_company_id: 'tenant-1' })] }),
  } as unknown as PoolClient;

  await pluginsRepository.insertVersion(fakeClient, {
    publisherCompanyId: 'tenant-1',
    pluginId: 'com.acme.foo',
    version: '1.0.0',
    origin: 'ai',
    title: 'Foo',
    manifest: { id: 'com.acme.foo' },
    declaredActionKinds: [],
    createdBy: 'user-1',
  });

  assert.equal(ranOnDb, false);
});

test('insertVersion issues INSERT INTO plugin_versions with the exact 11-column list and RETURNING *', async () => {
  let capturedSql = '';
  const fakeClient = {
    query: async (sql: string) => {
      capturedSql = sql;
      return { rows: [versionRow({ publisher_company_id: 'tenant-1' })] };
    },
  } as unknown as PoolClient;

  await pluginsRepository.insertVersion(fakeClient, {
    publisherCompanyId: 'tenant-1',
    pluginId: 'com.acme.foo',
    version: '1.0.0',
    origin: 'ai',
    title: 'Foo',
    manifest: { id: 'com.acme.foo' },
    declaredActionKinds: [],
    createdBy: 'user-1',
  });

  assert.match(capturedSql, /INSERT INTO plugin_versions/);
  assert.match(
    capturedSql,
    /\(publisher_company_id, plugin_id, version, version_major, version_minor, version_patch, origin, title, manifest, declared_action_kinds, created_by\)/,
  );
  assert.match(capturedSql, /RETURNING \*/);
});

test('insertVersion does NOT use ON CONFLICT - a real collision must surface as a constraint error', async () => {
  let capturedSql = '';
  const fakeClient = {
    query: async (sql: string) => {
      capturedSql = sql;
      return { rows: [versionRow({ publisher_company_id: 'tenant-1' })] };
    },
  } as unknown as PoolClient;

  await pluginsRepository.insertVersion(fakeClient, {
    publisherCompanyId: 'tenant-1',
    pluginId: 'com.acme.foo',
    version: '1.0.0',
    origin: 'ai',
    title: 'Foo',
    manifest: { id: 'com.acme.foo' },
    declaredActionKinds: [],
    createdBy: 'user-1',
  });

  assert.doesNotMatch(capturedSql, /ON CONFLICT/);
});

test('insertVersion derives version_major/minor/patch from splitting the input version string', async () => {
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedParams = params;
      return { rows: [versionRow({ publisher_company_id: 'tenant-1' })] };
    },
  } as unknown as PoolClient;

  await pluginsRepository.insertVersion(fakeClient, {
    publisherCompanyId: 'tenant-1',
    pluginId: 'com.acme.foo',
    version: '1.2.3',
    origin: 'ai',
    title: 'Foo',
    manifest: { id: 'com.acme.foo' },
    declaredActionKinds: [],
    createdBy: 'user-1',
  });

  // params order: publisher_company_id, plugin_id, version, version_major,
  // version_minor, version_patch, origin, title, manifest, declared_action_kinds, created_by
  assert.equal(capturedParams[3], 1);
  assert.equal(capturedParams[4], 2);
  assert.equal(capturedParams[5], 3);
});

test('insertVersion faithfully passes through publisherCompanyId - never silently coerced to null', async () => {
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedParams = params;
      return { rows: [versionRow({ publisher_company_id: 'tenant-1' })] };
    },
  } as unknown as PoolClient;

  await pluginsRepository.insertVersion(fakeClient, {
    publisherCompanyId: 'tenant-1',
    pluginId: 'com.acme.foo',
    version: '1.0.0',
    origin: 'ai',
    title: 'Foo',
    manifest: { id: 'com.acme.foo' },
    declaredActionKinds: [],
    createdBy: 'user-1',
  });

  assert.equal(capturedParams[0], 'tenant-1');
});

// Test 6
test('updateInstallVersion is tenant+id scoped and runs on the passed-in client', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedSql = sql;
      capturedParams = params;
      return { rows: [installRow({ pinned_version: '2.0.0' })] };
    },
  } as unknown as PoolClient;

  const result = await pluginsRepository.updateInstallVersion(fakeClient, {
    tenantId: 'tenant-1',
    installId: 'install-1',
    pinnedVersion: '2.0.0',
    pinnedVersionId: 'version-2',
    confirmedActionKinds: ['action.workflow.run'],
  });

  assert.match(capturedSql, /WHERE id = \$4 AND tenant_id = \$5/);
  assert.deepEqual(capturedParams, ['2.0.0', 'version-2', ['action.workflow.run'], 'install-1', 'tenant-1']);
  assert.equal(result.pinned_version, '2.0.0');
});

// Test 7
test('deleteInstall is tenant-scoped and runs on the passed-in client, no unscoped variant', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedSql = sql;
      capturedParams = params;
      return { rows: [] };
    },
  } as unknown as PoolClient;

  await pluginsRepository.deleteInstall(fakeClient, 'tenant-1', 'install-1');

  assert.match(capturedSql, /DELETE FROM plugin_installs WHERE id = \$1 AND tenant_id = \$2/);
  assert.deepEqual(capturedParams, ['install-1', 'tenant-1']);
});

test('replaceInstallGrants always deletes existing grants first, even when the new set is empty (not special-cased into a no-op)', async () => {
  const calls: { sql: string; params: unknown[] }[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      calls.push({ sql, params });
      return { rows: [] };
    },
  } as unknown as PoolClient;

  await pluginsRepository.replaceInstallGrants(fakeClient, {
    tenantId: 'tenant-1',
    installId: 'install-1',
    actionKinds: [],
    grantedBy: 'user-1',
  });

  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /DELETE FROM installed_action_grants WHERE plugin_install_id = \$1/);
  assert.deepEqual(calls[0].params, ['install-1']);

  calls.length = 0;
  await pluginsRepository.replaceInstallGrants(fakeClient, {
    tenantId: 'tenant-1',
    installId: 'install-1',
    actionKinds: ['action.workflow.run', 'action.notification.create'],
    grantedBy: 'user-1',
  });

  assert.equal(calls.length, 3);
  assert.match(calls[0].sql, /DELETE FROM installed_action_grants/);
  assert.match(calls[1].sql, /INSERT INTO installed_action_grants/);
  assert.deepEqual(calls[1].params, ['tenant-1', 'action.workflow.run', 'install-1', 'user-1']);
  assert.match(calls[2].sql, /INSERT INTO installed_action_grants/);
  assert.deepEqual(calls[2].params, ['tenant-1', 'action.notification.create', 'install-1', 'user-1']);
});

// Test 8
test('countProgramsUsingPlugin is tenant-scoped, uses jsonb_path_exists, and runs on the passed-in client', async () => {
  let ranOnDb = false;
  mock.method(db, 'query', async () => {
    ranOnDb = true;
    return { rows: [] };
  });

  let capturedSql = '';
  let capturedParams: unknown[] = [];
  const fakeClient = {
    query: async (sql: string, params: unknown[]) => {
      capturedSql = sql;
      capturedParams = params;
      return { rows: [{ count: 3 }] };
    },
  } as unknown as PoolClient;

  const result = await pluginsRepository.countProgramsUsingPlugin(fakeClient, 'tenant-1', 'vectra.dedupe');

  assert.equal(result, 3);
  assert.match(capturedSql, /company_id = \$1/);
  assert.match(capturedSql, /jsonb_path_exists/);
  assert.deepEqual(capturedParams, ['tenant-1', 'vectra.dedupe']);
  assert.equal(ranOnDb, false);
});

// Test 9
test('ensureBuiltinInstalls is scoped to a single tenant, idempotent, and never joins companies (no cross-company backfill)', async () => {
  const calls: { sql: string; params: unknown[] }[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    return { rows: [] };
  });

  await pluginsRepository.ensureBuiltinInstalls('tenant-1');

  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /INSERT INTO plugin_installs/);
  assert.match(calls[0].sql, /WHERE pv\.origin = 'builtin' AND pv\.publisher_company_id IS NULL/);
  assert.match(calls[0].sql, /ON CONFLICT \(tenant_id, plugin_id\) DO NOTHING/);
  assert.deepEqual(calls[0].params, ['tenant-1']);
  assert.doesNotMatch(calls[0].sql, /FROM companies/);

  assert.match(calls[1].sql, /INSERT INTO installed_action_grants/);
  assert.match(calls[1].sql, /WHERE pi\.tenant_id = \$1 AND pi\.origin_at_install = 'builtin'/);
  assert.deepEqual(calls[1].params, ['tenant-1']);
});
