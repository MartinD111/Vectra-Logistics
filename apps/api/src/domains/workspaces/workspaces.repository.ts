import { PoolClient } from 'pg';
import { db } from '../../core/db';
import {
  Workspace,
  WorkspaceKind,
  WorkspaceListItem,
  WorkspacePreset,
  WorkspaceWithPresets,
  WorkspaceBrandingUpdate,
  WorkspaceSettingsUpdate,
  KIND_SEED_MODULES,
} from './workspaces.types';

export function unionModules(presets: WorkspacePreset[]): string[] {
  const set = new Set<string>();
  for (const p of presets) for (const m of p.enabled_modules) set.add(m);
  return [...set];
}

class WorkspacesRepository {
  // ── Presets ────────────────────────────────────────────────────────────────

  /** System seed presets + the company's own custom presets. */
  async findPresetsForCompany(companyId: string | null): Promise<WorkspacePreset[]> {
    const { rows } = await db.query<WorkspacePreset>(
      `SELECT * FROM workspace_presets
       WHERE is_system_seed = TRUE OR company_id = $1
       ORDER BY is_system_seed DESC, name ASC`,
      [companyId],
    );
    return rows;
  }

  async findPresetById(id: string): Promise<WorkspacePreset | null> {
    const { rows } = await db.query<WorkspacePreset>(
      `SELECT * FROM workspace_presets WHERE id = $1`,
      [id],
    );
    return rows[0] ?? null;
  }

  // ── Workspaces ───────────────────────────────────────────────────────────────

  async findWorkspaceById(id: string): Promise<Workspace | null> {
    const { rows } = await db.query<Workspace>(`SELECT * FROM workspaces WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }

  async findWorkspaceByCompany(companyId: string): Promise<Workspace | null> {
    const { rows } = await db.query<Workspace>(
      `SELECT * FROM workspaces WHERE company_id = $1 ORDER BY (kind = 'dispatcher') DESC, created_at ASC LIMIT 1`,
      [companyId],
    );
    return rows[0] ?? null;
  }

  async findWorkspaceOfKind(companyId: string, kind: WorkspaceKind): Promise<Workspace | null> {
    const { rows } = await db.query<Workspace>(
      `SELECT * FROM workspaces WHERE company_id = $1 AND kind = $2 ORDER BY created_at ASC LIMIT 1`,
      [companyId, kind],
    );
    return rows[0] ?? null;
  }

  async findWorkspacesByCompany(companyId: string): Promise<WorkspaceListItem[]> {
    const { rows } = await db.query<WorkspaceListItem>(
      `SELECT id, slug, name, kind, enabled_modules, logo_url, primary_color, accent_color,
              header_title, locale, currency, created_at
       FROM workspaces WHERE company_id = $1 ORDER BY created_at ASC`,
      [companyId],
    );
    return rows;
  }

  async setEnabledModules(workspaceId: string, modules: string[]): Promise<void> {
    await db.query(
      `UPDATE workspaces SET enabled_modules = $2::jsonb, updated_at = NOW() WHERE id = $1`,
      [workspaceId, JSON.stringify(modules)],
    );
  }

  async findWorkspaceOfKindTx(
    client: PoolClient,
    companyId: string,
    kind: WorkspaceKind,
  ): Promise<WorkspaceListItem | null> {
    const { rows } = await client.query<WorkspaceListItem>(
      `SELECT id, slug, name, kind, enabled_modules, logo_url, primary_color, accent_color,
              header_title, locale, currency, created_at
       FROM workspaces WHERE company_id = $1 AND kind = $2 ORDER BY created_at ASC LIMIT 1`,
      [companyId, kind],
    );
    return rows[0] ?? null;
  }

  async findCompanyNameTx(client: PoolClient, companyId: string): Promise<string | null> {
    const { rows } = await client.query<{ name: string }>(
      `SELECT name FROM companies WHERE id = $1`,
      [companyId],
    );
    return rows[0]?.name ?? null;
  }

  async insertWorkspaceOfKindTx(
    client: PoolClient,
    input: {
      companyId: string;
      name: string;
      slug: string;
      headerTitle: string;
      kind: WorkspaceKind;
      enabledModules: string[];
    },
  ): Promise<WorkspaceListItem | null> {
    const { rows } = await client.query<WorkspaceListItem>(
      `INSERT INTO workspaces (company_id, name, slug, header_title, kind, enabled_modules)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (slug) DO NOTHING
       RETURNING id, slug, name, kind, enabled_modules, logo_url, primary_color, accent_color,
                 header_title, locale, currency, created_at`,
      [
        input.companyId,
        input.name,
        input.slug,
        input.headerTitle,
        input.kind,
        JSON.stringify(input.enabledModules),
      ],
    );
    return rows[0] ?? null;
  }

  async findAppliedPresets(workspaceId: string): Promise<WorkspacePreset[]> {
    const { rows } = await db.query<WorkspacePreset>(
      `SELECT p.* FROM workspace_presets p
       JOIN workspace_applied_presets ap ON ap.preset_id = p.id
       WHERE ap.workspace_id = $1
       ORDER BY ap.applied_at ASC`,
      [workspaceId],
    );
    return rows;
  }

  async getWorkspaceWithPresets(workspaceId: string): Promise<WorkspaceWithPresets | null> {
    const ws = await this.findWorkspaceById(workspaceId);
    if (!ws) return null;
    const presets = await this.findAppliedPresets(workspaceId);
    return { ...ws, presets };
  }

  async createWorkspace(
    companyId: string,
    name: string,
    slug: string,
    headerTitle: string,
  ): Promise<Workspace> {
    const { rows } = await db.query<Workspace>(
      `INSERT INTO workspaces (company_id, name, slug, header_title, kind, enabled_modules)
       VALUES ($1, $2, $3, $4, 'dispatcher', $5::jsonb) RETURNING *`,
      [companyId, name, slug, headerTitle, JSON.stringify(KIND_SEED_MODULES.dispatcher)],
    );
    return rows[0];
  }

  async updateBranding(id: string, patch: WorkspaceBrandingUpdate): Promise<Workspace | null> {
    const { rows } = await db.query<Workspace>(
      `UPDATE workspaces SET
         name          = COALESCE($2, name),
         logo_url      = COALESCE($3, logo_url),
         primary_color = COALESCE($4, primary_color),
         accent_color  = COALESCE($5, accent_color),
         header_title  = COALESCE($6, header_title),
         theme         = COALESCE($7, theme),
         updated_at    = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        patch.name ?? null,
        patch.logo_url ?? null,
        patch.primary_color ?? null,
        patch.accent_color ?? null,
        patch.header_title ?? null,
        patch.theme ? JSON.stringify(patch.theme) : null,
      ],
    );
    return rows[0] ?? null;
  }

  async updateSettings(id: string, patch: WorkspaceSettingsUpdate): Promise<Workspace | null> {
    const { rows } = await db.query<Workspace>(
      `UPDATE workspaces SET
         name = COALESCE($2, name), header_title = COALESCE($3, header_title),
         logo_url = CASE WHEN $4::boolean THEN $5 ELSE logo_url END,
         primary_color = CASE WHEN $6::boolean THEN $7 ELSE primary_color END,
         accent_color = CASE WHEN $8::boolean THEN $9 ELSE accent_color END,
         theme = COALESCE($10::jsonb, theme), locale = COALESCE($11, locale),
         currency = COALESCE($12, currency),
         enabled_modules = COALESCE($13::jsonb, enabled_modules), updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [
        id, patch.name ?? null, patch.header_title ?? null,
        Object.prototype.hasOwnProperty.call(patch, 'logo_url'), patch.logo_url ?? null,
        Object.prototype.hasOwnProperty.call(patch, 'primary_color'), patch.primary_color ?? null,
        Object.prototype.hasOwnProperty.call(patch, 'accent_color'), patch.accent_color ?? null,
        patch.theme ? JSON.stringify(patch.theme) : null, patch.locale ?? null, patch.currency ?? null,
        patch.enabled_modules ? JSON.stringify([...new Set(patch.enabled_modules)]) : null,
      ],
    );
    return rows[0] ?? null;
  }

  async applyPreset(workspaceId: string, presetId: string): Promise<void> {
    await db.query(
      `INSERT INTO workspace_applied_presets (workspace_id, preset_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [workspaceId, presetId],
    );
  }

  async removePreset(workspaceId: string, presetId: string): Promise<void> {
    await db.query(
      `DELETE FROM workspace_applied_presets WHERE workspace_id = $1 AND preset_id = $2`,
      [workspaceId, presetId],
    );
  }
}

export const workspacesRepository = new WorkspacesRepository();
