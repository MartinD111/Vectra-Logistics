import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db } from '../../core/db';
import { workspacesService } from './workspaces.service';
import { workspacesRepository } from './workspaces.repository';
import { KIND_SEED_MODULES } from './workspaces.types';

const companyId = randomUUID();
const adminId = randomUUID();
const presetA = randomUUID();
const presetB = randomUUID();
let wsId: string;

describe('workspaces service: kinds and preset sync', () => {
  before(async () => {
    assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');
    await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'Workspaces Service Test')`, [companyId]);
    await db.query(
      `INSERT INTO workspace_presets (id, company_id, name, enabled_modules) VALUES
         ($1, $3, 'svc preset A', '["records","fleet"]'::jsonb),
         ($2, $3, 'svc preset B', '["fleet","documents"]'::jsonb)`,
      [presetA, presetB, companyId],
    );
    await db.query(
      `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
       VALUES ($1, $2, $3, 'x', 'Svc', 'Admin', 'admin', TRUE)`,
      [adminId, companyId, `svc-${adminId}@example.test`],
    );
  });

  after(async () => {
    await db.query(`DELETE FROM activity_events WHERE tenant_id = $1`, [companyId]).catch(() => undefined);
    await db.query(`DELETE FROM workspaces WHERE company_id = $1`, [companyId]);
    await db.query(`DELETE FROM workspace_presets WHERE company_id = $1`, [companyId]);
    await db.query(`DELETE FROM users WHERE id = $1`, [adminId]);
    await db.query(`DELETE FROM companies WHERE id = $1`, [companyId]);
  });

  it('createDefaultWorkspace is idempotent per dispatcher kind and seeds modules', async () => {
    const a = await workspacesService.createDefaultWorkspace(companyId, 'Workspaces Service Test', adminId);
    const b = await workspacesService.createDefaultWorkspace(companyId, 'Workspaces Service Test', adminId);
    wsId = a.id;
    assert.equal(a.id, b.id);
    assert.equal(a.kind, 'dispatcher');
    assert.deepEqual(a.enabled_modules, KIND_SEED_MODULES.dispatcher);
  });

  it('applyPresets persists the union, removePreset recomputes, last removal falls back to seed', async () => {
    const applied = await workspacesService.applyPresets(wsId, companyId, 'admin', adminId, {
      preset_ids: [presetA, presetB],
    });
    assert.deepEqual([...applied.enabled_modules].sort(), ['documents', 'fleet', 'records']);
    assert.equal(applied.presets.length, 2);

    const stored = await workspacesRepository.findWorkspaceById(wsId);
    assert.deepEqual([...stored!.enabled_modules].sort(), ['documents', 'fleet', 'records']);

    const afterOne = await workspacesService.removePreset(wsId, presetA, companyId, 'admin', adminId);
    assert.deepEqual([...afterOne.enabled_modules].sort(), ['documents', 'fleet']);

    const afterAll = await workspacesService.removePreset(wsId, presetB, companyId, 'admin', adminId);
    assert.deepEqual(afterAll.enabled_modules, KIND_SEED_MODULES.dispatcher);
  });

  it('getWorkspaceWithPresets returns the stored column value', async () => {
    await db.query(`UPDATE workspaces SET enabled_modules = '["metrics"]'::jsonb WHERE id = $1`, [wsId]);
    const ws = await workspacesRepository.getWorkspaceWithPresets(wsId);
    assert.deepEqual(ws!.enabled_modules, ['metrics']);
    assert.deepEqual(ws!.presets, []);
  });

  it('updates persisted workspace defaults and module discovery for the owning admin', async () => {
    const updated = await workspacesService.updateSettings(wsId, companyId, 'admin', adminId, {
      locale: 'sl', currency: 'EUR', enabled_modules: ['records', 'metrics'], header_title: 'Operations',
    });
    assert.equal(updated.locale, 'sl');
    assert.equal(updated.currency, 'EUR');
    assert.deepEqual(updated.enabled_modules, ['records', 'metrics']);
    assert.equal(updated.header_title, 'Operations');
  });

  it('findWorkspaceByCompany prefers dispatcher even when a spedition row is older', async () => {
    await db.query(
      `INSERT INTO workspaces (company_id, name, slug, kind, created_at)
       VALUES ($1, 'older sped', $2, 'spedition', NOW() - INTERVAL '10 days')`,
      [companyId, `svc-sped-${companyId}`],
    );
    const ws = await workspacesRepository.findWorkspaceByCompany(companyId);
    assert.equal(ws!.id, wsId);
    assert.equal(ws!.kind, 'dispatcher');
  });
});
