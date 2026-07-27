import { apiFetch } from './client';
import type { PluginBlockManifest } from '../miniProgram/plugins/manifest';

// Typed client for the backend plugin registry (Plan 37-04/37-05's
// `/api/v1/plugins*` routes). Mirrors actions.api.ts's established shape:
// thin apiFetch<T>() wrappers, no class, no try/catch.

export type PluginOrigin = 'builtin' | 'company' | 'ai' | 'marketplace';

export type PluginReviewStatus = 'draft' | 'submitted' | 'rejected' | 'published' | 'revoked';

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
  pinned_version_status: PluginReviewStatus;
  revoked_reason: string | null;
}

// Mirrors GET /plugins's response. `id` and `publisher_company_id` are
// required by Plan 39-08's D-06 "Available from other companies" section:
// `id` is the exact row identifier `installFromCatalog()` resolves by
// (never `plugin_id`+`version`, which is ambiguous once cross-company rows
// are visible — RESEARCH.md Open Question 2), and `publisher_company_id`
// distinguishes "my own published plugin" from "another company's" when
// filtering that section.
export interface AvailablePlugin {
  id: string;
  publisher_company_id: string | null;
  plugin_id: string;
  version: string;
  origin: PluginOrigin;
  manifest: PluginBlockManifest;
}

// Response shape of submit/approve/reject/revoke. The wire payload carries
// more fields (e.g. manifest/declared_action_kinds), but no current UI
// consumer needs them from these 4 endpoints; this type intentionally
// covers only what Plan 39-08/39-09 read.
export interface PluginVersionSummary {
  id: string;
  plugin_id: string;
  version: string;
  origin: PluginOrigin;
  status: PluginReviewStatus;
  submitted_at: string | null;
  reviewed_by_email: string | null;
  reviewed_at: string | null;
  review_reason: string | null;
  published_at: string | null;
}

// D-03's full-manifest + declared_action_kinds + publisher-name
// requirement, 1:1 with the backend's ReviewQueueItem. The trailing
// published_at/review_reason fields are what Plan 39-09's "Published — can
// be revoked" section reads (a `submitted` row from `listReviewQueue`
// simply carries `published_at: null, review_reason: null`, and vice versa
// for a `listPublishedCatalog` row's `submitted_at`).
export interface ReviewQueueItem {
  id: string;
  publisher_company_id: string;
  publisher_company_name: string;
  plugin_id: string;
  version: string;
  origin: PluginOrigin;
  title: string;
  manifest: PluginBlockManifest;
  declared_action_kinds: string[];
  status: PluginReviewStatus;
  submitted_at: string | null;
  published_at: string | null;
  review_reason: string | null;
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
  pinned_version_status: PluginReviewStatus;
  revoked_reason: string | null;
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
    pinned_version_status: raw.pinned_version_status,
    revoked_reason: raw.revoked_reason,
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
  submitForReview: async (installId: string) => {
    const { version } = await apiFetch<{ version: PluginVersionSummary }>(`${BASE}/installs/${installId}/submit`, 'POST');
    return { version };
  },
  listReviewQueue: () => apiFetch<{ queue: ReviewQueueItem[] }>(`${BASE}/marketplace/queue`, 'GET'),
  listPublishedCatalog: () => apiFetch<{ catalog: ReviewQueueItem[] }>(`${BASE}/marketplace/published`, 'GET'),
  approveVersion: (versionId: string) => apiFetch<{ version: PluginVersionSummary }>(`${BASE}/marketplace/${versionId}/approve`, 'POST'),
  rejectVersion: (versionId: string, reason: string) => apiFetch<{ version: PluginVersionSummary }>(`${BASE}/marketplace/${versionId}/reject`, 'POST', { reason }),
  revokeVersion: (versionId: string, reason: string) => apiFetch<{ version: PluginVersionSummary }>(`${BASE}/marketplace/${versionId}/revoke`, 'POST', { reason }),
  getSyncStatus: () => apiFetch<{ last_synced_at: string | null }>(`${BASE}/marketplace/sync-status`, 'GET'),
  installFromCatalog: async (versionId: string, data: { confirmed_action_kinds: string[] }) => {
    const { install } = await apiFetch<{ install: RawInstallDetail }>(`${BASE}/marketplace/${versionId}/install`, 'POST', data);
    return { install: flattenInstallDetail(install) };
  },
};
