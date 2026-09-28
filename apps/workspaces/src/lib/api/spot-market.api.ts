import { apiFetch } from './client';

export type SpotProvider = 'timocom' | 'transporeon';
export type SpotEnvironment = 'mock' | 'sandbox' | 'production';
export type SpotConfigStatus = 'unconfigured' | 'connected' | 'error';

export interface SpotMarketConfigSummary {
  id: string;
  provider: SpotProvider;
  environment: SpotEnvironment;
  is_enabled: boolean;
  status: SpotConfigStatus;
  is_configured: boolean;
  settings: Record<string, unknown>;
  last_health_check_at: string | null;
  last_error: string | null;
  masked_credentials?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface SaveSpotConfigPayload {
  environment?: SpotEnvironment;
  is_enabled?: boolean;
  credentials?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

export interface TestConnectionResponse {
  success: boolean;
  message: string;
  status: SpotConfigStatus;
  latency_ms: number;
  provider: SpotProvider;
  environment: SpotEnvironment;
  last_health_check_at: string;
  details?: Record<string, unknown>;
}

const BASE = '/api/v1/spot-market';

export const spotMarketApi = {
  list: () =>
    apiFetch<{ configs: SpotMarketConfigSummary[] }>(`${BASE}/configs`).then((r) => r.configs),

  get: (provider: SpotProvider) =>
    apiFetch<{ config: SpotMarketConfigSummary }>(`${BASE}/configs/${provider}`).then((r) => r.config),

  save: (provider: SpotProvider, data: SaveSpotConfigPayload) =>
    apiFetch<{ config: SpotMarketConfigSummary }>(`${BASE}/configs/${provider}`, 'POST', data).then(
      (r) => r.config
    ),

  testConnection: (provider: SpotProvider) =>
    apiFetch<{ result: TestConnectionResponse }>(`${BASE}/configs/${provider}/test`, 'POST', {}).then(
      (r) => r.result
    ),

  delete: (provider: SpotProvider) =>
    apiFetch<{ success: boolean }>(`${BASE}/configs/${provider}`, 'DELETE'),
};
