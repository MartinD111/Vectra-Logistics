import { db } from '../../core/db';
import { ApiCredential, ApiCredentialRow, InternalApiKey } from './integrations.types';
import { IntegrationProvider, IntegrationStatus } from './integrations.types';

// connections.status ('connected'/'disconnected'/'error'/'needs_reauth') uses
// the generic connector-lifecycle vocabulary (connectors.types.ts); this
// domain's public ApiCredential shape still speaks the legacy
// 'active'/'inactive'/'error' vocabulary — map defensively so any
// unrecognized future connections.status value degrades to 'error' rather
// than leaking an unknown string through the typed API surface.
function mapConnectionStatus(status: string): IntegrationStatus {
  switch (status) {
    case 'connected':
      return 'active';
    case 'disconnected':
      return 'inactive';
    case 'error':
      return 'error';
    case 'needs_reauth':
      return 'error';
    default:
      return 'error';
  }
}

class IntegrationsRepository {
  // ── Third-party credentials ───────────────────────────────────────────────

  async findCredentialsByCompany(companyId: string): Promise<ApiCredential[]> {
    const { rows } = await db.query<{ id: string; connector_id: string; status: string; updated_at: Date }>(
      `SELECT id, connector_id, status, updated_at
       FROM connections
       WHERE tenant_id = $1 AND connector_id IN ('samsara', 'geotab')`,
      [companyId],
    );
    return rows.map((row) => ({
      id: row.id,
      company_id: companyId,
      provider: row.connector_id as IntegrationProvider,
      status: mapConnectionStatus(row.status),
      updated_at: row.updated_at,
    }));
  }

  async findCredentialRow(
    companyId: string,
    provider: IntegrationProvider,
  ): Promise<ApiCredentialRow | null> {
    const { rows } = await db.query<{
      id: string;
      connector_id: string;
      status: string;
      updated_at: Date;
      credentials_json: string | null;
    }>(
      `SELECT id, connector_id, status, updated_at, credentials_json
       FROM connections WHERE tenant_id = $1 AND connector_id = $2`,
      [companyId, provider],
    );
    const row = rows[0];
    if (!row || row.credentials_json === null) return null;
    return {
      id: row.id,
      company_id: companyId,
      provider: row.connector_id as IntegrationProvider,
      status: mapConnectionStatus(row.status),
      updated_at: row.updated_at,
      credentials_json: row.credentials_json,
    };
  }

  async upsertCredential(
    companyId: string,
    provider: IntegrationProvider,
    encryptedJson: string,
  ): Promise<ApiCredential> {
    const { rows } = await db.query<{ id: string; connector_id: string; status: string; updated_at: Date }>(
      `INSERT INTO connections (tenant_id, connector_id, status, enabled, credentials_json, granted_action_kinds, connected_at, updated_at)
       VALUES ($1, $2, 'connected', TRUE, $3, '{}', NOW(), NOW())
       ON CONFLICT (tenant_id, connector_id)
       DO UPDATE SET
         status           = 'connected',
         enabled          = TRUE,
         credentials_json = EXCLUDED.credentials_json,
         connected_at     = NOW(),
         last_error       = NULL,
         updated_at       = NOW()
       RETURNING id, connector_id, status, updated_at`,
      [companyId, provider, encryptedJson],
    );
    const row = rows[0];
    return {
      id: row.id,
      company_id: companyId,
      provider: row.connector_id as IntegrationProvider,
      status: mapConnectionStatus(row.status),
      updated_at: row.updated_at,
    };
  }

  // ── Internal API keys ─────────────────────────────────────────────────────

  async findInternalKeysByCompany(companyId: string): Promise<InternalApiKey[]> {
    const { rows } = await db.query<InternalApiKey>(
      `SELECT id, key_prefix, name, created_at, last_used_at
       FROM internal_api_keys
       WHERE company_id = $1`,
      [companyId],
    );
    return rows;
  }

  async insertInternalKey(
    companyId: string,
    name: string,
    keyPrefix: string,
    hashedKey: string,
  ): Promise<InternalApiKey> {
    const { rows } = await db.query<InternalApiKey>(
      `INSERT INTO internal_api_keys (company_id, name, key_prefix, hashed_key)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, key_prefix, created_at, last_used_at`,
      [companyId, name, keyPrefix, hashedKey],
    );
    return rows[0];
  }
}

export const integrationsRepository = new IntegrationsRepository();
