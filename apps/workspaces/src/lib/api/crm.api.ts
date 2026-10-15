import { apiFetch } from './client';

export interface CrmClient {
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
  created_at: string;
  updated_at: string;
}

export interface CreateClientInput {
  name: string;
  country: string;
  vat_id?: string | null;
  email?: string | null;
  credit_limit?: number;
  default_rate_eur?: number | null;
  notes?: string | null;
  address?: string | null;
  responsible_employee_id?: string | null;
}

export interface ClientProjectLink {
  client_id: string;
  project_id: string;
  rate_eur: number | null;
  responsible_employee_id: string | null;
  notes: string | null;
  is_overridden: { rate: boolean; responsible_employee: boolean; notes: boolean };
}

export interface LinkProjectInput {
  project_id: string;
  override_rate_eur?: number | null;
  override_responsible_employee_id?: string | null;
  override_notes?: string | null;
}

export interface ClientPage {
  id: string;
  company_id: string;
  client_id: string;
  title: string;
  icon: string | null;
  config: Record<string, unknown>;
  cover_image_url: string | null;
  header_settings: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpdateClientPageInput {
  title?: string;
  icon?: string | null;
  config?: Record<string, unknown>;
  cover_image_url?: string | null;
  header_settings?: Record<string, unknown>;
}

export interface ClientTimelineEntry {
  type: 'email' | 'invoice' | 'kpi';
  id: string;
  occurred_at: string;
  summary: string;
}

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

export interface ClientDashboardMetrics {
  dso_days: number | null;
  last_email_at: string | null;
  open_load_count: number;
}

/** Authoritative, read-only CRM projection returned by the API. */
export interface ClientDashboardProjection {
  client: CrmClient;
  metrics: ClientDashboardMetrics;
  risk: ClientRiskDisplay;
}

export interface ClientEmail {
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
  emails: ClientEmail[];
  source: ClientEmailSource;
}

export interface ClientLoad {
  id: string;
  collection_id: string;
  load_number: string;
  status: string | null;
  agreed_rate: number | null;
  updated_at: string;
}

export interface ClientLoadsProjection {
  open_count: number;
  loads: ClientLoad[];
}

export interface ImportRowResult {
  row: number;
  status: 'created' | 'skipped' | 'failed';
  client?: CrmClient;
  reason?: string;
}

/** Retains the source worksheet row after invalid preview rows are omitted. */
export interface ImportClientRow {
  source_row: number;
  values: Record<string, unknown>;
}

export interface ImportClientsResult {
  created: number;
  skipped: number;
  failed: number;
  results: ImportRowResult[];
}

const BASE = '/api/v1/crm';

export const crmApi = {
  listClients: () => apiFetch<{ clients: ClientDashboardProjection[] }>(`${BASE}/clients`).then((r) => r.clients),
  getClient: (id: string) => apiFetch<{ client: ClientDashboardProjection }>(`${BASE}/clients/${id}`).then((r) => r.client),
  createClient: (data: CreateClientInput) =>
    apiFetch<{ client: CrmClient }>(`${BASE}/clients`, 'POST', data).then((r) => r.client),
  updateClient: (id: string, data: Partial<CreateClientInput>) =>
    apiFetch<{ client: CrmClient }>(`${BASE}/clients/${id}`, 'PATCH', data).then((r) => r.client),
  importClients: (rows: ImportClientRow[]) =>
    apiFetch<ImportClientsResult>(`${BASE}/clients/import`, 'POST', rows),

  listClientProjectLinks: (clientId: string) =>
    apiFetch<{ links: ClientProjectLink[] }>(`${BASE}/clients/${clientId}/projects`).then((r) => r.links),
  upsertClientProjectLink: (clientId: string, data: LinkProjectInput) =>
    apiFetch<{ link: ClientProjectLink }>(`${BASE}/clients/${clientId}/projects`, 'POST', data).then((r) => r.link),
  unlinkClientProjectLink: (clientId: string, projectId: string) =>
    apiFetch<void>(`${BASE}/clients/${clientId}/projects/${projectId}`, 'DELETE'),

  getClientEmails: (clientId: string) => apiFetch<ClientEmailsProjection>(`${BASE}/clients/${clientId}/emails`),
  getClientLoads: (clientId: string) => apiFetch<ClientLoadsProjection>(`${BASE}/clients/${clientId}/loads`),
  getClientRisk: (clientId: string) =>
    apiFetch<{ risk: ClientRiskDisplay }>(`${BASE}/clients/${clientId}/risk`).then((r) => r.risk),

  getClientPage: (clientId: string) =>
    apiFetch<{ page: ClientPage }>(`${BASE}/clients/${clientId}/page`).then((r) => r.page),
  updateClientPage: (pageId: string, data: UpdateClientPageInput) =>
    apiFetch<{ page: ClientPage }>(`${BASE}/client-pages/${pageId}`, 'PATCH', data).then((r) => r.page),
  getClientTimeline: (clientId: string) =>
    apiFetch<{ timeline: ClientTimelineEntry[] }>(`${BASE}/clients/${clientId}/timeline`).then((r) => r.timeline),
};
