import { encryptSecret, decryptSecret } from '../../core/crypto/secretBox';
import { AppError } from '../../core/errors/AppError';
import {
  SpotProvider,
  SpotConfigStatus,
  SpotMarketConfigRow,
  SpotMarketConfigPublic,
  TestConnectionResult,
} from './spot-market.types';
import { SaveSpotConfigDto } from './dto/save-spot-config.dto';
import { spotMarketRepository, SpotMarketRepository } from './spot-market.repository';
import { timocomAdapter } from './adapters/timocom.adapter';
import { transporeonAdapter } from './adapters/transporeon.adapter';
import { ISpotProviderAdapter } from './adapters/spot-provider.adapter';

export class SpotMarketService {
  private adapters: Record<SpotProvider, ISpotProviderAdapter> = {
    timocom: timocomAdapter,
    transporeon: transporeonAdapter,
  };

  constructor(private repo: SpotMarketRepository = spotMarketRepository) {}

  private getAdapter(provider: SpotProvider): ISpotProviderAdapter {
    const adapter = this.adapters[provider];
    if (!adapter) {
      throw new AppError(400, `Unsupported spot market provider: ${provider}`);
    }
    return adapter;
  }

  private toPublicConfig(row: SpotMarketConfigRow): SpotMarketConfigPublic {
    const adapter = this.getAdapter(row.provider);
    let maskedCredentials: Record<string, unknown> = {};

    if (row.credentials_enc) {
      try {
        const decryptedJson = decryptSecret(row.credentials_enc);
        const creds = JSON.parse(decryptedJson);
        maskedCredentials = adapter.maskCredentials(creds);
      } catch (err) {
        // If decryption fails due to rotated key or corruption, mask as error
        maskedCredentials = { error: 'Failed to decrypt credentials' };
      }
    }

    return {
      id: row.id,
      provider: row.provider,
      environment: row.environment,
      is_enabled: row.is_enabled,
      status: row.status,
      is_configured: Boolean(row.credentials_enc),
      settings: row.settings_json || {},
      last_health_check_at: row.last_health_check_at ? row.last_health_check_at.toISOString() : null,
      last_error: row.last_error,
      masked_credentials: maskedCredentials,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  async listConfigs(companyId: string): Promise<SpotMarketConfigPublic[]> {
    const rows = await this.repo.listConfigs(companyId);
    const configuredMap = new Map<SpotProvider, SpotMarketConfigRow>();
    for (const row of rows) {
      configuredMap.set(row.provider, row);
    }

    const allProviders: SpotProvider[] = ['timocom', 'transporeon'];
    return allProviders.map((provider) => {
      const existing = configuredMap.get(provider);
      if (existing) {
        return this.toPublicConfig(existing);
      }
      // Synthetic unconfigured default entry
      return {
        id: '',
        provider,
        environment: 'mock',
        is_enabled: true,
        status: 'unconfigured',
        is_configured: false,
        settings: {},
        last_health_check_at: null,
        last_error: null,
        masked_credentials: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    });
  }

  async getConfig(companyId: string, provider: SpotProvider): Promise<SpotMarketConfigPublic> {
    this.getAdapter(provider);
    const row = await this.repo.getConfig(companyId, provider);
    if (!row) {
      return {
        id: '',
        provider,
        environment: 'mock',
        is_enabled: true,
        status: 'unconfigured',
        is_configured: false,
        settings: {},
        last_health_check_at: null,
        last_error: null,
        masked_credentials: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }
    return this.toPublicConfig(row);
  }

  async saveConfig(
    companyId: string,
    provider: SpotProvider,
    input: SaveSpotConfigDto
  ): Promise<SpotMarketConfigPublic> {
    const adapter = this.getAdapter(provider);

    let credentialsEnc: string | undefined = undefined;
    let initialStatus: SpotConfigStatus | undefined = undefined;

    if (input.credentials && Object.keys(input.credentials).length > 0) {
      // Validate credentials shape if sandbox/production
      if (input.environment !== 'mock') {
        const isValid = adapter.validateCredentials(input.credentials);
        if (!isValid) {
          throw new AppError(
            400,
            `Invalid credentials format for provider ${provider} in ${input.environment} mode.`
          );
        }
      }
      credentialsEnc = encryptSecret(JSON.stringify(input.credentials));
      initialStatus = 'connected';
    }

    const row = await this.repo.upsertConfig(companyId, provider, {
      environment: input.environment,
      credentialsEnc,
      settingsJson: input.settings,
      isEnabled: input.is_enabled,
      status: initialStatus,
    });

    return this.toPublicConfig(row);
  }

  async testConnection(companyId: string, provider: SpotProvider): Promise<TestConnectionResult> {
    const adapter = this.getAdapter(provider);
    const row = await this.repo.getConfig(companyId, provider);

    const environment = row ? row.environment : 'mock';
    let credentials: unknown = {};

    if (row?.credentials_enc) {
      try {
        const decryptedJson = decryptSecret(row.credentials_enc);
        credentials = JSON.parse(decryptedJson);
      } catch (err) {
        await this.repo.updateHealthCheck(
          companyId,
          provider,
          'error',
          'Credentials decryption failed on server.'
        );
        throw new AppError(500, 'Unable to decrypt stored credentials for testing.');
      }
    } else if (environment !== 'mock') {
      throw new AppError(400, `Cannot test connection: ${provider} is not configured with credentials.`);
    }

    const testRes = await adapter.testConnection(credentials, environment);
    const lastHealthCheckAt = new Date();

    if (row) {
      await this.repo.updateHealthCheck(
        companyId,
        provider,
        testRes.status,
        testRes.success ? null : testRes.message,
        lastHealthCheckAt
      );
    }

    return {
      ...testRes,
      last_health_check_at: lastHealthCheckAt.toISOString(),
    };
  }

  async deleteConfig(companyId: string, provider: SpotProvider): Promise<void> {
    this.getAdapter(provider);
    await this.repo.deleteConfig(companyId, provider);
  }
}

export const spotMarketService = new SpotMarketService();
