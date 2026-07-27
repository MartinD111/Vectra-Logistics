export type PluginReviewStatus = 'draft' | 'submitted' | 'rejected' | 'published' | 'revoked';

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
  status: PluginReviewStatus;
  submitted_at: Date | null;
  reviewed_by: string | null;
  reviewed_by_email: string | null;
  reviewed_at: Date | null;
  review_reason: string | null;
  published_at: Date | null;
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
  pinned_version_status: PluginReviewStatus;
  revoked_reason: string | null;
}

// D-03's review queue row — full manifest + declared_action_kinds already on
// PluginVersionRow, plus the publishing company name.
export interface ReviewQueueItem extends PluginVersionRow {
  publisher_company_name: string;
}

export interface MarketplaceSyncLogRow {
  id: string;
  imported_at: Date;
  imported_by: string | null;
  bundle_exported_at: Date;
  versions_imported: number;
  versions_skipped: number;
}

export interface ImportCatalogResult {
  imported: number;
  skipped: number;
}

export interface ExportBundleVersion {
  publisher_company_id: string;
  publisher_company_name: string;
  plugin_id: string;
  version: string;
  version_major: number;
  version_minor: number;
  version_patch: number;
  origin: PluginOrigin;
  title: string;
  manifest: Record<string, unknown>;
  declared_action_kinds: string[];
  status: PluginReviewStatus;
  published_at: string | null;
  reviewed_by_email: string | null;
  review_reason: string | null;
}

export interface ExportBundle {
  schema_version: 1;
  exported_at: string;
  exported_by_email: string | null;
  versions: ExportBundleVersion[];
}

// `manifest` is opaque JSON on this backend type on purpose — the backend
// never re-validates a stored manifest's internal shape (that happened once,
// client-side, before install in a future phase); this domain only
// reads/writes it as a JSONB blob.
