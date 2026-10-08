import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { PoolClient } from 'pg';
import { AppError } from '../../core/errors/AppError';
import { getJwtSecret } from '../../core/config/secrets';
import { decryptSecret } from '../../core/crypto/secretBox';
import { SamsaraWebhookSchema, SamsaraWebhookDto } from './dto/samsara-webhook.dto';
import { GeotabWebhookSchema, GeotabWebhookDto } from './dto/geotab-webhook.dto';
import { db } from '../../core/db';
import { withTransaction } from '../../core/db/transaction';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events';

export type IngressProvider = 'samsara' | 'geotab' | 'teltonika' | 'ruptela' | 'generic' | 'telematics';

export interface VerifiedProviderConnection {
  connectionId: string;
  connectorId: IngressProvider;
  tenantId: string;
}

interface ProviderConnectionRow {
  id: string;
  tenant_id: string;
  connector_id: string;
  status: string;
  enabled: boolean;
  credentials_json: string | null;
}

// ── Signature verification ────────────────────────────────────────────────

async function getActiveProviderConnection(
  connectionId: string,
  provider: IngressProvider,
): Promise<{ identity: VerifiedProviderConnection; secret: string }> {
  const { rows } = await db.query<ProviderConnectionRow>(
    `SELECT id, tenant_id, connector_id, status, enabled, credentials_json
     FROM connections WHERE id = $1`,
    [connectionId],
  );
  const connection = rows[0];
  if (!connection) throw new AppError(404, 'No connection found for this webhook URL');
  if (
    connection.connector_id !== provider ||
    connection.status !== 'connected' ||
    connection.enabled !== true ||
    !connection.credentials_json
  ) {
    throw new AppError(403, 'Provider connection is not active for this route');
  }

  let credentials: unknown;
  try {
    credentials = JSON.parse(decryptSecret(connection.credentials_json));
  } catch {
    throw new AppError(403, 'Provider connection credentials are unavailable');
  }
  const candidate = credentials as { webhook_secret?: unknown } | null;
  if (typeof candidate?.webhook_secret !== 'string' || candidate.webhook_secret.length === 0) {
    throw new AppError(403, 'Provider connection credentials are unavailable');
  }

  return {
    identity: {
      connectionId: connection.id,
      connectorId: provider,
      tenantId: connection.tenant_id,
    },
    secret: candidate.webhook_secret,
  };
}

function constantTimeEquals(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return (
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

function requireRawBody(rawBody: Buffer | undefined): Buffer {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    throw new AppError(401, 'Invalid webhook authentication');
  }
  return rawBody;
}

export async function verifyProviderConnectionSignature(input: {
  connectionId: string;
  provider: IngressProvider;
  rawBody: Buffer | undefined;
  signatureHeader: string | undefined;
}): Promise<VerifiedProviderConnection> {
  const rawBody = requireRawBody(input.rawBody);
  const { identity, secret } = await getActiveProviderConnection(input.connectionId, input.provider);
  const signature = input.signatureHeader?.trim();
  if (!signature) throw new AppError(401, 'Invalid webhook authentication');

  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  if (!constantTimeEquals(signature, expected)) {
    throw new AppError(401, 'Invalid webhook authentication');
  }
  return identity;
}

export async function verifyProviderConnectionToken(input: {
  connectionId: string;
  provider: IngressProvider;
  tokenHeader: string | undefined;
}): Promise<VerifiedProviderConnection> {
  const { identity, secret } = await getActiveProviderConnection(input.connectionId, input.provider);
  const header = input.tokenHeader?.trim();
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : header;
  if (!token || !constantTimeEquals(token, secret)) {
    throw new AppError(401, 'Invalid webhook authentication');
  }
  return identity;
}

export async function claimProviderEventReceipt(
  client: PoolClient,
  identity: VerifiedProviderConnection,
  providerEventId: string,
): Promise<void> {
  const { rows } = await client.query<{ provider_event_id: string }>(
    `INSERT INTO webhook_event_receipts (tenant_id, connection_id, provider, provider_event_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, connection_id, provider, provider_event_id) DO NOTHING
     RETURNING provider_event_id`,
    [identity.tenantId, identity.connectionId, identity.connectorId, providerEventId],
  );
  if (!rows[0]) throw new AppError(401, 'Provider event replay rejected', 'webhook_replay');
}

export async function insertProviderEventIntent(
  client: PoolClient,
  identity: VerifiedProviderConnection,
  providerEventId: string,
  objectType: string,
  objectId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await insertDurableEvent(
    client,
    createDurableEventEnvelope({
      eventName: 'telematics.provider_event.accepted',
      tenantId: identity.tenantId,
      objectType,
      objectId,
      causationId: providerEventId,
      correlationId: identity.connectionId,
      payloadVersion: 1,
      payload: { provider: identity.connectorId, providerEventId, ...payload },
    }),
  );
}

/**
 * Verifies Samsara's HMAC-SHA256 webhook signature against the secret
 * belonging to the connection identified by `connectionId`.
 * Samsara sends the signature in the `X-Samsara-Signature` header as:
 *   sha256=<hex_digest>
 * Docs: https://developers.samsara.com/docs/webhook-authentication
 */
export async function verifySamsaraConnectionSignature(
  connectionId: string,
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
): Promise<string> {
  const identity = await verifyProviderConnectionSignature({
    connectionId,
    provider: 'samsara',
    rawBody,
    signatureHeader,
  });
  return identity.tenantId;
}

/**
 * Verifies Geotab's webhook by checking the token against the secret
 * belonging to the connection identified by `connectionId`. Geotab sends
 * the token as a query parameter or in the `Authorization` header
 * depending on the integration setup.
 */
export async function verifyGeotabConnectionToken(
  connectionId: string,
  tokenHeader: string | undefined,
): Promise<string> {
  const identity = await verifyProviderConnectionToken({
    connectionId,
    provider: 'geotab',
    tokenHeader,
  });
  return identity.tenantId;
}

export type TrustedPublicEdge = 'gate-anpr' | 'gate-ocr' | 'samsara' | 'geotab';

export interface TrustedPublicRequest {
  edge: TrustedPublicEdge;
  connectionId?: string;
  rawBody?: Buffer;
  signatureHeader?: string;
  authorizationHeader?: string;
  gateToken?: string;
}

export interface TrustedGateIdentity {
  companyId: string;
  gate?: string | null;
}

function decodeTrustedGateToken(token: string | undefined): TrustedGateIdentity {
  if (!token) {
    throw new AppError(401, 'Missing X-Gate-Token header');
  }

  let payload: unknown;
  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch {
    throw new AppError(401, 'Invalid gate token');
  }

  const candidate = payload as { company_id?: string; gate?: string };
  if (!candidate.company_id) {
    throw new AppError(401, 'Gate token missing company identity');
  }

  return {
    companyId: candidate.company_id,
    gate: candidate.gate ?? null,
  };
}

export function verifyTrustedPublicRequest(
  input: TrustedPublicRequest & { edge: 'samsara' | 'geotab' },
): Promise<VerifiedProviderConnection>;
export function verifyTrustedPublicRequest(
  input: TrustedPublicRequest & { edge: 'gate-anpr' | 'gate-ocr' },
): Promise<TrustedGateIdentity>;
export async function verifyTrustedPublicRequest(
  input: TrustedPublicRequest,
): Promise<VerifiedProviderConnection | TrustedGateIdentity> {
  switch (input.edge) {
    case 'samsara': {
      if (!input.connectionId) throw new AppError(400, 'Missing connection id');
      return verifyProviderConnectionSignature({
        connectionId: input.connectionId,
        provider: 'samsara',
        rawBody: input.rawBody,
        signatureHeader: input.signatureHeader,
      });
    }
    case 'geotab': {
      if (!input.connectionId) throw new AppError(400, 'Missing connection id');
      return verifyProviderConnectionToken({
        connectionId: input.connectionId,
        provider: 'geotab',
        tokenHeader: input.authorizationHeader,
      });
    }
    case 'gate-anpr':
    case 'gate-ocr':
      return decodeTrustedGateToken(input.gateToken);
    default:
      throw new AppError(400, `Unsupported trusted edge: ${input.edge}`);
  }
}

export async function recordUnmappedProviderEvents(
  identity: VerifiedProviderConnection,
  eventIds: string[],
  payload: Record<string, unknown>,
): Promise<void> {
  await withTransaction(async (client) => {
    for (const eventId of eventIds) {
      await claimProviderEventReceipt(client, identity, eventId);
      const objectId = crypto.randomUUID();
      await insertProviderEventIntent(client, identity, eventId, 'provider_webhook', objectId, payload);
    }
  });
}

export function getProviderEventIds(provider: 'samsara' | 'geotab', payload: unknown): string[] {
  if (provider === 'samsara') {
    const parsed = SamsaraWebhookSchema.safeParse(payload);
    if (!parsed.success || !parsed.data.eventId.trim()) {
      throw new AppError(401, 'Provider event identity is required');
    }
    return [parsed.data.eventId];
  }

  const parsed = GeotabWebhookSchema.safeParse(payload);
  if (!parsed.success || parsed.data.results.length === 0) {
    throw new AppError(401, 'Provider event identity is required');
  }
  return parsed.data.results.map((record) => record.id);
}

// ── Payload processing ────────────────────────────────────────────────────

class WebhookService {
  async processSamsaraWebhook(rawPayload: unknown): Promise<void> {
    const parsed = SamsaraWebhookSchema.safeParse(rawPayload);
    if (!parsed.success) {
      console.warn('[WebhookService] Unrecognised Samsara payload shape:', parsed.error.issues);
      // Accept unknown events gracefully — Samsara may send event types we don't handle yet
      return;
    }

    const event: SamsaraWebhookDto = parsed.data;
    console.log(`[WebhookService] Samsara event received: ${event.eventType}`);

    const vehicleId = event.data?.object?.id;
    const gps       = event.data?.object?.gps;

    if (!vehicleId || !gps) {
      console.log('[WebhookService] Samsara event has no vehicle/GPS data — skipping');
      return;
    }

    // TODO: Cross-domain interaction — update Fleet vehicle location
    // Call fleetRepository.updateVehicleLocation(samsaraVehicleId, gps.latitude, gps.longitude)
    // Requires: mapping Samsara vehicle ID → our internal vehicle ID via api_credentials or a
    // separate samsara_vehicle_map table.
    console.log(`[WebhookService] Samsara GPS update for vehicle ${vehicleId}: lat=${gps.latitude}, lng=${gps.longitude}`);
  }

  async processGeotabWebhook(rawPayload: unknown): Promise<void> {
    const parsed = GeotabWebhookSchema.safeParse(rawPayload);
    if (!parsed.success) {
      console.warn('[WebhookService] Unrecognised Geotab payload shape:', parsed.error.issues);
      return;
    }

    const results = parsed.data.results ?? [];
    console.log(`[WebhookService] Geotab webhook received with ${results.length} record(s)`);

    for (const record of results) {
      if (record.latitude == null || record.longitude == null) continue;

      // TODO: Cross-domain interaction — map Geotab device ID to internal vehicle ID
      // SELECT vehicle_id FROM geotab_device_map WHERE geotab_device_id = $1
      // Then: fleetRepository.updateVehicleLocation(vehicleId, record.latitude, record.longitude)
      console.log(
        `[WebhookService] Geotab GPS update for device ${record.device.id}: ` +
        `lat=${record.latitude}, lng=${record.longitude}`,
      );
    }
  }
}

export const webhookService = new WebhookService();
