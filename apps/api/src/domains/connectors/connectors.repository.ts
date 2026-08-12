import { db } from '../../core/db';
import type {
  ConnectionLogKind,
  ConnectionLogRow,
  ConnectionLogStatus,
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

  // Deliberate, singular exception to this class's universal tenant-scoping
  // rule (see top-of-class comment). The only caller is the unauthenticated
  // inbound webhook route (Plan 41-06), where the connection_id embedded in
  // the URL path IS the lookup key by design — not attacker-controlled
  // tenant data. Real authentication happens afterward via per-connection
  // secret comparison, not via this lookup.
  async getConnectionById(id: string): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `SELECT * FROM connections WHERE id = $1`,
      [id],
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
  // distinction enforced at the data layer. enabled is also forced to
  // FALSE here (CR-01 fix): otherwise the disconnected-but-still-enabled
  // row remains visible to claimDueConnectionsForHealthCheck's
  // WHERE enabled = true filter, and once next_health_check_at elapses the
  // sweep silently resurrects the disconnected row back to 'connected' (see
  // ensureFreshToken's "no expiry -> still fresh" early return). Reconnect
  // always goes through upsertConnection, which unconditionally forces
  // enabled = TRUE again, so this does not block re-connecting.
  // WR-03: also clears locked_at/locked_by so a disconnect always wins
  // last-writer-wins on updated_at over an in-flight health-check sweep that
  // claimed this row moments earlier — the user's disconnect is the freshest
  // intent and must not leave a stale lock a later completeHealthCheck could
  // still act on top of.
  async disconnectConnection(tenantId: string, id: string): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `UPDATE connections
       SET status = 'disconnected', credentials_json = NULL, connected_at = NULL,
           enabled = FALSE, locked_at = NULL, locked_by = NULL, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, tenantId],
    );
    return rows[0] ?? null;
  }

  // --- Claim-with-lock (CONN-03/CONN-05, Pitfall 10) ---

  // Multi-row batch claim for scheduled health-check sweeps. Mirrors
  // outbox.ts::claimDueEvents's FOR UPDATE SKIP LOCKED idiom exactly: this is
  // the correct semantics here because we're scanning-and-skipping locked
  // candidate rows across many connections, not targeting one known row.
  // The WITH ... FOR UPDATE SKIP LOCKED CTE and the UPDATE are one statement,
  // one round-trip, so the lock and the claim happen atomically within
  // Postgres's own execution, not across two separate db.query() calls.
  // demo_only-scoped: Phase 41 starts writing real (non-demo) connector rows
  // — Outlook — into this same connections table, and
  // Scheduled health-check sweep claim query. Filtered to demo_only connectors
  // and Gmail (Phase 42) — Outlook manages its own background sync/refresh
  // outside this sweep in outlook.service.ts. Gmail (Phase 42) is now included
  // alongside demo_only rows because, unlike Outlook, Gmail's refresh is
  // implemented generically in connectors.service.ts and is safe for this sweep to drive.
  async claimDueConnectionsForHealthCheck(workerId: string, limit = 25): Promise<ConnectionRow[]> {
    const { rows } = await db.query<ConnectionRow>(
      `WITH due AS (
         SELECT c.id
         FROM connections c
         JOIN connector_definitions cd ON cd.id = c.connector_id
         WHERE c.enabled = true
           AND c.status <> 'disconnected'
           AND (cd.demo_only = true OR cd.id = 'gmail')
           AND (
             c.next_health_check_at <= NOW()
             OR (c.locked_at IS NOT NULL AND c.locked_at < NOW() - INTERVAL '5 minutes')
           )
         ORDER BY c.next_health_check_at ASC
         FOR UPDATE OF c SKIP LOCKED
         LIMIT $1
       )
       UPDATE connections c
       SET locked_at = NOW(),
           locked_by = $2,
           updated_at = NOW()
       FROM due
       WHERE c.id = due.id
       RETURNING c.*`,
      [limit, workerId],
    );
    return rows;
  }

  // Single-row claim for the refresh-race guard (CONN-05, Pitfall 10). This
  // is NOT a batch scan — it targets exactly one known row by id — so it
  // does NOT use SELECT ... FOR UPDATE followed by a separate UPDATE:
  // because db (apps/api/src/core/db/index.ts) is a raw pg.Pool, each
  // db.query() call implicitly commits its own transaction, meaning a row
  // lock taken by a SELECT ... FOR UPDATE in one db.query() call is already
  // released before a second db.query() call could run its UPDATE — two
  // concurrent callers could both pass the "is it locked" check and then
  // both proceed to mutate credentials. Instead this is a SINGLE atomic
  // conditional UPDATE (no separate SELECT, one db.query() call).
  // Postgres's own row-level locking serializes concurrent UPDATEs against
  // the same row — the WHERE clause's lock-freshness condition is
  // re-evaluated per-row inside that serialized execution, so only one of
  // two concurrent callers can ever have their UPDATE match and return a
  // row. Returns null when rows.length === 0 (either the row doesn't
  // exist/isn't this tenant's, or another process already holds an
  // unexpired claim — the caller treats both as "skip, do not mutate
  // credentials").
  async claimConnectionForRefresh(tenantId: string, id: string, workerId: string): Promise<ConnectionRow | null> {
    const { rows } = await db.query<ConnectionRow>(
      `UPDATE connections
       SET locked_at = NOW(), locked_by = $3, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
         AND (locked_at IS NULL OR locked_at < NOW() - INTERVAL '5 minutes')
       RETURNING *`,
      [id, tenantId, workerId],
    );
    if (rows.length === 0) return null;
    return rows[0];
  }

  // Clears the lock taken by either claim method above, mirrors
  // markEventPublished's lock-clearing shape.
  async completeHealthCheck(
    tenantId: string,
    id: string,
    status: ConnectionStatus,
    nextHealthCheckAt: Date,
    lastError: string | null,
  ): Promise<void> {
    await db.query(
      `UPDATE connections
       SET status = $3,
           last_health_check_at = NOW(),
           next_health_check_at = $4,
           last_error = $5,
           locked_at = NULL,
           locked_by = NULL,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId, status, nextHealthCheckAt, lastError],
    );
  }

  // Used when a refresh attempt throws before reaching completeHealthCheck,
  // so the lock never wedges past the 5-minute stale-reclaim window either
  // way.
  async releaseLock(tenantId: string, id: string): Promise<void> {
    await db.query(
      `UPDATE connections
       SET locked_at = NULL, locked_by = NULL, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );
  }

  // --- connection_logs persistence (CONN-04) ---

  async insertLog(input: {
    tenantId: string;
    connectionId: string;
    kind: ConnectionLogKind;
    status: ConnectionLogStatus;
    errorText?: string | null;
  }): Promise<ConnectionLogRow> {
    const { rows } = await db.query<ConnectionLogRow>(
      `INSERT INTO connection_logs
         (tenant_id, connection_id, kind, status, attempts, started_at, completed_at, failed_at, error_text)
       VALUES ($1, $2, $3, $4, 1, NOW(),
               CASE WHEN $4 = 'succeeded' THEN NOW() ELSE NULL END,
               CASE WHEN $4 = 'failed' THEN NOW() ELSE NULL END,
               $5)
       RETURNING *`,
      [input.tenantId, input.connectionId, input.kind, input.status, input.errorText ?? null],
    );
    return rows[0];
  }

  async listLogs(tenantId: string, connectionId: string, limit = 10): Promise<ConnectionLogRow[]> {
    const { rows } = await db.query<ConnectionLogRow>(
      `SELECT * FROM connection_logs
       WHERE tenant_id = $1 AND connection_id = $2
       ORDER BY created_at DESC
       LIMIT $3`,
      [tenantId, connectionId, limit],
    );
    return rows;
  }

  async latestLog(tenantId: string, connectionId: string): Promise<ConnectionLogRow | null> {
    const { rows } = await db.query<ConnectionLogRow>(
      `SELECT * FROM connection_logs
       WHERE tenant_id = $1 AND connection_id = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [tenantId, connectionId],
    );
    return rows[0] ?? null;
  }
}

export const connectorsRepository = new ConnectorsRepository();
