import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import * as fs from 'fs';
import * as path from 'path';
import { db } from '../../core/db';

const possiblePaths = [
  path.resolve(__dirname, '../../../../../database/migrations/092_workspace_kind_and_modules.sql'),
  path.resolve(process.cwd(), '../../database/migrations/092_workspace_kind_and_modules.sql'),
  path.resolve(process.cwd(), 'database/migrations/092_workspace_kind_and_modules.sql'),
];
const migrationPath = possiblePaths.find((p) => fs.existsSync(p));
const readSql = (): string => fs.readFileSync(migrationPath!, 'utf-8').replace(/^﻿/, '');

const companyId = randomUUID();
const presetId = randomUUID();
const workspaceIds: string[] = [];

async function insertWorkspace(extra?: { kind?: string }): Promise<string> {
  const slug = `ws092-${randomUUID()}`;
  const { rows } = extra?.kind
    ? await db.query<{ id: string }>(
        `INSERT INTO workspaces (company_id, name, slug, kind) VALUES ($1, $2, $2, $3) RETURNING id`,
        [companyId, slug, extra.kind],
      )
    : await db.query<{ id: string }>(
        `INSERT INTO workspaces (company_id, name, slug) VALUES ($1, $2, $2) RETURNING id`,
        [companyId, slug],
      );
  workspaceIds.push(rows[0].id);
  return rows[0].id;
}

describe('Migration 092 workspace kind and enabled_modules', () => {
  before(async () => {
    assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');
    await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'Migration 092 Test')`, [companyId]);
    await db.query(
      `INSERT INTO workspace_presets (id, company_id, name, enabled_modules)
       VALUES ($1, $2, 'ws092 preset', '["records","fleet","documents"]'::jsonb)`,
      [presetId, companyId],
    );
  });

  after(async () => {
    await db.query(`DELETE FROM workspaces WHERE company_id = $1`, [companyId]);
    await db.query(`DELETE FROM workspace_presets WHERE id = $1`, [presetId]);
    await db.query(`DELETE FROM companies WHERE id = $1`, [companyId]);
  });

  it('migration file declares required statements and no unique index or drop', () => {
    assert.ok(migrationPath, 'Migration file 092 must exist');
    const sql = readSql();
    assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS kind'));
    assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS enabled_modules'));
    assert.ok(sql.includes('workspaces_kind_check'));
    assert.ok(sql.includes('CREATE INDEX IF NOT EXISTS workspaces_company_kind_idx'));
    const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    assert.ok(!/unique/i.test(code), 'must not create a UNIQUE index/constraint');
    assert.ok(!/\bDROP\b/i.test(code), 'must not DROP anything');
  });

  it('legacy insert gets kind dispatcher and empty enabled_modules', async () => {
    const id = await insertWorkspace();
    const { rows } = await db.query<{ kind: string; enabled_modules: unknown }>(
      `SELECT kind, enabled_modules FROM workspaces WHERE id = $1`, [id]);
    assert.equal(rows[0].kind, 'dispatcher');
    assert.deepEqual(rows[0].enabled_modules, []);
  });

  it('CHECK rejects bogus kind; several rows per company are allowed', async () => {
    await assert.rejects(insertWorkspace({ kind: 'bogus' }), /workspaces_kind_check/);
    await insertWorkspace({ kind: 'spedition' });
    await insertWorkspace({ kind: 'spedition' });
    const { rows } = await db.query(`SELECT 1 FROM workspaces WHERE company_id = $1 AND kind = 'spedition'`, [companyId]);
    assert.equal(rows.length, 2);
  });

  it('migration can be executed twice without error', async () => {
    await db.query(readSql());
    await db.query(readSql());
  });

  it('backfills only rows still at [] and never overwrites manual values on re-run', async () => {
    const backfilled = await insertWorkspace();
    const manual = await insertWorkspace();
    await db.query(`INSERT INTO workspace_applied_presets (workspace_id, preset_id) VALUES ($1, $3), ($2, $3)`,
      [backfilled, manual, presetId]);
    await db.query(`UPDATE workspaces SET enabled_modules = '["metrics"]'::jsonb WHERE id = $1`, [manual]);

    await db.query(readSql());

    const { rows } = await db.query<{ id: string; enabled_modules: string[] }>(
      `SELECT id, enabled_modules FROM workspaces WHERE id = ANY($1::uuid[])`, [[backfilled, manual]]);
    const byId = new Map(rows.map((r) => [r.id, r.enabled_modules]));
    assert.deepEqual([...(byId.get(backfilled) ?? [])].sort(), ['documents', 'fleet', 'records']);
    assert.deepEqual(byId.get(manual), ['metrics']);
  });
});
