import { db } from '../../core/db';
import { encryptSecret, decryptSecret } from '../../core/crypto/secretBox';
import { OutlookCredentials } from './outlook.types';

const CONNECTOR_ID = 'outlook';

interface ConnectionRow {
  id: string;
  status: string;
  credentials_json: string | null;
  connected_at: Date | null;
  last_sync_at: Date | null;
}

class OutlookRepository {
  async find(companyId: string): Promise<{ id: string; status: string; creds: OutlookCredentials; connected_at: Date | null; last_sync_at: Date | null } | null> {
    const { rows } = await db.query<ConnectionRow>(
      `SELECT id, status, credentials_json, connected_at, last_sync_at
       FROM connections WHERE tenant_id = $1 AND connector_id = $2`,
      [companyId, CONNECTOR_ID],
    );
    if (rows.length === 0) return null;
    let creds: OutlookCredentials = { demo: false, email: null };
    if (rows[0].credentials_json) {
      try { creds = JSON.parse(decryptSecret(rows[0].credentials_json)); } catch { /* keep default */ }
    }
    return { id: rows[0].id, status: rows[0].status, creds, connected_at: rows[0].connected_at, last_sync_at: rows[0].last_sync_at };
  }

  async listConnectedMailboxes(): Promise<{ company_id: string; credentials_json: string; last_sync_at: Date | null }[]> {
    const { rows } = await db.query<{ company_id: string; credentials_json: string; last_sync_at: Date | null }>(
      `SELECT tenant_id AS company_id, credentials_json, last_sync_at
       FROM connections WHERE connector_id = $1 AND status = 'connected'`,
      [CONNECTOR_ID],
    );
    return rows;
  }

  async updateLastSyncAt(companyId: string, at: Date): Promise<void> {
    await db.query(
      `UPDATE connections SET last_sync_at = $1, updated_at = NOW()
       WHERE tenant_id = $2 AND connector_id = $3`,
      [at, companyId, CONNECTOR_ID],
    );
  }

  async upsert(companyId: string, creds: OutlookCredentials): Promise<void> {
    // Tokens are encrypted at rest (AES-256-GCM) — see core/crypto/secretBox.
    await db.query(
      `INSERT INTO connections
         (tenant_id, connector_id, status, enabled, credentials_json, granted_action_kinds, connected_at, updated_at)
       VALUES ($1, $2, 'connected', TRUE, $3, '{}', NOW(), NOW())
       ON CONFLICT (tenant_id, connector_id)
       DO UPDATE SET credentials_json = EXCLUDED.credentials_json,
                     status = 'connected', enabled = TRUE, connected_at = NOW(), updated_at = NOW(),
                     last_error = NULL`,
      [companyId, CONNECTOR_ID, encryptSecret(JSON.stringify(creds))],
    );
  }

  async disconnect(companyId: string): Promise<void> {
    await db.query(
      `UPDATE connections
       SET status = 'disconnected', credentials_json = NULL, connected_at = NULL, enabled = FALSE, updated_at = NOW()
       WHERE tenant_id = $1 AND connector_id = $2`,
      [companyId, CONNECTOR_ID],
    );
  }
}

export const outlookRepository = new OutlookRepository();
