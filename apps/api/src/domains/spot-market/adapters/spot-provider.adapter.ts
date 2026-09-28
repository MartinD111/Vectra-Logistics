import {
  SpotProvider,
  SpotEnvironment,
  TestConnectionResult,
  ProviderRateQueryOptions,
  ProviderBenchmarkResponse,
} from '../spot-market.types';

export interface ISpotProviderAdapter {
  readonly provider: SpotProvider;
  validateCredentials(credentials: unknown): boolean;
  maskCredentials(credentials: unknown): Record<string, unknown>;
  testConnection(
    credentials: unknown,
    environment: SpotEnvironment
  ): Promise<Omit<TestConnectionResult, 'last_health_check_at'>>;
  fetchRateBenchmark(
    credentials: unknown,
    environment: SpotEnvironment,
    options: ProviderRateQueryOptions
  ): Promise<ProviderBenchmarkResponse>;
}
