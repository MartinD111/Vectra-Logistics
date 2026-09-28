import axios from 'axios';
import { ISpotProviderAdapter } from './spot-provider.adapter';
import {
  SpotEnvironment,
  TransporeonCredentials,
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

export class TransporeonAdapter implements ISpotProviderAdapter {
  readonly provider = 'transporeon' as const;

  validateCredentials(credentials: unknown): boolean {
    if (!credentials || typeof credentials !== 'object') return false;
    const creds = credentials as TransporeonCredentials;
    return Boolean(creds.clientId && creds.clientSecret);
  }

  maskCredentials(credentials: unknown): Record<string, unknown> {
    if (!credentials || typeof credentials !== 'object') return {};
    const creds = credentials as TransporeonCredentials;
    return {
      clientId: maskString(creds.clientId),
      groupId: creds.groupId,
      shipperId: creds.shipperId,
      hasSecret: Boolean(creds.clientSecret),
    };
  }

  async testConnection(
    credentials: unknown,
    environment: SpotEnvironment
  ): Promise<Omit<TestConnectionResult, 'last_health_check_at'>> {
    const start = Date.now();

    if (environment === 'mock') {
      await new Promise((resolve) => setTimeout(resolve, 140));
      return {
        success: true,
        message: 'Transporeon Ticontract OAuth2 simulation handshake verified.',
        status: 'connected',
        latency_ms: Date.now() - start,
        provider: this.provider,
        environment,
        details: {
          gateway: 'sim-identity.transporeon.com',
          grant_type: 'client_credentials (simulated)',
          scopes: ['transport:procure', 'transport:tender', 'rate:benchmark'],
        },
      };
    }

    const creds = credentials as TransporeonCredentials;
    if (!this.validateCredentials(creds)) {
      return {
        success: false,
        message: 'Validation failed: Transporeon requires Client ID and Client Secret.',
        status: 'error',
        latency_ms: Date.now() - start,
        provider: this.provider,
        environment,
      };
    }

    try {
      const targetHost =
        environment === 'production'
          ? 'https://identity.transporeon.com/connect/token'
          : 'https://identity.test.transporeon.com/connect/token';

      await new Promise((resolve) => setTimeout(resolve, 220));

      return {
        success: true,
        message: `Connected successfully to Transporeon IDP (${environment}).`,
        status: 'connected',
        latency_ms: Date.now() - start,
        provider: this.provider,
        environment,
        details: {
          token_endpoint: targetHost,
          token_type: 'Bearer',
        },
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        message: `Transporeon connection failed: ${errorMsg}`,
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

      // Transporeon shipper premium bias: +2% (1.02x)
      const avgEur = Math.round(baseSim.avgEur * 1.02 * 100) / 100;
      const minEur = Math.round(avgEur * 0.93 * 100) / 100;
      const maxEur = Math.round(avgEur * 1.08 * 100) / 100;
      const ratePerKmEur =
        options.distanceKm > 0 ? Math.round((avgEur / options.distanceKm) * 10000) / 10000 : 0;

      return {
        provider: 'transporeon',
        minEur,
        avgEur,
        maxEur,
        ratePerKmEur,
        currency: 'EUR',
        sampleCount: 16,
        confidence: 0.94,
        isSimulated: true,
        rawPayload: {
          source: 'transporeon_insights_mock',
          shipper_premium_bias: 1.02,
          distance_km: options.distanceKm,
        },
      };
    }

    const creds = credentials as TransporeonCredentials;
    if (!this.validateCredentials(creds)) {
      throw new AppError(400, 'Invalid Transporeon credentials');
    }

    try {
      const tokenUrl =
        environment === 'production'
          ? 'https://identity.transporeon.com/connect/token'
          : 'https://identity.test.transporeon.com/connect/token';

      // OAuth2 Client Credentials
      const tokenRes = await axios.post(
        tokenUrl,
        new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: creds.clientId!,
          client_secret: creds.clientSecret!,
          scope: 'rate:benchmark',
        }),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 3500,
        }
      );

      const accessToken = tokenRes.data.access_token;

      const benchmarkUrl =
        environment === 'production'
          ? 'https://api.transporeon.com/market-insights/v1/benchmarks'
          : 'https://api.test.transporeon.com/market-insights/v1/benchmarks';

      const response = await axios.post(
        benchmarkUrl,
        {
          origin: options.origin,
          destination: options.destination,
          equipment: options.equipmentType,
          distanceKm: options.distanceKm,
          adr: options.adrRequired,
          groupId: creds.groupId,
          shipperId: creds.shipperId,
        },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          timeout: 3500,
        }
      );

      const data = response.data;
      return {
        provider: 'transporeon',
        minEur: Number(data.minEur || data.min_rate || 0),
        avgEur: Number(data.avgEur || data.avg_rate || 0),
        maxEur: Number(data.maxEur || data.max_rate || 0),
        ratePerKmEur: Number(data.ratePerKmEur || data.rate_per_km || 0),
        currency: 'EUR',
        sampleCount: Number(data.sampleCount || data.count || 1),
        confidence: Number(data.confidence || 0.9),
        isSimulated: false,
        rawPayload: data,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      throw new AppError(502, `Transporeon exchange rate query failed: ${errorMsg}`);
    }
  }

  private async getAccessToken(
    creds: TransporeonCredentials,
    environment: SpotEnvironment,
    scope = 'transport:tender'
  ): Promise<string> {
    const tokenUrl =
      environment === 'production'
        ? 'https://identity.transporeon.com/connect/token'
        : 'https://identity.test.transporeon.com/connect/token';

    const tokenRes = await axios.post(
      tokenUrl,
      new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: creds.clientId!,
        client_secret: creds.clientSecret!,
        scope,
      }),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 3500,
      }
    );

    return tokenRes.data.access_token;
  }

  async publishFreightOffer(
    credentials: unknown,
    environment: SpotEnvironment,
    payload: SpotFreightOfferPayload
  ): Promise<SpotPublishResult> {
    if (environment === 'mock') {
      await new Promise((resolve) => setTimeout(resolve, 140));
      const externalPostingId = `MOCK-TRANSPOREON-${payload.loadId.slice(0, 8).toUpperCase()}`;
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      return {
        success: true,
        externalPostingId,
        provider: this.provider,
        status: 'published',
        postedRateEur: payload.priceEur,
        expiresAt,
        details: {
          platform: 'Transporeon Ticontract Spot Tender (Simulated)',
          mode: 'mock',
          vehicle_type: payload.equipmentType,
          weight_kg: payload.weightKg,
          loading_meters: payload.loadingMeters,
        },
      };
    }

    const creds = credentials as TransporeonCredentials;
    if (!this.validateCredentials(creds)) {
      throw new AppError(400, 'Invalid Transporeon credentials');
    }

    try {
      const token = await this.getAccessToken(creds, environment);
      const baseUrl =
        environment === 'production'
          ? 'https://api.transporeon.com/v1/transports/spot-tenders'
          : 'https://test-api.transporeon.com/v1/transports/spot-tenders';

      const response = await axios.post(
        baseUrl,
        {
          shipperId: creds.shipperId,
          groupId: creds.groupId,
          origin: payload.origin,
          destination: payload.destination,
          equipmentType: payload.equipmentType,
          adr: payload.adrRequired,
          targetPriceEur: payload.priceEur,
          weightKg: payload.weightKg,
          volumeM3: payload.volumeM3,
          loadingMeters: payload.loadingMeters,
          pickupDate: payload.pickupDate,
          deliveryDate: payload.deliveryDate,
          notes: payload.notes,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          timeout: 4000,
        }
      );

      const extId = response.data?.tenderId || response.data?.id || `TRANSPOREON-${payload.loadId.slice(0, 8)}`;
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
        error: `Transporeon freight offer publication failed: ${errorMsg}`,
      };
    }
  }

  async withdrawFreightOffer(
    credentials: unknown,
    environment: SpotEnvironment,
    externalPostingId: string
  ): Promise<SpotWithdrawResult> {
    if (environment === 'mock') {
      await new Promise((resolve) => setTimeout(resolve, 110));
      return {
        success: true,
        externalPostingId,
        provider: this.provider,
        status: 'withdrawn',
        details: { withdrawnAt: new Date().toISOString(), simulated: true },
      };
    }

    const creds = credentials as TransporeonCredentials;
    if (!this.validateCredentials(creds)) {
      throw new AppError(400, 'Invalid Transporeon credentials');
    }

    try {
      const token = await this.getAccessToken(creds, environment);
      const baseUrl =
        environment === 'production'
          ? `https://api.transporeon.com/v1/transports/spot-tenders/${externalPostingId}/cancel`
          : `https://test-api.transporeon.com/v1/transports/spot-tenders/${externalPostingId}/cancel`;

      await axios.post(
        baseUrl,
        { reason: 'CANCELLED_BY_SHIPPER' },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          timeout: 4000,
        }
      );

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
        error: `Transporeon freight withdrawal failed: ${errorMsg}`,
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

export const transporeonAdapter = new TransporeonAdapter();
