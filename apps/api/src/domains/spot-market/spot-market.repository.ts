import { db } from '../../core/db';
import {
  SpotProvider,
  SpotEnvironment,
  SpotConfigStatus,
  SpotMarketConfigRow,
  SpotRateBenchmarkRow,
  SpotMarketPostingRow,
  SpotPostingStatus,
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

  async saveBenchmark(
    benchmark: Omit<SpotRateBenchmarkRow, 'id' | 'created_at'>
  ): Promise<SpotRateBenchmarkRow> {
    const { rows } = await db.query<SpotRateBenchmarkRow>(
      `INSERT INTO spot_rate_benchmarks (
         company_id, load_id, provider, corridor_key,
         origin_country, origin_postal, origin_city,
         destination_country, destination_postal, destination_city,
         equipment_type, distance_km, min_eur, avg_eur, max_eur,
         rate_per_km_eur, currency, sample_count, confidence_score,
         resolution, is_simulated, raw_payload, cached_at, expires_at
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6, $7,
         $8, $9, $10,
         $11, $12, $13, $14, $15,
         $16, $17, $18, $19,
         $20, $21, $22, $23, $24
       )
       RETURNING *`,
      [
        benchmark.company_id,
        benchmark.load_id || null,
        benchmark.provider,
        benchmark.corridor_key,
        benchmark.origin_country,
        benchmark.origin_postal || null,
        benchmark.origin_city || null,
        benchmark.destination_country,
        benchmark.destination_postal || null,
        benchmark.destination_city || null,
        benchmark.equipment_type,
        benchmark.distance_km,
        benchmark.min_eur,
        benchmark.avg_eur,
        benchmark.max_eur,
        benchmark.rate_per_km_eur,
        benchmark.currency || 'EUR',
        benchmark.sample_count ?? 1,
        benchmark.confidence_score ?? 1.0,
        benchmark.resolution,
        benchmark.is_simulated ?? false,
        JSON.stringify(benchmark.raw_payload || {}),
        benchmark.cached_at || new Date(),
        benchmark.expires_at,
      ]
    );
    return rows[0];
  }

  async findLatestBenchmark(
    companyId: string,
    corridorKey: string,
    equipmentType: string,
    provider?: string
  ): Promise<SpotRateBenchmarkRow | null> {
    const values: any[] = [companyId, corridorKey, equipmentType];
    let query = `SELECT * FROM spot_rate_benchmarks
                 WHERE company_id = $1 AND corridor_key = $2 AND equipment_type = $3`;

    if (provider) {
      values.push(provider);
      query += ` AND provider = $${values.length}`;
    }

    query += ` ORDER BY cached_at DESC LIMIT 1`;

    const { rows } = await db.query<SpotRateBenchmarkRow>(query, values);
    return rows[0] || null;
  }

  async listBenchmarkHistory(
    companyId: string,
    corridorKey: string,
    equipmentType?: string,
    limit: number = 50
  ): Promise<SpotRateBenchmarkRow[]> {
    const values: any[] = [companyId, corridorKey];
    let query = `SELECT * FROM spot_rate_benchmarks
                 WHERE company_id = $1 AND corridor_key = $2`;

    if (equipmentType) {
      values.push(equipmentType);
      query += ` AND equipment_type = $${values.length}`;
    }

    values.push(limit);
    query += ` ORDER BY cached_at DESC LIMIT $${values.length}`;

    const { rows } = await db.query<SpotRateBenchmarkRow>(query, values);
    return rows;
  }

  async createPosting(
    companyId: string,
    data: {
      load_id: string;
      provider: SpotProvider;
      external_posting_id: string;
      posted_rate_eur?: number | null;
      currency?: string;
      status: SpotPostingStatus;
      expires_at?: Date | null;
      payload_snapshot?: Record<string, unknown>;
      error_message?: string | null;
    }
  ): Promise<SpotMarketPostingRow> {
    const { rows } = await db.query<SpotMarketPostingRow>(
      `INSERT INTO spot_market_postings (
         company_id, load_id, provider, external_posting_id,
         posted_rate_eur, currency, status, expires_at,
         payload_snapshot, error_message, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
       RETURNING *`,
      [
        companyId,
        data.load_id,
        data.provider,
        data.external_posting_id,
        data.posted_rate_eur ?? null,
        data.currency || 'EUR',
        data.status,
        data.expires_at || null,
        JSON.stringify(data.payload_snapshot || {}),
        data.error_message || null,
      ]
    );
    return rows[0];
  }

  async updatePostingStatus(
    companyId: string,
    postingId: string,
    status: SpotPostingStatus,
    errorMessage?: string | null
  ): Promise<SpotMarketPostingRow | null> {
    const { rows } = await db.query<SpotMarketPostingRow>(
      `UPDATE spot_market_postings
       SET status = $3,
           error_message = COALESCE($4, error_message),
           updated_at = NOW()
       WHERE id = $1 AND company_id = $2
       RETURNING *`,
      [postingId, companyId, status, errorMessage ?? null]
    );
    return rows[0] || null;
  }

  async findPostingsByLoad(companyId: string, loadId: string): Promise<SpotMarketPostingRow[]> {
    const { rows } = await db.query<SpotMarketPostingRow>(
      `SELECT * FROM spot_market_postings
       WHERE company_id = $1 AND load_id = $2
       ORDER BY created_at DESC`,
      [companyId, loadId]
    );
    return rows;
  }

  async findActivePostingsByLoad(companyId: string, loadId: string): Promise<SpotMarketPostingRow[]> {
    const { rows } = await db.query<SpotMarketPostingRow>(
      `SELECT * FROM spot_market_postings
       WHERE company_id = $1 AND load_id = $2 AND status = 'published'
       ORDER BY created_at DESC`,
      [companyId, loadId]
    );
    return rows;
  }

  async withdrawActivePostingsForLoad(companyId: string, loadId: string): Promise<SpotMarketPostingRow[]> {
    const { rows } = await db.query<SpotMarketPostingRow>(
      `UPDATE spot_market_postings
       SET status = 'withdrawn', updated_at = NOW()
       WHERE company_id = $1 AND load_id = $2 AND status = 'published'
       RETURNING *`,
      [companyId, loadId]
    );
    return rows;
  }

  async listActivePostings(companyId: string, limit: number = 50): Promise<SpotMarketPostingRow[]> {
    const { rows } = await db.query<SpotMarketPostingRow>(
      `SELECT * FROM spot_market_postings
       WHERE company_id = $1 AND status = 'published'
       ORDER BY created_at DESC
       LIMIT $2`,
      [companyId, limit]
    );
    return rows;
  }
}

export const spotMarketRepository = new SpotMarketRepository();
