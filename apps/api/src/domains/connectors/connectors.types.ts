// Generic connector registry: connections are per-tenant AND
// per-connector-definition (unlike Outlook's company-wide singleton in
// integration_credentials). ConnectionCredentials is the plaintext shape
// stored inside connections.credentials_json after decryption — it is
// never returned to the frontend; only ConnectionRow/ConnectorCatalogEntry
// (which never carry credentials_json's decrypted contents) cross the
// controller boundary.

export type ConnectorAuthType = 'oauth2' | 'api_key';

export type ConnectionStatus = 'connected' | 'disconnected' | 'error' | 'needs_reauth';

export type ConnectionLogKind = 'connect' | 'refresh' | 'health_check' | 'invoke' | 'disconnect';

export type ConnectionLogStatus = 'pending' | 'running' | 'succeeded' | 'failed';

/** connector_definitions row — the generic connector catalog (1 row per connector type). */
export interface ConnectorDefinitionRow {
  id: string;
  name: string;
  description: string | null;
  auth_type: ConnectorAuthType;
  declared_action_kinds: string[];
  demo_only: boolean;
  created_at: Date;
  updated_at: Date;
}

/** connections row — one per (tenant_id, connector_id) pair. */
export interface ConnectionRow {
  id: string;
  tenant_id: string;
  connector_id: string;
  status: ConnectionStatus;
  enabled: boolean;
  credentials_json: string | null;
  granted_action_kinds: string[];
  connected_at: Date | null;
  last_health_check_at: Date | null;
  next_health_check_at: Date;
  // Nullable — only Outlook (Plan 41-05) populates this field this phase.
  // Mirrors the last_sync_at column added by Plan 41-01's migration.
  last_sync_at: Date | null;
  locked_at: Date | null;
  locked_by: string | null;
  last_error: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

/** What we persist in connections.credentials_json — encrypted at rest (secretBox). Mirrors OutlookCredentials. */
export interface ConnectionCredentials {
  demo: boolean;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number; // epoch ms
  scope?: string;
  api_key?: string;
}

/** connection_logs row — reuses the workflow_runs/step-log shape (kind instead of node_kind). */
export interface ConnectionLogRow {
  id: string;
  tenant_id: string;
  connection_id: string;
  kind: ConnectionLogKind;
  status: ConnectionLogStatus;
  attempts: number;
  started_at: Date | null;
  completed_at: Date | null;
  failed_at: Date | null;
  error_text: string | null;
  created_at: Date;
  updated_at: Date;
}

/** One entry per row in connector_definitions LEFT JOINed against the caller's tenant connections. */
export interface ConnectorCatalogEntry {
  definition: ConnectorDefinitionRow;
  connection: ConnectionRow | null;
}

/** Single-connection detail view, including its most recent run/attempt log entry. */
export interface ConnectionDetail {
  connection: ConnectionRow;
  definition: ConnectorDefinitionRow;
  latest_log: ConnectionLogRow | null;
}
