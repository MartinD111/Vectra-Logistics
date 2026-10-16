import { AppError } from '../../core/errors/AppError';
import { recordEvent } from '../../core/events/activityLog';
import { workspacesRepository } from './workspaces.repository';
import { withTransaction } from '../../core/db/transaction';
import { unionModules } from './workspaces.repository';
import {
  KIND_SEED_MODULES,
  Workspace,
  WorkspaceKind,
  WorkspaceListItem,
  WorkspacePreset,
  WorkspaceWithPresets,
} from './workspaces.types';
import { CreateWorkspaceSchema } from './dto/create-workspace.dto';
import { UpdateBrandingSchema } from './dto/update-branding.dto';
import { ApplyPresetsSchema } from './dto/apply-presets.dto';
import { UpdateSettingsSchema } from './dto/update-settings.dto';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'workspace';
}

const KIND_LABEL: Record<WorkspaceKind, string> = {
  dispatcher: 'Dispatcher',
  spedition: 'Spedition',
  delivery: 'Delivery',
};

class WorkspacesService {
  // ── Presets (workspace "types") ──────────────────────────────────────────────

  /** Seed presets + the caller company's own custom presets. */
  async listPresets(companyId: string | null): Promise<WorkspacePreset[]> {
    return workspacesRepository.findPresetsForCompany(companyId);
  }

  // ── Workspace lifecycle ──────────────────────────────────────────────────────

  /**
   * Create the default workspace for a company (called on signup). Idempotent:
   * if the company already has a workspace, returns it. Emits workspace.created.
   */
  async createDefaultWorkspace(
    companyId: string,
    companyName: string,
    actorId: string | null,
  ): Promise<Workspace> {
    const existing = await workspacesRepository.findWorkspaceOfKind(companyId, 'dispatcher');
    if (existing) return existing;

    const name = companyName?.trim() || 'My Workspace';
    // Slug uniqueness: suffix with a short company-id fragment to avoid clashes.
    const slug = `${slugify(name)}-${companyId.slice(0, 8)}`;
    const ws = await workspacesRepository.createWorkspace(companyId, name, slug, name);

    await recordEvent({
      tenantId: companyId,
      actorId,
      verb: 'workspace.created',
      objectType: 'workspace',
      objectId: ws.id,
      payload: { name: ws.name, slug: ws.slug },
    });
    return ws;
  }

  async listForCompany(companyId: string): Promise<WorkspaceListItem[]> {
    return workspacesRepository.findWorkspacesByCompany(companyId);
  }

  /**
   * Create-on-open for a workspace kind. Admin-only and idempotent per
   * (company, kind): a transaction-scoped advisory lock serialises concurrent
   * calls so exactly one row is ever inserted.
   */
  async createForKind(
    companyId: string,
    requestingRole: string,
    actorId: string | null,
    body: unknown,
  ): Promise<{ workspace: WorkspaceListItem; created: boolean }> {
    if (requestingRole !== 'admin') {
      throw new AppError(403, 'Only an admin can create a workspace');
    }
    const parsed = CreateWorkspaceSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const { kind } = parsed.data;
    if (kind === 'delivery') {
      throw new AppError(400, 'Delivery workspaces are not available yet');
    }

    const result = await withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workspace:${companyId}:${kind}`]);

      const existing = await workspacesRepository.findWorkspaceOfKindTx(client, companyId, kind);
      if (existing) return { workspace: existing, created: false };

      const companyName =
        (await workspacesRepository.findCompanyNameTx(client, companyId))?.trim() || 'My Company';
      const name = `${companyName} ${KIND_LABEL[kind]}`;
      const slug = `${slugify(companyName)}-${kind}-${companyId.slice(0, 8)}`;
      const inserted = await workspacesRepository.insertWorkspaceOfKindTx(client, {
        companyId,
        name,
        slug,
        headerTitle: name,
        kind,
        enabledModules: KIND_SEED_MODULES[kind],
      });
      if (!inserted) throw new AppError(409, 'Workspace slug already in use');
      return { workspace: inserted, created: true };
    });

    if (result.created) {
      await recordEvent({
        tenantId: companyId,
        actorId,
        verb: 'workspace.created',
        objectType: 'workspace',
        objectId: result.workspace.id,
        payload: { name: result.workspace.name, slug: result.workspace.slug, kind },
      });
    }
    return result;
  }

  async getWorkspaceForCompany(companyId: string): Promise<WorkspaceWithPresets | null> {
    const ws = await workspacesRepository.findWorkspaceByCompany(companyId);
    if (!ws) return null;
    return workspacesRepository.getWorkspaceWithPresets(ws.id);
  }

  async getWorkspace(
    workspaceId: string,
    requestingCompanyId: string | null,
    requestingRole: string,
  ): Promise<WorkspaceWithPresets> {
    const ws = await workspacesRepository.getWorkspaceWithPresets(workspaceId);
    if (!ws) throw new AppError(404, 'Workspace not found');
    if (ws.company_id !== requestingCompanyId) {
      throw new AppError(403, 'Forbidden');
    }
    return ws;
  }

  // ── Branding (admin) ──────────────────────────────────────────────────────────

  async updateBranding(
    workspaceId: string,
    requestingCompanyId: string | null,
    requestingRole: string,
    actorId: string | null,
    body: unknown,
  ): Promise<Workspace> {
    await this.assertAdminOwner(workspaceId, requestingCompanyId, requestingRole);

    const parsed = UpdateBrandingSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    const updated = await workspacesRepository.updateBranding(workspaceId, parsed.data);
    if (!updated) throw new AppError(404, 'Workspace not found');

    await recordEvent({
      tenantId: updated.company_id,
      actorId,
      verb: 'workspace.branding.updated',
      objectType: 'workspace',
      objectId: workspaceId,
      payload: { fields: Object.keys(parsed.data) },
    });
    return updated;
  }

  async updateSettings(
    workspaceId: string,
    requestingCompanyId: string | null,
    requestingRole: string,
    actorId: string | null,
    body: unknown,
  ): Promise<Workspace> {
    await this.assertAdminOwner(workspaceId, requestingCompanyId, requestingRole);
    const parsed = UpdateSettingsSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const updated = await workspacesRepository.updateSettings(workspaceId, parsed.data);
    if (!updated) throw new AppError(404, 'Workspace not found');
    await recordEvent({
      tenantId: updated.company_id, actorId, verb: 'workspace.settings.updated',
      objectType: 'workspace', objectId: workspaceId, payload: { fields: Object.keys(parsed.data) },
    });
    return updated;
  }

  // ── Presets applied to a workspace (the selectable "types") ──────────────────

  async applyPresets(
    workspaceId: string,
    requestingCompanyId: string | null,
    requestingRole: string,
    actorId: string | null,
    body: unknown,
  ): Promise<WorkspaceWithPresets> {
    const ws = await this.assertAdminOwner(workspaceId, requestingCompanyId, requestingRole);

    const parsed = ApplyPresetsSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    for (const presetId of parsed.data.preset_ids) {
      const preset = await workspacesRepository.findPresetById(presetId);
      if (!preset) throw new AppError(404, `Preset ${presetId} not found`);
      // A tenant may apply system seeds or its own presets, not another tenant's.
      if (preset.company_id && preset.company_id !== ws.company_id) {
        throw new AppError(403, 'Cannot apply another tenant\'s preset');
      }
      await workspacesRepository.applyPreset(workspaceId, presetId);
      await recordEvent({
        tenantId: ws.company_id,
        actorId,
        verb: 'workspace.preset.applied',
        objectType: 'preset',
        objectId: presetId,
        payload: { workspace_id: workspaceId, preset_name: preset.name },
      });
    }

    return this.syncEnabledModules(ws);
  }

  async removePreset(
    workspaceId: string,
    presetId: string,
    requestingCompanyId: string | null,
    requestingRole: string,
    actorId: string | null,
  ): Promise<WorkspaceWithPresets> {
    const ws = await this.assertAdminOwner(workspaceId, requestingCompanyId, requestingRole);
    await workspacesRepository.removePreset(workspaceId, presetId);
    await recordEvent({
      tenantId: ws.company_id,
      actorId,
      verb: 'workspace.preset.removed',
      objectType: 'preset',
      objectId: presetId,
      payload: { workspace_id: workspaceId },
    });
    return this.syncEnabledModules(ws);
  }

  // ── Internal ──────────────────────────────────────────────────────────────────

  // Persist the union of applied presets as the stored enabled_modules; fall
  // back to the kind seed when no preset remains.
  private async syncEnabledModules(ws: Workspace): Promise<WorkspaceWithPresets> {
    const applied = await workspacesRepository.findAppliedPresets(ws.id);
    const union = unionModules(applied);
    await workspacesRepository.setEnabledModules(
      ws.id,
      union.length ? union : KIND_SEED_MODULES[ws.kind],
    );
    return (await workspacesRepository.getWorkspaceWithPresets(ws.id))!;
  }

  // Mutations to a workspace (branding, types) are company-config actions and
  // require an admin of the OWNING company.
  private async assertAdminOwner(
    workspaceId: string,
    requestingCompanyId: string | null,
    requestingRole: string,
  ): Promise<Workspace> {
    const ws = await workspacesRepository.findWorkspaceById(workspaceId);
    if (!ws) throw new AppError(404, 'Workspace not found');
    if (ws.company_id !== requestingCompanyId) throw new AppError(403, 'Forbidden');
    if (requestingRole !== 'admin') {
      throw new AppError(403, 'Only an admin can change workspace settings');
    }
    return ws;
  }
}

export const workspacesService = new WorkspacesService();
