import { apiFetch } from './client';

export interface ConnectorDefinition {
  id: string;
  name: string;
  description: string | null;
  auth_type: 'oauth2' | 'api_key';
  declared_action_kinds: string[];
  demo_only: boolean;
}

// Deliberately excludes credentials_json/granted_action_kinds/locked_at/locked_by
// (backend-internal fields never sent to or needed by the UI). Do not widen
// this interface to include them, even if the backend response carries them.
export interface ConnectionSummary {
  id: string;
  connector_id: string;
  status: 'connected' | 'disconnected' | 'error' | 'needs_reauth';
  enabled: boolean;
  connected_at: string | null;
  last_health_check_at: string | null;
  last_error: string | null;
}

export interface ConnectorCatalogEntry {
  definition: ConnectorDefinition;
  connection: ConnectionSummary | null;
}

export interface ConnectionLog {
  id: string;
  kind: 'connect' | 'refresh' | 'health_check' | 'invoke' | 'disconnect';
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  attempts: number;
  started_at: string | null;
  completed_at: string | null;
  error_text: string | null;
  created_at: string;
}

export type ConnectResult =
  | { mode: 'connected'; connection: ConnectionSummary }
  | { mode: 'redirect'; authorizeUrl: string };

const BASE = '/api/v1/connectors';

export const connectorsApi = {
  catalog: () =>
    apiFetch<{ catalog: ConnectorCatalogEntry[] }>(`${BASE}/`).then((r) => r.catalog),
  connectionDetail: (id: string) =>
    apiFetch<{ connection: ConnectionSummary; definition: ConnectorDefinition; latest_log: ConnectionLog | null }>(
      `${BASE}/connections/${id}`
    ),
  logs: (id: string, limit = 10) =>
    apiFetch<{ logs: ConnectionLog[] }>(`${BASE}/connections/${id}/logs?limit=${limit}`).then((r) => r.logs),
  connect: (connectorId: string) =>
    apiFetch<ConnectResult>(`${BASE}/connections`, 'POST', { connector_id: connectorId }),
  disconnect: (id: string) => apiFetch<void>(`${BASE}/connections/${id}/disconnect`, 'POST'),
  toggle: (id: string, enabled: boolean) =>
    apiFetch<{ connection: ConnectionSummary }>(`${BASE}/connections/${id}/toggle`, 'POST', { enabled }).then(
      (r) => r.connection
    ),
  test: (id: string) =>
    apiFetch<{ connection: ConnectionSummary }>(`${BASE}/connections/${id}/test`, 'POST', {}).then(
      (r) => r.connection
    ),
};
