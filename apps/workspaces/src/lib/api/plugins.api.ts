import { apiFetch } from './client';
import type { PluginBlockManifest } from '../miniProgram/plugins/manifest';

// Typed client for the backend plugin registry (Plan 37-04/37-05's
// `/api/v1/plugins*` routes). Mirrors actions.api.ts's established shape:
// thin apiFetch<T>() wrappers, no class, no try/catch.

export type PluginOrigin = 'builtin' | 'company' | 'ai' | 'marketplace';

// Full-manifest-carrying shape — deliberately DIFFERENT from a
// metadata-only draft: registry.ts's hydrate() needs the complete manifest
// (settingsSchema/uiSchema/logic) to actually register a renderable plugin
// block, not just install bookkeeping fields.
export interface InstalledPlugin {
  install_id: string;
  plugin_id: string;
  pinned_version: string;
  origin: PluginOrigin;
  manifest: PluginBlockManifest;
  granted_action_kinds: string[];
  update_available_version: string | null;
}

// Mirrors GET /plugins's response — used by a future authoring UI, not
// required by this phase's own tasks, but establishes the shape Plan 38/39
// build on.
export interface AvailablePlugin {
  plugin_id: string;
  version: string;
  origin: PluginOrigin;
  manifest: PluginBlockManifest;
}

const BASE = '/api/v1/plugins';

// Pre-existing Phase 37 wire-shape fix (Plan 38-03): the backend's install-
// returning endpoints (GET /installs, POST /:id/install, POST
// /installs/:id/upgrade, and this plan's new POST /author, POST
// /installs/:id/grant-capabilities) all actually send the nested
// `PluginInstallDetail` shape (`{ install: { id, plugin_id, pinned_version,
// origin_at_install, ... }, manifest, granted_action_kinds,
// update_available_version }`), not a flat `InstalledPlugin`. `manifest`,
// `granted_action_kinds`, and `update_available_version` were already
// correctly flat; only `install_id`/`plugin_id`/`pinned_version`/`origin`
// needed unwrapping from `raw.install.*`. Every method below now routes
// through `flattenInstallDetail()` so callers always get a genuinely flat
// `InstalledPlugin`.
interface RawInstallDetail {
  install: {
    id: string;
    tenant_id: string;
    plugin_id: string;
    pinned_version: string;
    pinned_version_id: string;
    origin_at_install: PluginOrigin;
    confirmed_action_kinds: string[];
    installed_by: string | null;
    created_at: string;
    updated_at: string;
  };
  manifest: PluginBlockManifest;
  granted_action_kinds: string[];
  update_available_version: string | null;
}

export function flattenInstallDetail(raw: RawInstallDetail): InstalledPlugin {
  return {
    install_id: raw.install.id,
    plugin_id: raw.install.plugin_id,
    pinned_version: raw.install.pinned_version,
    origin: raw.install.origin_at_install,
    manifest: raw.manifest,
    granted_action_kinds: raw.granted_action_kinds,
    update_available_version: raw.update_available_version,
  };
}

export const pluginsApi = {
  listAvailable: () => apiFetch<{ plugins: AvailablePlugin[] }>(BASE, 'GET'),
  listVersions: (pluginId: string) => apiFetch<{ versions: unknown[] }>(`${BASE}/${pluginId}/versions`, 'GET'),
  listInstalls: async () => {
    const { installs } = await apiFetch<{ installs: RawInstallDetail[] }>(`${BASE}/installs`, 'GET');
    return { installs: installs.map(flattenInstallDetail) };
  },
  install: async (pluginId: string, data: { version: string; confirmed_action_kinds: string[] }) => {
    const { install } = await apiFetch<{ install: RawInstallDetail }>(`${BASE}/${pluginId}/install`, 'POST', data);
    return { install: flattenInstallDetail(install) };
  },
  upgrade: async (installId: string, data: { version: string; confirmed_action_kinds?: string[] }) => {
    const { install } = await apiFetch<{ install: RawInstallDetail }>(`${BASE}/installs/${installId}/upgrade`, 'POST', data);
    return { install: flattenInstallDetail(install) };
  },
  author: async (data: { pluginId: string; manifest: PluginBlockManifest }) => {
    const { install } = await apiFetch<{ install: RawInstallDetail }>(`${BASE}/author`, 'POST', data);
    return { install: flattenInstallDetail(install) };
  },
  grantCapabilities: async (installId: string) => {
    const { install } = await apiFetch<{ install: RawInstallDetail }>(`${BASE}/installs/${installId}/grant-capabilities`, 'POST');
    return { install: flattenInstallDetail(install) };
  },
  uninstall: (installId: string) => apiFetch<void>(`${BASE}/installs/${installId}`, 'DELETE'),
};
