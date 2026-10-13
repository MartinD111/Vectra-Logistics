// Projects organize a tenant's programs and provide automatic per-project
// statistics (read from the activity_events event spine via project_id).

export type ProjectType = 'generic' | 'logistics' | 'ltl';

/** Lightweight navigation contract: excludes document/program payloads. */
export interface NavigationSummary {
  projects: { id: string; name: string; folder_id: string | null }[];
  programs: { id: string; name: string; project_id: string | null }[];
  pages: { id: string; title: string; project_id: string; parent_page_id: string | null }[];
  folders: { id: string; name: string; icon: string | null; parent_id: string | null }[];
}

export interface Project {
  id: string;
  company_id: string;
  name: string;
  description: string | null;
  color: string | null;
  folder_id: string | null;
  type: ProjectType;
  status: string;
  owner_id: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  archived_at: Date | null;
}

export interface Program {
  id: string;
  company_id: string;
  project_id: string | null;
  folder_id: string | null;
  name: string;
  description: string | null;
  type: string;
  status: string;
  is_template: boolean;
  config: Record<string, unknown>;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  archived_at: Date | null;
}

export interface ProjectWithCounts extends Project {
  program_count: number;
}

/** Automatic per-project statistics, computed from the event spine. */
export interface ProjectStats {
  project_id: string;
  program_count: number;
  total_events: number;
  events_last_7d: number;
  by_verb: { verb: string; count: number }[];
  last_activity_at: string | null;
}

// Project pages — Notion-like composable docs/dashboards. Content is a
// versioned block-document (config JSONB); the server stores it opaquely and
// the frontend owns block semantics, same stance as programs.config.
export interface ProjectPage {
  id: string;
  company_id: string;
  project_id: string;
  parent_page_id: string | null;
  title: string;
  icon: string | null;
  is_default: boolean;
  sort_order: number;
  config: Record<string, unknown>;
  cover_image_url: string | null;
  header_settings: Record<string, unknown>;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  archived_at: Date | null;
}

export interface ActivityEventRow {
  id: string;
  actor_id: string | null;
  verb: string;
  object_type: string;
  object_id: string | null;
  project_id: string | null;
  payload: Record<string, unknown>;
  occurred_at: string;
}

export interface ProgramRun {
  id: string;
  program_id: string;
  project_id: string;
  status: string;
  input_data: Record<string, unknown>;
  output_data: Record<string, unknown>;
  error_details: Record<string, unknown> | null;
  started_at: Date | null;
  completed_at: Date | null;
  created_by: string | null;
  created_at: Date;
}

export interface ProgramRunInsert {
  program_id: string;
  project_id: string;
  status?: string;
  input_data?: Record<string, unknown>;
  output_data?: Record<string, unknown>;
  error_details?: Record<string, unknown> | null;
  started_at?: Date | null;
  completed_at?: Date | null;
  created_by?: string | null;
}

export interface ProjectMetric {
  id: string;
  project_id: string;
  name: string;
  value: unknown;
  source: string;
  program_run_id: string | null;
  recorded_at: Date;
  recorded_by: string | null;
}

export interface ProjectMetricInsert {
  project_id: string;
  name: string;
  value: unknown;
  source?: string;
  program_run_id?: string | null;
  recorded_by?: string | null;
}
