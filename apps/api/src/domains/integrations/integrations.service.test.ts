import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret } from '../../core/crypto/secretBox';
import { integrationsRepository } from './integrations.repository';
import { integrationsService } from './integrations.service';
import { ApiCredentialRow } from './integrations.types';

// secretBox.getEncryptionKey() requires a 64-char hex ENCRYPTION_KEY at call
// time — set once here so real encryptSecret/decryptSecret calls below
// succeed without depending on the developer's local .env.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);

afterEach(() => {
  mock.restoreAll();
});

test('saveIntegration generates a fresh webhook_secret on first connect (no existing row)', async () => {
  mock.method(integrationsRepository, 'findCredentialRow', async () => null);

  let capturedEncryptedJson = '';
  mock.method(
    integrationsRepository,
    'upsertCredential',
    async (companyId: string, provider: string, encryptedJson: string) => {
      capturedEncryptedJson = encryptedJson;
      return {
        id: 'conn-1',
        company_id: companyId,
        provider,
        status: 'active',
        updated_at: new Date(),
      };
    },
  );

  await integrationsService.saveIntegration('company-1', { provider: 'samsara', api_key: 'new-api-key' });

  const decrypted = JSON.parse(decryptSecret(capturedEncryptedJson)) as {
    api_key: string;
    webhook_secret: string;
  };
  assert.equal(decrypted.api_key, 'new-api-key');
  assert.match(decrypted.webhook_secret, /^[0-9a-f]{64}$/);
});

test('saveIntegration preserves the existing webhook_secret across a re-save (api_key rotation)', async () => {
  const existingEnvelope = encryptSecret(
    JSON.stringify({ api_key: 'old-api-key', webhook_secret: 'preexisting-secret' }),
  );
  const existingRow: ApiCredentialRow = {
    id: 'conn-1',
    company_id: 'company-1',
    provider: 'samsara',
    status: 'active',
    updated_at: new Date(),
    credentials_json: existingEnvelope,
  };
  mock.method(integrationsRepository, 'findCredentialRow', async () => existingRow);

  let capturedEncryptedJson = '';
  mock.method(
    integrationsRepository,
    'upsertCredential',
    async (companyId: string, provider: string, encryptedJson: string) => {
      capturedEncryptedJson = encryptedJson;
      return {
        id: 'conn-1',
        company_id: companyId,
        provider,
        status: 'active',
        updated_at: new Date(),
      };
    },
  );

  await integrationsService.saveIntegration('company-1', { provider: 'samsara', api_key: 'rotated-api-key' });

  const decrypted = JSON.parse(decryptSecret(capturedEncryptedJson)) as {
    api_key: string;
    webhook_secret: string;
  };
  assert.equal(decrypted.api_key, 'rotated-api-key');
  assert.equal(decrypted.webhook_secret, 'preexisting-secret');
});

test('saveIntegration falls back to a fresh webhook_secret when the existing envelope cannot be decrypted', async () => {
  const corruptRow: ApiCredentialRow = {
    id: 'conn-1',
    company_id: 'company-1',
    provider: 'geotab',
    status: 'active',
    updated_at: new Date(),
    credentials_json: 'not-valid-json-or-ciphertext',
  };
  mock.method(integrationsRepository, 'findCredentialRow', async () => corruptRow);

  let capturedEncryptedJson = '';
  mock.method(
    integrationsRepository,
    'upsertCredential',
    async (companyId: string, provider: string, encryptedJson: string) => {
      capturedEncryptedJson = encryptedJson;
      return {
        id: 'conn-1',
        company_id: companyId,
        provider,
        status: 'active',
        updated_at: new Date(),
      };
    },
  );

  await integrationsService.saveIntegration('company-1', { provider: 'geotab', api_key: 'k' });

  const decrypted = JSON.parse(decryptSecret(capturedEncryptedJson)) as {
    api_key: string;
    webhook_secret: string;
  };
  assert.equal(decrypted.api_key, 'k');
  assert.match(decrypted.webhook_secret, /^[0-9a-f]{64}$/);
});

test('saveIntegration rejects an unsupported provider before ever calling findCredentialRow', async () => {
  let findCredentialRowCalled = false;
  mock.method(integrationsRepository, 'findCredentialRow', async () => {
    findCredentialRowCalled = true;
    return null;
  });

  await assert.rejects(
    () => integrationsService.saveIntegration('company-1', { provider: 'webfleet', api_key: 'k' }),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 400);
      return true;
    },
  );

  assert.equal(findCredentialRowCalled, false);
});
