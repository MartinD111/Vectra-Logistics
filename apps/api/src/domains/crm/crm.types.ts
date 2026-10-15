export interface ClientRecord {
  id: string;
  company_id: string;
  name: string;
  country: string;
  vat_id: string | null;
  email: string | null;
  credit_limit: number;
  outstanding_balance: number;
  default_rate_eur: number | null;
  notes: string | null;
  address: string | null;
  responsible_employee_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ClientProjectLinkRecord {
  id: string;
  company_id: string;
  client_id: string;
  project_id: string;
  override_rate_eur: number | null;
  override_responsible_employee_id: string | null;
  override_notes: string | null;
  created_at: Date;
  updated_at: Date;
}

/** Merged view: override ?? client global default, resolved in the service layer (D-02). */
export interface ResolvedClientProjectView {
  client_id: string;
  project_id: string;
  rate_eur: number | null;
  responsible_employee_id: string | null;
  notes: string | null;
  is_overridden: {
    rate: boolean;
    responsible_employee: boolean;
    notes: boolean;
  };
}

/** Notion-like block-canvas page for a client's detail view — one row per client (D-05/D-06). */
export interface ClientPageRecord {
  id: string;
  company_id: string;
  client_id: string;
  title: string;
  icon: string | null;
  config: Record<string, unknown>;
  cover_image_url: string | null;
  header_settings: Record<string, unknown>;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

/** A single entry in a client's merged emails/invoices/kpi timeline feed. */
export interface ClientTimelineEntry {
  type: 'email' | 'invoice' | 'kpi';
  id: string;
  occurred_at: string;
  summary: string;
}

/** Per-row outcome of a bulk Excel import batch (Phase 4, IMP-02/IMP-03). */
export interface ImportRowResult {
  row: number;
  /** A duplicate is deliberately skipped; imports never update existing clients. */
  status: 'created' | 'skipped' | 'failed';
  client?: ClientRecord;
  reason?: string;
}

/** One accepted spreadsheet row, retaining its physical worksheet position. */
export interface ImportClientRow {
  source_row: number;
  values: Record<string, unknown>;
}

/** Aggregate result of a bulk Excel import batch. */
export interface ImportClientsResult {
  created: number;
  skipped: number;
  failed: number;
  results: ImportRowResult[];
}

/** Read-only evidence used by the CRM dashboard. It is not an assignment decision. */
export type ClientRiskTier = 'green' | 'amber' | 'red' | 'unavailable';

export interface ClientRiskDisplay {
  tier: ClientRiskTier;
  reason: string;
  blocked: boolean;
  utilization_pct: number | null;
  over_limit: boolean | null;
  has_overdue_invoices: boolean | null;
  overdue_invoice_count: number | null;
}

export interface ClientEmailProjection {
  id: string;
  sender_email: string;
  recipient_emails: string[];
  subject: string;
  body_preview: string | null;
  received_at: string;
  synced_at: string;
}

export interface ClientEmailSource {
  status: 'connected' | 'demo' | 'disconnected' | 'unavailable';
  last_sync_at: string | null;
  message: string;
}

export interface ClientEmailsProjection {
  emails: ClientEmailProjection[];
  source: ClientEmailSource;
}

export interface ClientLoadProjection {
  id: string;
  collection_id: string;
  load_number: string;
  status: string | null;
  agreed_rate: number | null;
  updated_at: string;
}

export interface ClientLoadsProjection {
  open_count: number;
  loads: ClientLoadProjection[];
}

export interface ClientDashboardMetrics {
  dso_days: number | null;
  last_email_at: string | null;
  open_load_count: number;
}

export interface ClientDashboardProjection {
  client: ClientRecord;
  metrics: ClientDashboardMetrics;
  risk: ClientRiskDisplay;
}
