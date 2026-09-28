import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

// secretBox requires a 64-char hex ENCRYPTION_KEY at call time
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

import { SpotMarketService } from './spot-market.service';
import { SpotMarketRepository } from './spot-market.repository';
import { SpotMarketConfigRow } from './spot-market.types';
import { decryptSecret } from '../../core/crypto/secretBox';

describe('SpotMarketService & Providers (SPOT-01)', () => {
  let mockRepo: SpotMarketRepository;
  let service: SpotMarketService;
  let inMemoryConfigs: Map<string, SpotMarketConfigRow>;

  const companyId = 'c1111111-1111-1111-1111-111111111111';

  beforeEach(() => {
    inMemoryConfigs = new Map();

    mockRepo = {
      getConfig: async (_cid: string, provider: string) => {
        return inMemoryConfigs.get(`${_cid}:${provider}`) || null;
      },
      listConfigs: async (_cid: string) => {
        return Array.from(inMemoryConfigs.values()).filter((c) => c.company_id === _cid);
      },
      upsertConfig: async (_cid: string, provider: string, fields: any) => {
        const key = `${_cid}:${provider}`;
        const existing = inMemoryConfigs.get(key);
        const updated: SpotMarketConfigRow = {
          id: existing ? existing.id : 'cfg-' + Math.random().toString(36).substring(7),
          company_id: _cid,
          provider: provider as any,
          environment: fields.environment ?? existing?.environment ?? 'mock',
          credentials_enc:
            fields.credentialsEnc !== undefined
              ? fields.credentialsEnc
              : existing?.credentials_enc ?? null,
          settings_json: fields.settingsJson ?? existing?.settings_json ?? {},
          is_enabled: fields.isEnabled !== undefined ? fields.isEnabled : existing?.is_enabled ?? true,
          status: fields.status ?? existing?.status ?? 'unconfigured',
          last_health_check_at:
            fields.lastHealthCheckAt !== undefined
              ? fields.lastHealthCheckAt
              : existing?.last_health_check_at ?? null,
          last_error:
            fields.lastError !== undefined ? fields.lastError : existing?.last_error ?? null,
          created_at: existing ? existing.created_at : new Date(),
          updated_at: new Date(),
        };
        inMemoryConfigs.set(key, updated);
        return updated;
      },
      updateHealthCheck: async (_cid: string, provider: string, status: any, lastError: any, date: any) => {
        const key = `${_cid}:${provider}`;
        const existing = inMemoryConfigs.get(key);
        if (!existing) return null;
        existing.status = status;
        existing.last_error = lastError;
        existing.last_health_check_at = date || new Date();
        existing.updated_at = new Date();
        return existing;
      },
      deleteConfig: async (_cid: string, provider: string) => {
        inMemoryConfigs.delete(`${_cid}:${provider}`);
      },
    } as any;

    service = new SpotMarketService(mockRepo);
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('1. saves Timocom credentials with AES-256-GCM encryption at rest and does not leak plaintext', async () => {
    const rawSecret = 'timocom-super-secret-production-key-999';
    const rawClientId = 'TIM-CLIENT-8821';

    const saved = await service.saveConfig(companyId, 'timocom', {
      environment: 'mock',
      is_enabled: true,
      credentials: {
        clientId: rawClientId,
        clientSecret: rawSecret,
        accountId: 'ACC-54321',
      },
      settings: { autoQuote: true },
    });

    // Check public returned model
    assert.equal(saved.provider, 'timocom');
    assert.equal(saved.is_configured, true);
    assert.equal(saved.status, 'connected');
    assert.equal(saved.environment, 'mock');
    assert.equal(saved.settings.autoQuote, true);
    // Plaintext secret should NEVER be in public response
    assert.equal((saved as any).credentials, undefined);
    assert.equal(JSON.stringify(saved).includes(rawSecret), false);

    // Verify stored entity in repository
    const stored = inMemoryConfigs.get(`${companyId}:timocom`);
    assert.ok(stored);
    assert.ok(stored.credentials_enc);
    // Envelope is JSON string with iv, tag, ciphertext
    assert.equal(stored.credentials_enc.includes(rawSecret), false);
    const envelope = JSON.parse(stored.credentials_enc);
    assert.ok(envelope.iv);
    assert.ok(envelope.tag);
    assert.ok(envelope.ciphertext);

    // Decrypting the envelope recovers original payload
    const decrypted = JSON.parse(decryptSecret(stored.credentials_enc));
    assert.equal(decrypted.clientId, rawClientId);
    assert.equal(decrypted.clientSecret, rawSecret);
  });

  it('2. returns masked credentials in getConfig and listConfigs', async () => {
    await service.saveConfig(companyId, 'transporeon', {
      environment: 'mock',
      is_enabled: true,
      credentials: {
        clientId: 'TRANSP-CLIENT-777',
        clientSecret: 'transporeon-top-secret-token',
        groupId: 'GRP-99',
      },
      settings: {},
    });

    const publicConfig = await service.getConfig(companyId, 'transporeon');
    assert.equal(publicConfig.provider, 'transporeon');
    assert.equal(publicConfig.is_configured, true);
    assert.ok(publicConfig.masked_credentials);
    assert.equal(publicConfig.masked_credentials.hasSecret, true);
    assert.equal(publicConfig.masked_credentials.groupId, 'GRP-99');
    // Client ID should be masked (not fully exposed, not leaking secret)
    assert.ok(String(publicConfig.masked_credentials.clientId).includes('***'));
    assert.equal(JSON.stringify(publicConfig).includes('transporeon-top-secret-token'), false);

    const list = await service.listConfigs(companyId);
    assert.equal(list.length, 2); // both timocom and transporeon represented
    const transporeonEntry = list.find((c) => c.provider === 'transporeon');
    assert.ok(transporeonEntry);
    assert.equal(transporeonEntry.is_configured, true);
  });

  it('3. executes connection test in simulation mode with measured latency', async () => {
    await service.saveConfig(companyId, 'timocom', {
      environment: 'mock',
      is_enabled: true,
      credentials: { clientId: 'TEST_ID', clientSecret: 'TEST_SECRET' },
    });

    const testRes = await service.testConnection(companyId, 'timocom');
    assert.equal(testRes.success, true);
    assert.equal(testRes.status, 'connected');
    assert.equal(testRes.provider, 'timocom');
    assert.equal(testRes.environment, 'mock');
    assert.ok(testRes.latency_ms > 0);
    assert.ok(testRes.last_health_check_at);

    // Verify stored health check update
    const stored = inMemoryConfigs.get(`${companyId}:timocom`);
    assert.equal(stored?.status, 'connected');
    assert.ok(stored?.last_health_check_at);
    assert.equal(stored?.last_error, null);
  });

  it('4. preserves existing encrypted credentials when updating non-credential settings', async () => {
    await service.saveConfig(companyId, 'timocom', {
      environment: 'mock',
      is_enabled: true,
      credentials: { clientId: 'KEEP_CLIENT_ID', clientSecret: 'KEEP_SECRET' },
      settings: { v: 1 },
    });

    const initialStored = inMemoryConfigs.get(`${companyId}:timocom`);
    const initialEnc = initialStored?.credentials_enc;
    assert.ok(initialEnc);

    // Update settings only, omitting credentials
    await service.saveConfig(companyId, 'timocom', {
      environment: 'mock',
      is_enabled: false,
      settings: { v: 2, newOption: 'yes' },
    });

    const updatedStored = inMemoryConfigs.get(`${companyId}:timocom`);
    assert.equal(updatedStored?.is_enabled, false);
    assert.equal((updatedStored?.settings_json as any).v, 2);
    // Credentials envelope must be preserved
    assert.equal(updatedStored?.credentials_enc, initialEnc);
    const decrypted = JSON.parse(decryptSecret(updatedStored!.credentials_enc!));
    assert.equal(decrypted.clientId, 'KEEP_CLIENT_ID');
  });

  it('5. validates required credentials when saving in sandbox or production mode', async () => {
    await assert.rejects(
      async () => {
        await service.saveConfig(companyId, 'timocom', {
          environment: 'production',
          is_enabled: true,
          credentials: { clientId: 'ONLY_CLIENT_ID_WITHOUT_SECRET' },
        });
      },
      {
        message: /Invalid credentials format for provider timocom in production mode/,
      }
    );
  });

  it('6. deletes configuration and reverts to unconfigured synthetic default', async () => {
    await service.saveConfig(companyId, 'transporeon', {
      environment: 'mock',
      is_enabled: true,
      credentials: { clientId: 'ID', clientSecret: 'SEC' },
    });

    assert.equal((await service.getConfig(companyId, 'transporeon')).is_configured, true);

    await service.deleteConfig(companyId, 'transporeon');

    const configAfter = await service.getConfig(companyId, 'transporeon');
    assert.equal(configAfter.is_configured, false);
    assert.equal(configAfter.status, 'unconfigured');
  });
});
