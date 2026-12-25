import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';

const root = fileURLToPath(new URL('../', import.meta.url));
const migrationsDir = path.join(root, 'database/migrations');
const files = readdirSync(migrationsDir)
  .filter((file) => /^\d+_[\w-]+\.sql$/.test(file) && file !== '017_seed_admin_user.sql')
  .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10) || a.localeCompare(b));
const legacyName = '021_tendering_edi_correlation.sql';
const failName = '088_shipment_archive_and_settlements.sql';
const owner = randomUUID();
const password = randomBytes(24).toString('hex');
const windowsDocker = 'C:/Program Files/Docker/Docker/resources/bin/docker.exe';
const docker = process.env.DOCKER_BINARY ||
  (process.platform === 'win32' && existsSync(windowsDocker) ? windowsDocker : 'docker');
const execute = promisify(execFile);
let containerId;
let port;
let freshSchema;

const delay = () => new Promise((resolve) => setTimeout(resolve, 100));
const redact = (text) => String(text).replaceAll(password, '[redacted]');

async function command(binary, args, options = {}) {
  try {
    return await execute(binary, args, {
      cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
      ...options,
    });
  } catch (error) {
    // Never print child-process Error objects: they contain command/env details.
    throw new Error(`Subprocess failed (${error.code ?? 'unknown'}): ${redact(error.stderr || error.stdout || 'no output')}`);
  }
}

async function dockerCommand(args, options) {
  return (await command(docker, args, options)).stdout.trim();
}

function databaseUrl(database) {
  assert.match(database, /^migration_(fresh|upgrade|partial|concurrent)$/);
  assert.match(port, /^\d+$/);
  return `postgres://migration_test:${password}@127.0.0.1:${port}/${database}`;
}

async function connect(database) {
  const client = new pg.Client({
    connectionString: databaseUrl(database), ssl: false,
    connectionTimeoutMillis: 5_000, query_timeout: 30_000,
  });
  await client.connect();
  return client;
}

async function migrate(database, expectFailure = false) {
  let result;
  try {
    result = await execute(process.execPath, ['apps/api/dist/scripts/migrate.js'], {
      cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env, DATABASE_URL: databaseUrl(database), PGSSLMODE: 'disable',
        PGAPPNAME: 'vectra-migration-contract', NODE_ENV: 'test',
      },
    });
  } catch (error) {
    if (expectFailure && error.code === 1 && !error.killed) {
      return { stdout: redact(error.stdout), stderr: redact(error.stderr) };
    }
    throw new Error(`Migration CLI failed (${error.code ?? 'unknown'}): ${redact(error.stderr || error.stdout || 'no output')}`);
  }
  assert.equal(expectFailure, false, 'injected failure must make the actual CLI exit nonzero');
  return result;
}

const appliedLines = (output) => output.split(/\r?\n/)
  .filter((line) => line.startsWith('Applied: ')).map((line) => line.slice(9));

async function ledger(client) {
  return (await client.query('SELECT filename, applied_at FROM schema_migrations ORDER BY filename')).rows;
}

async function assertLedger(client, extra = []) {
  assert.deepEqual((await ledger(client)).map((row) => row.filename), [...files, ...extra].sort());
  assert.equal((await client.query("SELECT count(*)::int AS count FROM users WHERE email = 'admin@admin.com'")).rows[0].count, 0);
  assert.equal(files.filter((file) => file.startsWith('081_')).length, 2);
  assert.deepEqual((await client.query(`SELECT to_regclass('public.integration_credentials') AS legacy,
    to_regclass('public.integration_credentials_retired_034') AS retired`)).rows,
  [{ legacy: null, retired: 'integration_credentials_retired_034' }]);
}

async function schema(database) {
  const dump = await dockerCommand([
    'exec', containerId, 'pg_dump', '-U', 'migration_test', '-d', database,
    '--schema-only', '--no-owner', '--no-privileges',
  ]);
  // Recent pg_dump versions randomize restrict tokens. Everything else, including
  // functions, constraints, indexes, triggers and column defaults, is compared.
  return dump.split(/\r?\n/).filter((line) => line && !line.startsWith('--') &&
    !/^\\(un)?restrict /.test(line)).join('\n');
}

async function assertNoop(database, client) {
  const beforeLedger = await ledger(client);
  const beforeSchema = await schema(database);
  const result = await migrate(database);
  assert.deepEqual(appliedLines(result.stdout), []);
  assert.match(result.stdout, /No pending migrations\./);
  assert.deepEqual(await ledger(client), beforeLedger, 'rerun must preserve ledger timestamps');
  assertSchema(await schema(database), beforeSchema, 'rerun schema drift');
}

function assertSchema(actual, expected, label) {
  if (actual === expected) return;
  const counts = (text) => {
    const result = new Map();
    for (const line of text.split('\n')) result.set(line, (result.get(line) || 0) + 1);
    return result;
  };
  const actualLines = counts(actual), expectedLines = counts(expected);
  const changes = [];
  for (const [line, count] of actualLines) {
    if (count > (expectedLines.get(line) || 0)) changes.push(`+ ${line}`);
  }
  for (const [line, count] of expectedLines) {
    if (count > (actualLines.get(line) || 0)) changes.push(`- ${line}`);
  }
  assert.fail(`${label}: ${changes.slice(0, 20).join('\n') || 'schema statement ordering differs'}`);
}

before(async () => {
  assert.ok(existsSync(path.join(root, 'apps/api/dist/scripts/migrate.js')), 'run npm run test:migrations to build the CLI first');
  containerId = await dockerCommand([
    'create', '--name', `vectra_migrations_${owner}`, '--label', `com.vectra.migration-run=${owner}`,
    '--env', 'POSTGRES_PASSWORD', '--env', 'POSTGRES_USER=migration_test',
    '--env', 'POSTGRES_DB=migration_fresh', '-p', '127.0.0.1::5432', 'postgres:15-alpine',
  ], { env: { ...process.env, POSTGRES_PASSWORD: password } });
  assert.match(containerId, /^[a-f0-9]{64}$/);
  await dockerCommand(['start', containerId]);
  let ready = false;
  const readyDeadline = Date.now() + 30_000;
  while (Date.now() < readyDeadline) {
    const status = await dockerCommand([
      'exec', containerId, 'pg_isready', '-h', '127.0.0.1', '-U', 'migration_test', '-d', 'migration_fresh',
    ], { timeout: 5_000 }).catch(() => 'not ready');
    if (status.includes('accepting connections')) { ready = true; break; }
    await delay();
  }
  assert.ok(ready, 'owned PostgreSQL container must become ready');
  const address = await dockerCommand(['port', containerId, '5432/tcp']);
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  port = address.split(':').at(-1);
  const client = await connect('migration_fresh');
  try {
    await client.query('CREATE DATABASE migration_upgrade');
    await client.query('CREATE DATABASE migration_partial');
    await client.query('CREATE DATABASE migration_concurrent');
  } finally { await client.end(); }
}, { timeout: 180_000 });

after(async () => {
  if (!containerId) return;
  assert.match(containerId, /^[a-f0-9]{64}$/);
  const actualOwner = await dockerCommand([
    'inspect', containerId, '--format', '{{index .Config.Labels "com.vectra.migration-run"}}',
  ], { timeout: 10_000 });
  assert.equal(actualOwner, owner, 'refuse cleanup without exact ownership label');
  await dockerCommand(['rm', '-f', '-v', containerId], { timeout: 15_000 });
  console.log('Removed owned migration validation container.');
}, { timeout: 30_000 });

test('fresh install applies the full release ledger; rerun is a schema/ledger no-op', { timeout: 150_000 }, async () => {
  const result = await migrate('migration_fresh');
  assert.deepEqual(appliedLines(result.stdout), files);
  const client = await connect('migration_fresh');
  try {
    await assertLedger(client);
    freshSchema = await schema('migration_fresh');
    await assertNoop('migration_fresh', client);
    console.log(`Fresh install: ${files.length} release migrations; development admin seed excluded.`);
  } finally { await client.end(); }
});

test('preexisting base-only schema still receives bootstrap extensions before release migrations', { timeout: 150_000 }, async () => {
  const client = await connect('migration_partial');
  try {
    await client.query(readFileSync(path.join(root, 'database/init.sql'), 'utf8'));
    const result = await migrate('migration_partial');
    assert.deepEqual(appliedLines(result.stdout), files);
    await assertLedger(client);
    assertSchema(await schema('migration_partial'), freshSchema, 'base-only installation must converge');
    await assertNoop('migration_partial', client);
  } finally { await client.end(); }
});

async function prepareLegacy(client) {
  // Deliberately independent fixture setup. Only the upgrade itself runs through
  // the production CLI; this reconstructs a pre-087 schema, not a production dump.
  await client.query(readFileSync(path.join(root, 'database/init.sql'), 'utf8'));
  await client.query(readFileSync(path.join(root, 'database/extensions.sql'), 'utf8'));
  await client.query(`CREATE TABLE schema_migrations (
    filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  for (const filename of files.filter((file) => Number.parseInt(file, 10) <= 86)) {
    await client.query('BEGIN');
    await client.query(readFileSync(path.join(migrationsDir, filename), 'utf8').replace(/^\uFEFF/, ''));
    await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
    await client.query('COMMIT');
  }
  await client.query(readFileSync(path.join(root, 'scripts/fixtures/migrations', legacyName), 'utf8'));
  await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [legacyName]);

  for (const tenant of ['alpha', 'beta']) {
    const company = randomUUID(), user = randomUUID(), project = randomUUID(), workspace = randomUUID();
    const load = randomUUID(), edi204 = randomUUID(), edi990 = randomUUID();
    await client.query('INSERT INTO companies (id, name) VALUES ($1, $2)', [company, `Migration ${tenant}`]);
    await client.query(`INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role)
      VALUES ($1, $2, $3, 'synthetic-not-a-login', 'Migration', $4, 'admin')`, [user, company, `${tenant}@migration.invalid`, tenant]);
    await client.query(`INSERT INTO clients (company_id, name, credit_limit, outstanding_balance, notes)
      VALUES ($1, $2, 10000, 15000, 'Preserve over-limit credit balance')`, [company, tenant]);
    await client.query('INSERT INTO projects (id, company_id, name, created_by) VALUES ($1, $2, $3, $4)', [project, company, tenant, user]);
    await client.query(`INSERT INTO project_pages (company_id, project_id, title, config, created_by)
      VALUES ($1, $2, $3, $4, $5)`, [company, project, tenant, { version: 1, blocks: [{ kind: 'text', content: `Preserve ${tenant}` }] }, user]);
    await client.query(`INSERT INTO company_ai_config (company_id, provider, local_endpoint, local_model, updated_by)
      VALUES ($1, 'local', 'http://127.0.0.1:11434', 'synthetic-model', $2)`, [company, user]);
    await client.query(`INSERT INTO integration_credentials_retired_034 (company_id, provider_id, credentials_json, status)
      VALUES ($1, 'outlook', $2, 'connected')`, [company, `opaque-synthetic-envelope-${tenant}`]);
    await client.query(`INSERT INTO connections (tenant_id, connector_id, credentials_json, status)
      VALUES ($1, 'outlook', $2, 'connected')`, [company, `opaque-synthetic-envelope-${tenant}`]);
    await client.query('INSERT INTO workspaces (id, company_id, name, slug, theme) VALUES ($1, $2, $3, $4, $5)',
      [workspace, company, tenant, `migration-${tenant}`, { preserve: tenant }]);
    for (const modules of [['records', 'programs'], ['programs', 'fleet']]) {
      const preset = randomUUID();
      await client.query('INSERT INTO workspace_presets (id, company_id, name, enabled_modules) VALUES ($1, $2, $3, $4)',
        [preset, company, tenant, JSON.stringify(modules)]);
      await client.query('INSERT INTO workspace_applied_presets (workspace_id, preset_id) VALUES ($1, $2)', [workspace, preset]);
    }
    for (const [id, type, direction] of [[edi204, '204', 'outbound'], [edi990, '990', 'inbound']]) {
      await client.query(`INSERT INTO edi_transactions (id, company_id, transaction_type, direction, status, control_number, load_id, raw_edi)
        VALUES ($1, $2, $3, $4, 'accepted', $5, $6, 'synthetic EDI preservation fixture')`, [id, company, type, direction, `${tenant}-${type}`, load]);
    }
    await client.query(`INSERT INTO load_tenders (company_id, load_id, status, expires_at,
      edi_204_transaction_id, edi_990_transaction_id, ranking_score, ranking_sub_scores, ranking_preset)
      VALUES ($1, $2, 'accepted', '2030-01-01', $3, $4, 53.25, '{"cost":42}', 'balanced')`, [company, load, edi204, edi990]);
  }
}

async function fixtureRows(client, includeNewColumns = false) {
  const rows = {};
  for (const table of ['companies', 'users', 'clients', 'projects', 'project_pages', 'company_ai_config', 'edi_transactions', 'load_tenders', 'workspaces', 'workspace_presets', 'integration_credentials_retired_034', 'connections']) {
    const omit = !includeNewColumns
      ? (table === 'workspaces' ? " - 'kind' - 'enabled_modules' - 'locale' - 'currency'" : table === 'users' ? " - 'token_version'" : '')
      : '';
    rows[table] = (await client.query(`SELECT to_jsonb(t)${omit} AS value FROM ${table} t ORDER BY to_jsonb(t)::text`)).rows;
  }
  rows.workspace_applied_presets = (await client.query('SELECT * FROM workspace_applied_presets ORDER BY workspace_id, preset_id')).rows;
  return rows;
}

test('legacy 021 upgrade preserves tenant data; failed 088 rolls back and retries; rerun preserves edits', { timeout: 150_000 }, async () => {
  const client = await connect('migration_upgrade');
  try {
    await prepareLegacy(client);
    const oldLedger = await ledger(client);
    const oldRows = await fixtureRows(client);
    await client.query(`CREATE FUNCTION migration_test_fail_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.filename = '${failName}' THEN RAISE EXCEPTION 'injected migration ledger failure'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER migration_test_fail_ledger BEFORE INSERT ON schema_migrations
      FOR EACH ROW EXECUTE FUNCTION migration_test_fail_ledger()`);
    const failure = await migrate('migration_upgrade', true);
    assert.match(failure.stderr, /FATAL: Migration 088_shipment_archive_and_settlements.sql failed: injected migration ledger failure/);
    assert.deepEqual(appliedLines(failure.stdout), ['087_tendering_edi_correlation.sql']);
    assert.deepEqual((await client.query("SELECT to_regclass('public.archive_logs') AS archive, to_regclass('public.settlements') AS settlements")).rows, [{ archive: null, settlements: null }]);
    assert.equal((await client.query('SELECT count(*)::int AS count FROM schema_migrations WHERE filename = $1', [failName])).rows[0].count, 0);
    assert.deepEqual(await fixtureRows(client), oldRows);
    const committed = await ledger(client);
    assert.deepEqual(committed.filter((row) => row.filename !== '087_tendering_edi_correlation.sql'), oldLedger);
    await client.query('DROP TRIGGER migration_test_fail_ledger ON schema_migrations; DROP FUNCTION migration_test_fail_ledger()');

    const retry = await migrate('migration_upgrade');
    assert.deepEqual(appliedLines(retry.stdout), files.filter((file) => Number.parseInt(file, 10) >= 88));
    await assertLedger(client, [legacyName]);
    assert.deepEqual((await ledger(client)).filter((row) => committed.some((old) => old.filename === row.filename)), committed);
    assert.deepEqual(await fixtureRows(client), oldRows, 'all preexisting tenant rows and correlations must survive');
    assertSchema(await schema('migration_upgrade'), freshSchema, 'fresh and upgraded schemas must converge');
    const workspaces = (await client.query('SELECT kind, enabled_modules, locale, currency FROM workspaces')).rows;
    assert.equal(workspaces.length, 2);
    for (const workspace of workspaces) {
      assert.equal(workspace.kind, 'dispatcher');
      assert.deepEqual(workspace.enabled_modules.sort(), ['fleet', 'programs', 'records']);
      assert.equal(workspace.locale, 'en');
      assert.equal(workspace.currency, 'EUR');
    }
    const upgradedUsers = (await client.query('SELECT token_version FROM users')).rows;
    assert.equal(upgradedUsers.length, 2);
    for (const upgradedUser of upgradedUsers) assert.equal(upgradedUser.token_version, 0);
    await client.query(`UPDATE workspaces SET kind = 'delivery', enabled_modules = '["fleet"]', locale = 'sl-SI', currency = 'USD'`);
    await client.query(`UPDATE users SET token_version = 2`);
    const customized = await fixtureRows(client, true);
    await assertNoop('migration_upgrade', client);
    assert.deepEqual(await fixtureRows(client, true), customized, 'rerun must not reset tenant settings or data');
  } finally { await client.end(); }
});

test('two deployments wait on the advisory lock and apply every migration exactly once', { timeout: 150_000 }, async () => {
  const client = await connect('migration_concurrent');
  let runs;
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('vectra.schema_migrations'))");
    // Attach rejection handling immediately, including if the wait assertion fails.
    runs = Promise.allSettled([migrate('migration_concurrent'), migrate('migration_concurrent')]);
    let waiters = 0;
    try {
      for (let attempt = 0; attempt < 300; attempt += 1) {
        waiters = (await client.query(`SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname = 'migration_concurrent' AND application_name = 'vectra-migration-contract'
          AND wait_event_type = 'Lock' AND wait_event = 'advisory'`)).rows[0].count;
        if (waiters === 2) break;
        await delay();
      }
      assert.equal(waiters, 2, 'both real runners must be waiting concurrently before release');
    } finally { await client.query("SELECT pg_advisory_unlock(hashtext('vectra.schema_migrations'))"); }
    const results = await runs;
    for (const result of results) assert.equal(result.status, 'fulfilled', result.reason?.message);
    const outputs = results.map((result) => result.value.stdout);
    assert.deepEqual(outputs.flatMap(appliedLines).sort(), [...files].sort());
    assert.equal(outputs.filter((output) => output.includes('No pending migrations.')).length, 1);
    await assertLedger(client);
    assertSchema(await schema('migration_concurrent'), freshSchema, 'fresh and concurrent schemas must converge');
  } finally {
    await client.end();
    if (runs) await runs;
  }
});
