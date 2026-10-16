// Tenant Workspace container + generic type-preset types.
// A preset is tenant-owned DATA (which generic modules to enable), never
// hardcoded platform logic — see CLAUDE.md §1, §5.

export const WORKSPACE_KINDS = ['dispatcher', 'spedition', 'delivery'] as const;
export type WorkspaceKind = (typeof WORKSPACE_KINDS)[number];

/** Default navigation modules seeded when a workspace of a kind is created. */
export const KIND_SEED_MODULES: Record<WorkspaceKind, string[]> = {
  dispatcher: ['records', 'fleet', 'programs', 'automations', 'documents', 'marketplace', 'metrics', 'dispatch'],
  spedition: ['records', 'programs', 'templates', 'documents', 'marketplace', 'automations'],
  delivery: ['records', 'fleet', 'programs', 'automations', 'documents'],
};

export interface Workspace {
  id: string;
  company_id: string;
  name: string;
  slug: string;
  kind: WorkspaceKind;
  enabled_modules: string[];
  logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  header_title: string | null;
  locale: string;
  currency: string;
  theme: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface WorkspacePreset {
  id: string;
  company_id: string | null; // null => shared/system seed preset
  name: string;
  description: string | null;
  icon: string | null;
  enabled_modules: string[];
  is_system_seed: boolean;
  created_at: Date;
}

/** A workspace plus the presets (types) applied to it and the union of enabled modules. */
export interface WorkspaceWithPresets extends Workspace {
  presets: WorkspacePreset[];
}

/** Row shape returned by GET /workspaces (company workspace list). */
export interface WorkspaceListItem {
  id: string;
  slug: string;
  name: string;
  kind: WorkspaceKind;
  enabled_modules: string[];
  logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  header_title: string | null;
  locale: string;
  currency: string;
  created_at: Date;
}

export interface WorkspaceBrandingUpdate {
  name?: string;
  logo_url?: string | null;
  primary_color?: string | null;
  accent_color?: string | null;
  header_title?: string | null;
  theme?: Record<string, unknown>;
}

export interface WorkspaceSettingsUpdate extends WorkspaceBrandingUpdate {
  locale?: string;
  currency?: string;
  enabled_modules?: string[];
}
