import { db } from '../../core/db';
import type {
  ConnectionRow,
  ConnectionStatus,
  ConnectorCatalogEntry,
  ConnectorDefinitionRow,
} from './connectors.types';

// Every method here (except listDefinitions/getDefinition) is tenant-scoped
// by tenant_id = $N, matching the codebase's universal per-company isolation
// rule — connections/connection_logs are never cross-tenant-readable (unlike
// the intentionally-global plugin_versions_visible() catalog precedent).
// connector_definitions has no tenant_id column at all — it is a global,
// shared catalog of connector types (like plugin manifests), not per-tenant
// data, so listDefinitions/getDefinition are the only two methods that read
// without a tenant filter.
class ConnectorsRepository {
  // --- Catalog reads (global, no tenant scope) ---

  async listDefinitions(): Promise<ConnectorDefinitionRow[]> {
    const { rows } = await db.query<ConnectorDefinitionRow>(
      `SELECT * FROM connector_definitions ORDER BY name ASC`,
    );
    return rows;
  }

  async getDefinition(connectorId: string): Promise<ConnectorDefinitionRow | null> {
    const { rows } = await db.query<ConnectorDefinitionRow>(
      `SELECT * FROM connector_definitions WHERE id = $1`,
      [connectorId],
    );
    return rows[0] ?? null;
  }

  // Catalog LEFT JOINed against the caller's tenant connections — connection
  // is null when the tenant has no connections row for that connector yet.
  async listCatalogForTenant(tenantId: string): Promise<ConnectorCatalogEntry[]> {
    const { rows } = await db.query<ConnectorDefinitionRow & { connection_json: ConnectionRow | null }>(
      `SELECT cd.*, row_to_json(c) AS connection_json
       FROM connector_definitions cd
       LEFT JOIN connections c ON c.connector_id = cd.id AND c.tenant_id = $1
       ORDER BY cd.name ASC`,
      [tenantId],
    );
    return rows.map((row) => {
      const { connection_json, ...definitionFields } = row;
      return {
        definition: definitionFields as ConnectorDefinitionRow,
        connection: connection_json ?? null,
      };
    });
  }

  // --- Connection reads (tenant-scoped) ---

  async getConnection(tenantId: string, id: string): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `SELECT * FROM connections WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );
    return rows[0] ?? null;
  }

  async findConnectionByConnector(tenantId: string, connectorId: string): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `SELECT * FROM connections WHERE tenant_id = $1 AND connector_id = $2`,
      [tenantId, connectorId],
    );
    return rows[0] ?? null;
  }

  // --- Connection writes (tenant-scoped) ---

  // The enabled = TRUE in the DO UPDATE SET is deliberate and required: a
  // user may have previously disabled the connection (enabled = false) and
  // then disconnected it; reconnecting via upsertConnection must always
  // bring the connection back to enabled = true, otherwise the
  // freshly-reconnected row stays invisible to
  // claimDueConnectionsForHealthCheck's WHERE enabled = true filter and to
  // the "Test connection" UI until the user separately re-toggles it.
  async upsertConnection(
    tenantId: string,
    connectorId: string,
    patch: {
      status: ConnectionStatus;
      credentialsJson: string | null;
      connectedAt: Date | null;
      grantedActionKinds: string[];
    },
  ): Promise<ConnectionRow> {
    const { rows } = await db.query<ConnectionRow>(
      `INSERT INTO connections
         (tenant_id, connector_id, status, enabled, credentials_json, granted_action_kinds, connected_at, updated_at)
       VALUES ($1, $2, $3, TRUE, $4, $5, $6, NOW())
       ON CONFLICT (tenant_id, connector_id)
       DO UPDATE SET status = EXCLUDED.status,
                     enabled = TRUE,
                     credentials_json = EXCLUDED.credentials_json,
                     granted_action_kinds = EXCLUDED.granted_action_kinds,
                     connected_at = EXCLUDED.connected_at,
                     last_error = NULL,
                     updated_at = NOW()
       RETURNING *`,
      [
        tenantId,
        connectorId,
        patch.status,
        patch.credentialsJson,
        patch.grantedActionKinds,
        patch.connectedAt,
      ],
    );
    return rows[0];
  }

  // Satisfies "pausing" the background health check (CONN-03/D-09) alone
  // because the claim query filters WHERE enabled = true — no separate
  // pause flag needed.
  async setEnabled(tenantId: string, id: string, enabled: boolean): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `UPDATE connections SET enabled = $3, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, tenantId, enabled],
    );
    return rows[0] ?? null;
  }

  async setStatus(
    tenantId: string,
    id: string,
    status: ConnectionStatus,
    lastError: string | null,
  ): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `UPDATE connections SET status = $3, last_error = $4, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, tenantId, status, lastError],
    );
    return rows[0] ?? null;
  }

  // Used by the refresh flow after ensureFreshToken succeeds.
  async updateCredentials(tenantId: string, id: string, credentialsJson: string): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `UPDATE connections SET credentials_json = $3, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, tenantId, credentialsJson],
    );
    return rows[0] ?? null;
  }

  // Credentials are dropped here, distinct from setEnabled which never
  // touches credentials_json — this is D-09's "toggle vs disconnect"
  // distinction enforced at the data layer. disconnectConnection also
  // intentionally leaves enabled untouched — only upsertConnection's
  // reconnect path forces enabled = TRUE.
  async disconnectConnection(tenantId: string, id: string): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `UPDATE connections
       SET status = 'disconnected', credentials_json = NULL, connected_at = NULL, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, tenantId],
    );
    return rows[0] ?? null;
  }
}

export const connectorsRepository = new ConnectorsRepository();
