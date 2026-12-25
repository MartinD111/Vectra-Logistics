import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import pg from 'pg';

const root = fileURLToPath(new URL('../', import.meta.url));
const envPath = path.join(root, '.env.test.local');
const windowsDocker = 'C:/Program Files/Docker/Docker/resources/bin/docker.exe';
const docker = process.env.DOCKER_BINARY || (process.platform === 'win32' && existsSync(windowsDocker) ? windowsDocker : 'docker');
const container = 'vectra_validation_postgres';

if (!existsSync(envPath)) {
  console.error('Run npm run test:setup first.');
  process.exit(1);
}
const config = dotenv.parse(readFileSync(envPath));
const baseUrl = new URL(config.DATABASE_URL || 'postgres://invalid');
if (baseUrl.pathname !== '/vectra_test' || !['localhost', '127.0.0.1'].includes(baseUrl.hostname)) {
  console.error('Refusing to run backup/restore drill outside isolated vectra_validation_postgres.');
  process.exit(1);
}

const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
const srcDb = `backup_src_${suffix}`;
const dstDb = `backup_dst_${suffix}`;
const dumpPath = `/tmp/vectra_backup_${suffix}.dump`;

const adminUrl = new URL(config.DATABASE_URL);
adminUrl.pathname = '/postgres';

const runDocker = (args, opts = {}) =>
  execFileSync(docker, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...opts }).trim();

const dbUrlFor = (dbName) => {
  const u = new URL(config.DATABASE_URL);
  u.pathname = `/${dbName}`;
  return u.toString();
};

const runMigrate = (dbName) =>
  execFileSync(process.execPath, ['apps/api/dist/scripts/migrate.js'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    env: {
      ...process.env,
      DATABASE_URL: dbUrlFor(dbName),
      PGSSLMODE: 'disable',
      NODE_ENV: 'test',
    },
  });

async function main() {
  const adminClient = new pg.Client({ connectionString: adminUrl.toString(), ssl: false });
  await adminClient.connect();

  try {
    await adminClient.query(`CREATE DATABASE ${srcDb}`);
    await adminClient.query(`CREATE DATABASE ${dstDb}`);

    // 1. Fresh migrate on source DB
    const migrateOut = runMigrate(srcDb);
    assert.match(migrateOut, /103_user_token_revocation\.sql/);

    // 2. Seed representative multi-table state
    const companyId = randomUUID();
    const userId = randomUUID();
    const projectId = randomUUID();
    const clientId = randomUUID();
    const jti = `jti-${randomUUID()}`;
    const srcClient = new pg.Client({ connectionString: dbUrlFor(srcDb), ssl: false });
    await srcClient.connect();
    try {
      await srcClient.query(`INSERT INTO companies (id, name, vat_number) VALUES ($1, 'Backup Corp', 'SI-BK-99')`, [companyId]);
      await srcClient.query(
        `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified, token_version)
         VALUES ($1, $2, $3, 'hash', 'Backup', 'Owner', 'admin', TRUE, 3)`,
        [userId, companyId, `bk-${suffix}@example.test`],
      );
      await srcClient.query(
        `INSERT INTO revoked_jwt_tokens (jti, user_id, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '1 day')`,
        [jti, userId],
      );
      await srcClient.query(`INSERT INTO projects (id, company_id, name, created_by) VALUES ($1, $2, 'Restore Project', $3)`, [projectId, companyId, userId]);
      await srcClient.query(`INSERT INTO clients (id, company_id, name, credit_limit, outstanding_balance) VALUES ($1, $2, 'Restore Client', 25000, 4200)`, [clientId, companyId]);
    } finally {
      await srcClient.end();
    }

    // 3. Capture custom-format backup with pg_dump inside container
    runDocker(['exec', container, 'pg_dump', '-U', config.POSTGRES_USER, '-d', srcDb, '-Fc', '-f', dumpPath]);

    // 4. Restore into empty target DB with pg_restore
    runDocker(['exec', container, 'pg_restore', '-U', config.POSTGRES_USER, '-d', dstDb, '--no-owner', '--no-privileges', dumpPath]);

    // 5. Re-running migrations after restore must be an idempotent no-op
    const postRestoreMigrate = runMigrate(dstDb);
    assert.match(postRestoreMigrate, /No pending migrations\./);

    // 6. Verify restored schema + ledger + data rows match source
    const dstClient = new pg.Client({ connectionString: dbUrlFor(dstDb), ssl: false });
    await dstClient.connect();
    try {
      const { rows: [mig] } = await dstClient.query(`SELECT max(filename) AS max_file, count(*)::int AS cnt FROM schema_migrations`);
      assert.equal(mig.max_file, '103_user_token_revocation.sql');
      assert.ok(mig.cnt >= 70);

      const { rows: [restoredUser] } = await dstClient.query(
        `SELECT email, role, is_verified, token_version FROM users WHERE id = $1`,
        [userId],
      );
      assert.equal(restoredUser.email, `bk-${suffix}@example.test`);
      assert.equal(restoredUser.token_version, 3);

      const { rows: [revoked] } = await dstClient.query(`SELECT jti FROM revoked_jwt_tokens WHERE jti = $1`, [jti]);
      assert.equal(revoked.jti, jti);

      const { rows: [cli] } = await dstClient.query(`SELECT name, credit_limit::numeric AS lim, outstanding_balance::numeric AS bal FROM clients WHERE id = $1`, [clientId]);
      assert.equal(cli.name, 'Restore Client');
      assert.equal(Number(cli.lim), 25000);
      assert.equal(Number(cli.bal), 4200);
    } finally {
      await dstClient.end();
    }

    console.log('PASS Postgres pg_dump -> pg_restore -> idempotent migrate drill succeeded.');
  } finally {
    await adminClient.query(`DROP DATABASE IF EXISTS ${srcDb} WITH (FORCE)`).catch(() => undefined);
    await adminClient.query(`DROP DATABASE IF EXISTS ${dstDb} WITH (FORCE)`).catch(() => undefined);
    await adminClient.end();
    try { runDocker(['exec', container, 'rm', '-f', dumpPath]); } catch { /* ignore */ }
  }
}

main().catch((err) => {
  console.error('BACKUP/RESTORE DRILL FAILED:', err.message);
  process.exit(1);
});
