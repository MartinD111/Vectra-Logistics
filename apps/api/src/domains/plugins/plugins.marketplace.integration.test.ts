import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { db } from '../../core/db';

// ── Fixture scaffolding ─────────────────────────────────────────────────────
// This suite talks to the real dev Postgres (same `db` pool every repository
// uses) to prove MKT-03's cross-tenant catalog visibility split at the
// database level — a mocked-repository unit test cannot prove an actual
// cross-tenant SQL predicate behaves correctly. All rows are scoped to
// dedicated throwaway company_ids and fully cleaned up in `after`.

const companyAId = randomUUID();
const companyBId = randomUUID();
const testCompanyIds = [companyAId, companyBId];

let publishedVersionId: string;
let draftVersionId: string;
let installId: string;

before(async () => {
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'MKT-03 Test Co A'), ($2, 'MKT-03 Test Co B')`,
    [companyAId, companyBId],
  );

  const { rows: publishedRows } = await db.query(
    `INSERT INTO plugin_versions
       (publisher_company_id, plugin_id, version, version_major, version_minor, version_patch, origin, title, manifest, status)
     VALUES ($1, 'mkt03.published', '1.0.0', 1, 0, 0, 'company', 'Published Test Plugin', '{}'::jsonb, 'published')
     RETURNING id`,
    [companyAId],
  );
  publishedVersionId = publishedRows[0].id;

  const { rows: draftRows } = await db.query(
    `INSERT INTO plugin_versions
       (publisher_company_id, plugin_id, version, version_major, version_minor, version_patch, origin, title, manifest, status)
     VALUES ($1, 'mkt03.secret', '1.0.0', 1, 0, 0, 'company', 'Secret Draft Plugin', '{}'::jsonb, 'draft')
     RETURNING id`,
    [companyAId],
  );
  draftVersionId = draftRows[0].id;

  const { rows: installRows } = await db.query(
    `INSERT INTO plugin_installs
       (tenant_id, plugin_id, pinned_version, pinned_version_id, origin_at_install, confirmed_action_kinds)
     VALUES ($1, 'mkt03.published', '1.0.0', $2, 'company', '{}')
     RETURNING id`,
    [companyAId, publishedVersionId],
  );
  installId = installRows[0].id;
});

after(async () => {
  await db.query(`DELETE FROM plugin_installs WHERE tenant_id = ANY($1::uuid[])`, [testCompanyIds]);
  await db.query(`DELETE FROM plugin_versions WHERE publisher_company_id = ANY($1::uuid[])`, [testCompanyIds]);
  await db.query(`DELETE FROM companies WHERE id = ANY($1::uuid[])`, [testCompanyIds]);
});

test('MKT-03: a published version from another company is visible cross-tenant', async () => {
  const { rows } = await db.query(
    `SELECT id FROM plugin_versions_visible($1) WHERE id = $2`,
    [companyBId, publishedVersionId],
  );
  assert.equal(rows.length, 1);
});

test('MKT-03: a draft version from another company is NOT visible cross-tenant', async () => {
  const { rows } = await db.query(
    `SELECT id FROM plugin_versions_visible($1) WHERE id = $2`,
    [companyBId, draftVersionId],
  );
  assert.equal(rows.length, 0);
});

test('MKT-03: plugin_installs stays tenant_id-scoped and untouched by the marketplace visibility change', async () => {
  const { rows: otherTenantRows } = await db.query(
    `SELECT id FROM plugin_installs WHERE tenant_id = $1 AND id = $2`,
    [companyBId, installId],
  );
  assert.equal(otherTenantRows.length, 0);

  const { rows: ownTenantRows } = await db.query(
    `SELECT id FROM plugin_installs WHERE tenant_id = $1 AND id = $2`,
    [companyAId, installId],
  );
  assert.equal(ownTenantRows.length, 1);
});

test('MKT-03: a company can always see its own draft version regardless of status', async () => {
  const { rows } = await db.query(
    `SELECT id FROM plugin_versions_visible($1) WHERE id = $2`,
    [companyAId, draftVersionId],
  );
  assert.equal(rows.length, 1);
});
