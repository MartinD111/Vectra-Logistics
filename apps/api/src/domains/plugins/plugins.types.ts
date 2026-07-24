export type PluginOrigin = 'builtin' | 'company' | 'ai' | 'marketplace';

export interface PluginVersionRow {
  id: string;
  publisher_company_id: string | null;
  plugin_id: string;
  version: string;
  version_major: number;
  version_minor: number;
  version_patch: number;
  origin: PluginOrigin;
  title: string;
  manifest: Record<string, unknown>;
  declared_action_kinds: string[];
  created_by: string | null;
  created_at: Date;
}

export interface PluginInstallRow {
  id: string;
  tenant_id: string;
  plugin_id: string;
  pinned_version: string;
  pinned_version_id: string;
  origin_at_install: PluginOrigin;
  confirmed_action_kinds: string[];
  installed_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PluginInstallDetail {
  install: PluginInstallRow;
  manifest: Record<string, unknown>;
  granted_action_kinds: string[];
  update_available_version: string | null;
}

// `manifest` is opaque JSON on this backend type on purpose — the backend
// never re-validates a stored manifest's internal shape (that happened once,
// client-side, before install in a future phase); this domain only
// reads/writes it as a JSONB blob.
