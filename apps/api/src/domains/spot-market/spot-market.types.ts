export type SpotProvider = 'timocom' | 'transporeon';

export type SpotEnvironment = 'mock' | 'sandbox' | 'production';

export type SpotConfigStatus = 'unconfigured' | 'connected' | 'error';

export interface SpotMarketConfigRow {
  id: string;
  company_id: string;
  provider: SpotProvider;
  environment: SpotEnvironment;
  credentials_enc: string | null;
  settings_json: Record<string, unknown>;
  is_enabled: boolean;
  status: SpotConfigStatus;
  last_health_check_at: Date | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface SpotMarketConfigPublic {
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

export interface TimocomCredentials {
  clientId?: string;
  clientSecret?: string;
  apiToken?: string;
  accountId?: string;
}

export interface TransporeonCredentials {
  clientId?: string;
  clientSecret?: string;
  groupId?: string;
  shipperId?: string;
}

export interface TestConnectionResult {
  success: boolean;
  message: string;
  status: SpotConfigStatus;
  latency_ms: number;
  provider: SpotProvider;
  environment: SpotEnvironment;
  last_health_check_at: string;
  details?: Record<string, unknown>;
}

export type SpotBenchmarkResolution = 'exact_postal' | 'postal_region' | 'country';
export type RateComparisonSemaphore = 'favorable' | 'neutral' | 'unfavorable';

export interface SpotRateBenchmarkRow {
  id: string;
  company_id: string;
  load_id?: string | null;
  provider: string;
  corridor_key: string;
  origin_country: string;
  origin_postal?: string | null;
  origin_city?: string | null;
  destination_country: string;
  destination_postal?: string | null;
  destination_city?: string | null;
  equipment_type: string;
  distance_km: number;
  min_eur: number;
  avg_eur: number;
  max_eur: number;
  rate_per_km_eur: number;
  currency: 'EUR';
  sample_count: number;
  confidence_score: number;
  resolution: SpotBenchmarkResolution;
  is_simulated: boolean;
  raw_payload: Record<string, unknown>;
  cached_at: Date;
  expires_at: Date;
  created_at: Date;
}

export interface ProviderRateQueryOptions {
  origin: { country: string; postalCode?: string; city?: string };
  destination: { country: string; postalCode?: string; city?: string };
  corridorKey: string;
  equipmentType: string;
  distanceKm: number;
  adrRequired?: boolean;
  settings?: Record<string, unknown>;
}

export interface ProviderBenchmarkResponse {
  provider: string;
  minEur: number;
  avgEur: number;
  maxEur: number;
  ratePerKmEur: number;
  currency: 'EUR';
  sampleCount: number;
  confidence: number;
  isSimulated: boolean;
  rawPayload?: Record<string, unknown>;
}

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
