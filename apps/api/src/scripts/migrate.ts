import { db } from '../core/db';
import fs from 'fs';
import path from 'path';
import { applyBaseSchema } from './install';

const MIGRATIONS_DIR = path.join(__dirname, '../../../../database/migrations');
const EXTENSIONS_PATH = path.join(MIGRATIONS_DIR, '../extensions.sql');
// Development users must never be installed by a release migration.
const EXCLUDED_FILES = new Set(['017_seed_admin_user.sql']);

export async function runMigrations(): Promise<void> {
  const client = await db.connect();
  let current = 'base schema';
  try {
    // A session lock serializes deploys; the same connection owns every transaction.
    await client.query("SELECT pg_advisory_lock(hashtext('vectra.schema_migrations'))");
    await client.query('BEGIN');
    await applyBaseSchema(client);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const { rows: bootstrapRows } = await client.query<{ reconciled: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM schema_migrations WHERE filename = '034_connector_reconciliation.sql'
      ) AS reconciled
    `);
    // 034 retires integration_credentials. Replaying the older bootstrap after
    // that migration would recreate the legacy table on every deployment.
    if (!bootstrapRows[0].reconciled) {
      await client.query(fs.readFileSync(EXTENSIONS_PATH, 'utf8'));
    }
    await client.query('COMMIT');

    const files = fs.readdirSync(MIGRATIONS_DIR)
      .filter((file) => /^\d+_[\w-]+\.sql$/.test(file) && !EXCLUDED_FILES.has(file))
      .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10) || a.localeCompare(b));
    const { rows } = await client.query<{ filename: string }>('SELECT filename FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.filename));
    const pending = files.filter((file) => !applied.has(file));
    for (const filename of pending) {
      current = filename;
      await client.query('BEGIN');
      await client.query(fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8').replace(/^\uFEFF/, ''));
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
      console.log(`Applied: ${filename}`);
    }
    console.log(pending.length ? 'Migrations complete.' : 'No pending migrations.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw new Error(`Migration ${current} failed: ${(error as Error).message}`);
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext('vectra.schema_migrations'))").catch(() => undefined);
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .catch((error: Error) => {
      console.error(`FATAL: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}
