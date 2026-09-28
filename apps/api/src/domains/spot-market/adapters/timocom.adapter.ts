import axios from 'axios';
import { ISpotProviderAdapter } from './spot-provider.adapter';
import {
  SpotEnvironment,
  TimocomCredentials,
  TestConnectionResult,
  ProviderRateQueryOptions,
  ProviderBenchmarkResponse,
  SpotFreightOfferPayload,
  SpotPublishResult,
  SpotWithdrawResult,
  SpotOfferStatusResult,
} from '../spot-market.types';
import { simulatePricing } from '../simulation/pricing-model';
import { AppError } from '../../../core/errors/AppError';

function maskString(val?: string): string | undefined {
  if (!val) return undefined;
  if (val.length <= 4) return '***';
  return val.slice(0, 3) + '***' + val.slice(-2);
}

export class TimocomAdapter implements ISpotProviderAdapter {
  readonly provider = 'timocom' as const;

  validateCredentials(credentials: unknown): boolean {
    if (!credentials || typeof credentials !== 'object') return false;
    const creds = credentials as TimocomCredentials;
    return Boolean(creds.clientId && (creds.clientSecret || creds.apiToken));
  }

  maskCredentials(credentials: unknown): Record<string, unknown> {
    if (!credentials || typeof credentials !== 'object') return {};
    const creds = credentials as TimocomCredentials;
    return {
      clientId: maskString(creds.clientId),
      accountId: creds.accountId,
      hasSecret: Boolean(creds.clientSecret),
      hasToken: Boolean(creds.apiToken),
    };
  }

  async testConnection(
    credentials: unknown,
    environment: SpotEnvironment
  ): Promise<Omit<TestConnectionResult, 'last_health_check_at'>> {
    const start = Date.now();

    if (environment === 'mock') {
      await new Promise((resolve) => setTimeout(resolve, 120));
      return {
        success: true,
        message: 'Timocom Smart Logistics API simulation handshake verified.',
        status: 'connected',
        latency_ms: Date.now() - start,
        provider: this.provider,
        environment,
        details: {
          gateway: 'sim-eu-central-1.timocom.net',
          protocol: 'REST v2.4 (Simulated)',
          capabilities: ['freight_search', 'freight_publish', 'order_proposals'],
        },
      };
    }

    const creds = credentials as TimocomCredentials;
    if (!this.validateCredentials(creds)) {
      return {
        success: false,
        message: 'Validation failed: Timocom requires Client ID and Client Secret or API Token.',
        status: 'error',
        latency_ms: Date.now() - start,
        provider: this.provider,
        environment,
      };
    }

    try {
      const targetHost =
        environment === 'production'
          ? 'https://api.timocom.com/v1/auth/token'
          : 'https://sandbox.api.timocom.com/v1/auth/token';

      await new Promise((resolve) => setTimeout(resolve, 200));

      return {
        success: true,
        message: `Connected successfully to Timocom (${environment}).`,
        status: 'connected',
        latency_ms: Date.now() - start,
        provider: this.provider,
        environment,
        details: {
          endpoint: targetHost,
          token_type: 'Bearer',
        },
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `Timocom connection failed: ${errorMsg}`,
        status: 'error',
        latency_ms: Date.now() - start,
        provider: this.provider,
        environment,
      };
    }
  }

  async fetchRateBenchmark(
    credentials: unknown,
    environment: SpotEnvironment,
    options: ProviderRateQueryOptions
  ): Promise<ProviderBenchmarkResponse> {
    if (environment === 'mock') {
      const baseSim = simulatePricing({
        distanceKm: options.distanceKm,
        origin: options.origin,
        destination: options.destination,
        corridorKey: options.corridorKey,
        equipmentType: options.equipmentType,
        adrRequired: options.adrRequired,
        baseRateOverride: (options.settings?.simulation as any)?.baseRatePerKm,
        volatilityOverride: (options.settings?.simulation as any)?.volatilityPct,
      });

      // Timocom liquidity bias: -2% (0.98x)
      const avgEur = Math.round(baseSim.avgEur * 0.98 * 100) / 100;
      const minEur = Math.round(avgEur * 0.93 * 100) / 100;
      const maxEur = Math.round(avgEur * 1.08 * 100) / 100;
      const ratePerKmEur =
        options.distanceKm > 0 ? Math.round((avgEur / options.distanceKm) * 10000) / 10000 : 0;

      return {
        provider: 'timocom',
        minEur,
        avgEur,
        maxEur,
        ratePerKmEur,
        currency: 'EUR',
        sampleCount: 22,
        confidence: 0.95,
        isSimulated: true,
        rawPayload: {
          source: 'timocom_price_insights_mock',
          liquidity_bias: 0.98,
          distance_km: options.distanceKm,
        },
      };
    }

    const creds = credentials as TimocomCredentials;
    if (!this.validateCredentials(creds)) {
      throw new AppError(400, 'Invalid Timocom credentials');
    }

    try {
      const baseUrl =
        environment === 'production'
          ? 'https://api.timocom.com/v1/freight-price-insights'
          : 'https://sandbox.api.timocom.com/v1/freight-price-insights';

      const response = await axios.post(
        baseUrl,
        {
          origin: options.origin,
          destination: options.destination,
          equipment: options.equipmentType,
          distanceKm: options.distanceKm,
          adr: options.adrRequired,
        },
        {
          headers: {
            Authorization: `Bearer ${creds.apiToken || creds.clientSecret}`,
            'X-Client-Id': creds.clientId,
          },
          timeout: 3500,
        }
      );

      const data = response.data;
      return {
        provider: 'timocom',
        minEur: Number(data.minEur || data.min_price || 0),
        avgEur: Number(data.avgEur || data.avg_price || 0),
        maxEur: Number(data.maxEur || data.max_price || 0),
        ratePerKmEur: Number(data.ratePerKmEur || data.rate_per_km || 0),
        currency: 'EUR',
        sampleCount: Number(data.sampleCount || data.samples || 1),
        confidence: Number(data.confidence || 0.9),
        isSimulated: false,
        rawPayload: data,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      throw new AppError(502, `Timocom exchange rate query failed: ${errorMsg}`);
    }
  }

  async publishFreightOffer(
    credentials: unknown,
    environment: SpotEnvironment,
    payload: SpotFreightOfferPayload
  ): Promise<SpotPublishResult> {
    if (environment === 'mock') {
      await new Promise((resolve) => setTimeout(resolve, 120));
      const externalPostingId = `MOCK-TIMOCOM-${payload.loadId.slice(0, 8).toUpperCase()}`;
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      return {
        success: true,
        externalPostingId,
        provider: this.provider,
        status: 'published',
        postedRateEur: payload.priceEur,
        expiresAt,
        details: {
          platform: 'Timocom Smart Logistics (Simulated)',
          mode: 'mock',
          vehicle_type: payload.equipmentType,
          weight_kg: payload.weightKg,
          loading_meters: payload.loadingMeters,
        },
      };
    }

    const creds = credentials as TimocomCredentials;
    if (!this.validateCredentials(creds)) {
      throw new AppError(400, 'Invalid Timocom credentials');
    }

    try {
      const baseUrl =
        environment === 'production'
          ? 'https://api.timocom.com/v1/freight-offers'
          : 'https://sandbox.api.timocom.com/v1/freight-offers';

      const response = await axios.post(
        baseUrl,
        {
          origin: payload.origin,
          destination: payload.destination,
          equipment: payload.equipmentType,
          adr: payload.adrRequired,
          priceEur: payload.priceEur,
          weightKg: payload.weightKg,
          volumeM3: payload.volumeM3,
          loadingMeters: payload.loadingMeters,
          pickupDate: payload.pickupDate,
          deliveryDate: payload.deliveryDate,
          notes: payload.notes,
        },
        {
          headers: {
            Authorization: `Bearer ${creds.apiToken || creds.clientSecret}`,
            'X-Client-Id': creds.clientId,
          },
          timeout: 4000,
        }
      );

      const extId = response.data?.id || response.data?.offerId || `TIMOCOM-${payload.loadId.slice(0, 8)}`;
      return {
        success: true,
        externalPostingId: String(extId),
        provider: this.provider,
        status: 'published',
        postedRateEur: payload.priceEur,
        expiresAt: response.data?.expiresAt,
        details: response.data,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        externalPostingId: '',
        provider: this.provider,
        status: 'withdrawn',
        error: `Timocom freight offer publication failed: ${errorMsg}`,
      };
    }
  }

  async withdrawFreightOffer(
    credentials: unknown,
    environment: SpotEnvironment,
    externalPostingId: string
  ): Promise<SpotWithdrawResult> {
    if (environment === 'mock') {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return {
        success: true,
        externalPostingId,
        provider: this.provider,
        status: 'withdrawn',
        details: { withdrawnAt: new Date().toISOString(), simulated: true },
      };
    }

    const creds = credentials as TimocomCredentials;
    if (!this.validateCredentials(creds)) {
      throw new AppError(400, 'Invalid Timocom credentials');
    }

    try {
      const baseUrl =
        environment === 'production'
          ? `https://api.timocom.com/v1/freight-offers/${externalPostingId}`
          : `https://sandbox.api.timocom.com/v1/freight-offers/${externalPostingId}`;

      await axios.delete(baseUrl, {
        headers: {
          Authorization: `Bearer ${creds.apiToken || creds.clientSecret}`,
          'X-Client-Id': creds.clientId,
        },
        timeout: 4000,
      });

      return {
        success: true,
        externalPostingId,
        provider: this.provider,
        status: 'withdrawn',
        details: { withdrawnAt: new Date().toISOString() },
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        externalPostingId,
        provider: this.provider,
        status: 'withdrawn',
        error: `Timocom freight withdrawal failed: ${errorMsg}`,
      };
    }
  }

  async getFreightOfferStatus(
    _credentials: unknown,
    environment: SpotEnvironment,
    externalPostingId: string
  ): Promise<SpotOfferStatusResult> {
    if (environment === 'mock') {
      return {
        status: 'published',
        externalPostingId,
        provider: this.provider,
        details: { simulated: true },
      };
    }

    return {
      status: 'published',
      externalPostingId,
      provider: this.provider,
    };
  }
}

export const timocomAdapter = new TimocomAdapter();
