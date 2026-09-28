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

export type SpotBenchmarkResolution = 'exact_postal' | 'postal_region' | 'country';
export type RateComparisonSemaphore = 'favorable' | 'neutral' | 'unfavorable';

export interface SpotRateIntelligence {
  corridor: {
    origin: { country: string; postalCode?: string; city?: string };
    destination: { country: string; postalCode?: string; city?: string };
    corridorKey: string;
    distanceKm: number;
    equipmentType: string;
    resolution: SpotBenchmarkResolution;
  };
  benchmark: {
    minEur: number;
    avgEur: number;
    maxEur: number;
    ratePerKmEur: number;
    currency: 'EUR';
    sampleCount: number;
    confidence: number;
    providers: Array<{
      provider: string;
      minEur: number;
      avgEur: number;
      maxEur: number;
      ratePerKmEur: number;
      sampleCount?: number;
      isSimulated: boolean;
    }>;
  };
  comparison: {
    shipperRevenueEur: number;
    spotMarginEur: number;
    spotMarginPct: number;
    lowestInternalQuoteEur?: number;
    arbitrageDeltaEur?: number;
    semaphore: RateComparisonSemaphore;
    recommendedPostRateEur: number;
    maxTenderCapEur: number;
    ceilingBreached: boolean;
  };
  metadata: {
    isSimulated: boolean;
    isStale: boolean;
    staleReason?: string;
    cachedAt: string;
    expiresAt: string;
    simulationNotice?: string;
  };
}

export interface QueryCorridorRateParams {
  originCountry: string;
  originPostal?: string;
  originCity?: string;
  destCountry: string;
  destPostal?: string;
  destCity?: string;
  equipmentType?: string;
  adrRequired?: boolean;
  shipperRevenue?: number;
  internalQuote?: number;
  force?: boolean;
  baseRatePerKm?: number;
  volatilityPct?: number;
}

export interface QueryLoadRateParams {
  force?: boolean;
  baseRatePerKm?: number;
  volatilityPct?: number;
}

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

  getCorridorIntelligence: (params: QueryCorridorRateParams) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) qs.append(k, String(v));
    });
    return apiFetch<{ intelligence: SpotRateIntelligence }>(`${BASE}/rate-intelligence/corridor?${qs.toString()}`).then((r) => r.intelligence);
  },

  getLoadIntelligence: (loadId: string, params?: QueryLoadRateParams) => {
    const qs = params ? '?' + new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])
    ).toString() : '';
    return apiFetch<{ intelligence: SpotRateIntelligence }>(`${BASE}/rate-intelligence/loads/${loadId}${qs}`).then((r) => r.intelligence);
  },

  refreshLoadIntelligence: (loadId: string, params?: QueryLoadRateParams) =>
    apiFetch<{ intelligence: SpotRateIntelligence }>(`${BASE}/rate-intelligence/loads/${loadId}/refresh`, 'POST', params || {}).then((r) => r.intelligence),

  getBenchmarkHistory: (corridorKey: string, equipmentType?: string) => {
    const qs = new URLSearchParams({ corridorKey, ...(equipmentType ? { equipmentType } : {}) });
    return apiFetch<{ history: any[] }>(`${BASE}/rate-intelligence/history?${qs.toString()}`).then((r) => r.history);
  },

  publishLoadToSpot: (loadId: string, options?: { providers?: SpotProvider[]; overridePriceEur?: number; notes?: string; force?: boolean }) =>
    apiFetch<{ result: any }>(`${BASE}/loads/${loadId}/publish`, 'POST', options || {}).then((r) => r.result),

  withdrawLoadFromSpot: (loadId: string, reason?: string) =>
    apiFetch<{ result: any }>(`${BASE}/loads/${loadId}/withdraw`, 'POST', { reason }).then((r) => r.result),

  getLoadSpotPostings: (loadId: string) =>
    apiFetch<{ postings: any[] }>(`${BASE}/loads/${loadId}/postings`).then((r) => r.postings),
};

export type SpotPostingStatus = 'published' | 'withdrawn' | 'expired' | 'booked';

export interface SpotMarketPostingSummary {
  id: string;
  load_id: string;
  provider: SpotProvider;
  external_posting_id: string;
  posted_rate_eur: number | null;
  currency: string;
  status: SpotPostingStatus;
  expires_at: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

