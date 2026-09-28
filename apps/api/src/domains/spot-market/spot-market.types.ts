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
