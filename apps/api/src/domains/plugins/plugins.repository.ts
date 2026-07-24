import { db } from '../../core/db';
import type {
  PluginInstallDetail,
  PluginInstallRow,
  PluginVersionRow,
} from './plugins.types';

// Every install row this repository ever assembles into a `PluginInstallDetail`
// is a join of `plugin_installs` + `plugin_versions` (for the pinned version's
// manifest) + a correlated subquery for the latest visible version — see
// `listInstalls` below for why the latest-version lookup is folded into that
// one statement instead of an extra per-row query.
type InstallJoinRow = PluginInstallRow & {
  manifest: Record<string, unknown>;
  latest_version: string | null;
};

class PluginsRepository {
  // Centralized cross-tenant-visibility query: builtin (publisher_company_id
  // IS NULL) or the caller's own company-published rows, DISTINCT ON plugin_id
  // taking the highest semver (major/minor/patch, never a lexicographic
  // `version` sort). Every other "latest version" query in this file mirrors
  // this exact ORDER BY. Plain pooled read — never called inside a transaction.
  async listVisiblePlugins(tenantId: string): Promise<PluginVersionRow[]> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT DISTINCT ON (plugin_id) * FROM plugin_versions
       WHERE publisher_company_id IS NULL OR publisher_company_id = $1
       ORDER BY plugin_id, version_major DESC, version_minor DESC, version_patch DESC`,
      [tenantId],
    );
    return rows;
  }

  async latestVersionFor(tenantId: string, pluginId: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions
       WHERE (publisher_company_id IS NULL OR publisher_company_id = $1) AND plugin_id = $2
       ORDER BY version_major DESC, version_minor DESC, version_patch DESC
       LIMIT 1`,
      [tenantId, pluginId],
    );
    return rows[0] ?? null;
  }

  // Resolves the exact pinned version a user is confirming, before any
  // transaction opens — used by Plan 37-04's install/upgrade validation.
  async getVersion(tenantId: string, pluginId: string, version: string): Promise<PluginVersionRow | null> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions
       WHERE (publisher_company_id IS NULL OR publisher_company_id = $1)
         AND plugin_id = $2 AND version = $3`,
      [tenantId, pluginId, version],
    );
    return rows[0] ?? null;
  }

  async listVersions(tenantId: string, pluginId: string): Promise<PluginVersionRow[]> {
    const { rows } = await db.query<PluginVersionRow>(
      `SELECT * FROM plugin_versions
       WHERE (publisher_company_id IS NULL OR publisher_company_id = $1) AND plugin_id = $2
       ORDER BY version_major DESC, version_minor DESC, version_patch DESC`,
      [tenantId, pluginId],
    );
    return rows;
  }

  // Two SQL statements total, regardless of install-row count:
  //   1) plugin_installs joined to plugin_versions (pinned manifest) plus a
  //      correlated subquery computing each row's latest visible version —
  //      this keeps "update available?" out of a per-row `latestVersionFor`
  //      call, which would otherwise reintroduce the exact N+1 shape this
  //      method's grants query (2) is written to avoid.
  //   2) one batched `array_agg` grants query keyed by ANY($1::uuid[]).
  // Plain pooled read — called standalone by plugins.service.ts::listInstalls,
  // never inside a transaction.
  async listInstalls(tenantId: string): Promise<PluginInstallDetail[]> {
    const { rows } = await db.query<InstallJoinRow>(
      `SELECT pi.*, pv.manifest AS manifest,
         (
           SELECT lv.version FROM plugin_versions lv
           WHERE (lv.publisher_company_id IS NULL OR lv.publisher_company_id = pi.tenant_id)
             AND lv.plugin_id = pi.plugin_id
           ORDER BY lv.version_major DESC, lv.version_minor DESC, lv.version_patch DESC
           LIMIT 1
         ) AS latest_version
       FROM plugin_installs pi
       JOIN plugin_versions pv ON pv.id = pi.pinned_version_id
       WHERE pi.tenant_id = $1
       ORDER BY pi.created_at DESC`,
      [tenantId],
    );

    const installIds = rows.map((row) => row.id);
    const { rows: grantRows } = await db.query<{ plugin_install_id: string; kinds: string[] }>(
      `SELECT plugin_install_id, array_agg(action_kind) AS kinds
       FROM installed_action_grants
       WHERE plugin_install_id = ANY($1::uuid[])
       GROUP BY plugin_install_id`,
      [installIds],
    );
    const grantsByInstallId = new Map<string, string[]>();
    for (const grantRow of grantRows) {
      grantsByInstallId.set(grantRow.plugin_install_id, grantRow.kinds);
    }

    return rows.map((row) => {
      const { manifest, latest_version, ...install } = row;
      const updateAvailableVersion =
        latest_version && latest_version !== install.pinned_version ? latest_version : null;
      return {
        install,
        manifest,
        granted_action_kinds: grantsByInstallId.get(install.id) ?? [],
        update_available_version: updateAvailableVersion,
      };
    });
  }
}

export const pluginsRepository = new PluginsRepository();
