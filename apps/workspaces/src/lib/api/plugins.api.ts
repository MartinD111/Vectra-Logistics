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

export const pluginsApi = {
  listAvailable: () => apiFetch<{ plugins: AvailablePlugin[] }>(BASE, 'GET'),
  listVersions: (pluginId: string) => apiFetch<{ versions: unknown[] }>(`${BASE}/${pluginId}/versions`, 'GET'),
  listInstalls: () => apiFetch<{ installs: InstalledPlugin[] }>(`${BASE}/installs`, 'GET'),
  install: (pluginId: string, data: { version: string; confirmed_action_kinds: string[] }) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/${pluginId}/install`, 'POST', data),
  upgrade: (installId: string, data: { version: string; confirmed_action_kinds?: string[] }) =>
    apiFetch<{ install: InstalledPlugin }>(`${BASE}/installs/${installId}/upgrade`, 'POST', data),
  uninstall: (installId: string) => apiFetch<void>(`${BASE}/installs/${installId}`, 'DELETE'),
};
