import crypto from 'crypto';
import { AppError } from '../../core/errors/AppError';
import { encryptSecret as encrypt, decryptSecret as decrypt } from '../../core/crypto/secretBox';
import { integrationsRepository } from './integrations.repository';
import { ApiCredential, ApiCredentialRow, InternalApiKey, InternalApiKeyCreated } from './integrations.types';
import { SaveIntegrationSchema } from './dto/save-integration.dto';
import { GenerateApiKeySchema } from './dto/generate-api-key.dto';

// ── Provider telematics stubs ─────────────────────────────────────────────

async function fetchSamsaraLocation(apiKey: string, vehicleId: string) {
  console.log(`[IntegrationsService] Fetching Samsara location for vehicle ${vehicleId}`);
  // TODO: Replace stub with real Samsara Fleet API call:
  // GET https://api.samsara.com/fleet/vehicles/{vehicleId}/locations
  // Headers: { Authorization: `Bearer ${apiKey}` }
  return { lat: 46.0569, lng: 14.5058, updated_at: new Date() };
}

async function fetchGeotabLocation(apiKey: string, vehicleId: string) {
  console.log(`[IntegrationsService] Fetching Geotab location for vehicle ${vehicleId}`);
  // TODO: Replace stub with real MyGeotab API call using JSON-RPC:
  // POST https://my.geotab.com/apiv1 with method="Get", typeName="DeviceStatusInfo"
  return { lat: 46.0569, lng: 14.5058, updated_at: new Date() };
}

// ── Service ───────────────────────────────────────────────────────────────

class IntegrationsService {
  async getIntegrations(companyId: string): Promise<ApiCredential[]> {
    return integrationsRepository.findCredentialsByCompany(companyId);
  }

  async saveIntegration(companyId: string, body: unknown): Promise<ApiCredential> {
    const parsed = SaveIntegrationSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    const { provider, api_key } = parsed.data;

    // connections has a connector_definitions FK — only samsara/geotab have a
    // catalog row seeded (D-05), so any other IntegrationProvider union
    // member would otherwise fail upsertCredential with an opaque Postgres
    // FK-violation 500. Reject early with a clean, actionable 400 instead.
    if (provider !== 'samsara' && provider !== 'geotab') {
      throw new AppError(
        400,
        `Provider "${provider}" is not available for connection — only samsara and geotab are currently supported`,
      );
    }

    // CMIG-02: resolve (preserve or generate) this connection's per-connection
    // webhook_secret before persisting, so getConnectionWebhookSecret() never
    // sees a null secret for a connection created/re-saved through this path.
    const existing = await integrationsRepository.findCredentialRow(companyId, provider);
    const webhookSecret = this.resolveWebhookSecret(existing);

    // Encrypt before persisting — fixes plaintext storage security risk in legacy code
    const encryptedJson = encrypt(JSON.stringify({ api_key, webhook_secret: webhookSecret }));

    return integrationsRepository.upsertCredential(companyId, provider, encryptedJson);
  }

  // Preserve an existing connection's webhook_secret across a re-save (e.g.
  // api_key rotation) so an already-registered provider webhook URL keeps
  // authenticating. Generates a fresh secret on first connect, or if the
  // existing envelope can't be decrypted (T-41-14: accepted degrade — no way
  // to recover a secret from ciphertext that cannot be decrypted).
  private resolveWebhookSecret(existing: ApiCredentialRow | null): string {
    if (existing) {
      try {
        const parsed = JSON.parse(decrypt(existing.credentials_json)) as { webhook_secret?: string };
        if (parsed.webhook_secret) return parsed.webhook_secret;
      } catch (err) {
        console.error(
          '[IntegrationsService] failed to decrypt existing credentials while resolving webhook_secret:',
          (err as Error).message,
        );
      }
    }
    return crypto.randomBytes(32).toString('hex');
  }

  async getVehicleLocation(companyId: string, provider: string, vehicleId: string) {
    const row = await integrationsRepository.findCredentialRow(
      companyId,
      provider as ApiCredential['provider'],
    );
    if (!row) throw new AppError(404, `No ${provider} integration found for this company`);

    const parsedCreds = JSON.parse(decrypt(row.credentials_json)) as { api_key?: string; key?: string };
    const key = parsedCreds.api_key ?? parsedCreds.key;
    if (!key) throw new AppError(404, `No ${provider} credential found`);

    switch (provider) {
      case 'samsara': return fetchSamsaraLocation(key, vehicleId);
      case 'geotab':  return fetchGeotabLocation(key, vehicleId);
      default:        throw new AppError(400, `Provider "${provider}" does not support location fetch`);
    }
  }

  // ── Internal API keys ─────────────────────────────────────────────────────

  async getInternalApiKeys(companyId: string): Promise<InternalApiKey[]> {
    return integrationsRepository.findInternalKeysByCompany(companyId);
  }

  async generateInternalApiKey(companyId: string, body: unknown): Promise<InternalApiKeyCreated> {
    const parsed = GenerateApiKeySchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    const rawKey   = crypto.randomBytes(32).toString('hex');
    const keyPrefix = rawKey.substring(0, 8);

    // Hash before storing — fixes raw key storage security risk in legacy code
    const hashedKey = crypto.createHash('sha256').update(rawKey).digest('hex');

    const record = await integrationsRepository.insertInternalKey(
      companyId,
      parsed.data.name,
      keyPrefix,
      hashedKey,
    );

    return {
      ...record,
      company_id: companyId,
      key: rawKey,
      warning: 'Save this key now. It will not be shown again.',
    };
  }
}

export const integrationsService = new IntegrationsService();
