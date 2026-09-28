import { db } from '../../core/db';
import {
  SpotProvider,
  SpotEnvironment,
  SpotConfigStatus,
  SpotMarketConfigRow,
} from './spot-market.types';

export class SpotMarketRepository {
  async getConfig(companyId: string, provider: SpotProvider): Promise<SpotMarketConfigRow | null> {
    const { rows } = await db.query<SpotMarketConfigRow>(
      `SELECT * FROM spot_market_configs
       WHERE company_id = $1 AND provider = $2`,
      [companyId, provider]
    );
    return rows[0] || null;
  }

  async listConfigs(companyId: string): Promise<SpotMarketConfigRow[]> {
    const { rows } = await db.query<SpotMarketConfigRow>(
      `SELECT * FROM spot_market_configs
       WHERE company_id = $1
       ORDER BY provider ASC`,
      [companyId]
    );
    return rows;
  }

  async upsertConfig(
    companyId: string,
    provider: SpotProvider,
    fields: {
      environment?: SpotEnvironment;
      credentialsEnc?: string | null;
      settingsJson?: Record<string, unknown>;
      isEnabled?: boolean;
      status?: SpotConfigStatus;
      lastHealthCheckAt?: Date | null;
      lastError?: string | null;
    }
  ): Promise<SpotMarketConfigRow> {
    const existing = await this.getConfig(companyId, provider);

    if (existing) {
      const environment = fields.environment ?? existing.environment;
      const credentialsEnc =
        fields.credentialsEnc !== undefined ? fields.credentialsEnc : existing.credentials_enc;
      const settingsJson = fields.settingsJson ?? existing.settings_json;
      const isEnabled = fields.isEnabled !== undefined ? fields.isEnabled : existing.is_enabled;
      const status = fields.status ?? existing.status;
      const lastHealthCheckAt =
        fields.lastHealthCheckAt !== undefined
          ? fields.lastHealthCheckAt
          : existing.last_health_check_at;
      const lastError = fields.lastError !== undefined ? fields.lastError : existing.last_error;

      const { rows } = await db.query<SpotMarketConfigRow>(
        `UPDATE spot_market_configs
         SET environment = $3,
             credentials_enc = $4,
             settings_json = $5,
             is_enabled = $6,
             status = $7,
             last_health_check_at = $8,
             last_error = $9,
             updated_at = NOW()
         WHERE company_id = $1 AND provider = $2
         RETURNING *`,
        [
          companyId,
          provider,
          environment,
          credentialsEnc,
          JSON.stringify(settingsJson),
          isEnabled,
          status,
          lastHealthCheckAt,
          lastError,
        ]
      );
      return rows[0];
    } else {
      const environment = fields.environment ?? 'mock';
      const credentialsEnc = fields.credentialsEnc ?? null;
      const settingsJson = fields.settingsJson ?? {};
      const isEnabled = fields.isEnabled !== undefined ? fields.isEnabled : true;
      const status = fields.status ?? (credentialsEnc ? 'connected' : 'unconfigured');
      const lastHealthCheckAt = fields.lastHealthCheckAt ?? null;
      const lastError = fields.lastError ?? null;

      const { rows } = await db.query<SpotMarketConfigRow>(
        `INSERT INTO spot_market_configs (
           company_id, provider, environment, credentials_enc, settings_json,
           is_enabled, status, last_health_check_at, last_error
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          companyId,
          provider,
          environment,
          credentialsEnc,
          JSON.stringify(settingsJson),
          isEnabled,
          status,
          lastHealthCheckAt,
          lastError,
        ]
      );
      return rows[0];
    }
  }

  async updateHealthCheck(
    companyId: string,
    provider: SpotProvider,
    status: SpotConfigStatus,
    lastError: string | null,
    healthCheckAt: Date = new Date()
  ): Promise<SpotMarketConfigRow | null> {
    const { rows } = await db.query<SpotMarketConfigRow>(
      `UPDATE spot_market_configs
       SET status = $3,
           last_error = $4,
           last_health_check_at = $5,
           updated_at = NOW()
       WHERE company_id = $1 AND provider = $2
       RETURNING *`,
      [companyId, provider, status, lastError, healthCheckAt]
    );
    return rows[0] || null;
  }

  async deleteConfig(companyId: string, provider: SpotProvider): Promise<void> {
    await db.query(
      `DELETE FROM spot_market_configs
       WHERE company_id = $1 AND provider = $2`,
      [companyId, provider]
    );
  }
}

export const spotMarketRepository = new SpotMarketRepository();
