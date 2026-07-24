import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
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
test('listVisiblePlugins issues one DISTINCT ON query, tenant-visibility filtered, semver-ordered', async () => {
  let capturedSql = '';
  let capturedParams: unknown[] = [];
  mock.method(db, 'query', async (sql: string, params: unknown[]) => {
    capturedSql = sql;
    capturedParams = params;
    return { rows: [versionRow()] };
  });

  const result = await pluginsRepository.listVisiblePlugins('tenant-1');

  assert.match(capturedSql, /publisher_company_id IS NULL OR publisher_company_id = \$1/);
  assert.match(capturedSql, /DISTINCT ON \(plugin_id\)/);
  assert.match(capturedSql, /version_major DESC, version_minor DESC, version_patch DESC/);
  assert.doesNotMatch(capturedSql, /ORDER BY version DESC/);
  assert.deepEqual(capturedParams, ['tenant-1']);
  assert.equal(result.length, 1);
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

test('getVersion and listVersions apply the same tenant-visibility filter and semver ordering', async () => {
  const calls: string[] = [];
  mock.method(db, 'query', async (sql: string) => {
    calls.push(sql);
    return { rows: [versionRow()] };
  });

  await pluginsRepository.getVersion('tenant-1', 'vectra.dedupe', '1.0.0');
  await pluginsRepository.listVersions('tenant-1', 'vectra.dedupe');

  assert.match(calls[0], /publisher_company_id IS NULL OR publisher_company_id = \$1/);
  assert.match(calls[1], /publisher_company_id IS NULL OR publisher_company_id = \$1/);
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
