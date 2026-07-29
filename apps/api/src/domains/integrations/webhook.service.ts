import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '../../core/errors/AppError';
import { getJwtSecret } from '../../core/config/secrets';
import { connectorsRepository } from '../connectors/connectors.repository';
import { decryptSecret } from '../../core/crypto/secretBox';
import { SamsaraWebhookSchema, SamsaraWebhookDto } from './dto/samsara-webhook.dto';
import { GeotabWebhookSchema, GeotabWebhookDto } from './dto/geotab-webhook.dto';

// ── Signature verification ────────────────────────────────────────────────

// Resolves the per-connection webhook secret (CMIG-02): Samsara/Geotab
// webhook auth is no longer a single shared process.env secret used by
// every tenant — the connection_id embedded in the webhook URL path
// identifies exactly which tenant's connection (and thus which secret)
// must be used to verify the inbound request.
async function getConnectionWebhookSecret(
  connectionId: string,
): Promise<{ tenantId: string; secret: string } | null> {
  const connection = await connectorsRepository.getConnectionById(connectionId);
  if (!connection || !connection.credentials_json) return null;

  const creds = JSON.parse(decryptSecret(connection.credentials_json)) as { webhook_secret?: string };
  if (!creds.webhook_secret) return null;

  return { tenantId: connection.tenant_id, secret: creds.webhook_secret };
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
  if (!rawBody) throw new AppError(400, 'Raw request body is missing — captureRawBody middleware must precede this route');

  const resolved = await getConnectionWebhookSecret(connectionId);
  if (!resolved) throw new AppError(404, 'No connection found for this webhook URL');

  if (!signatureHeader) throw new AppError(401, 'Missing X-Samsara-Signature header');

  const expected = 'sha256=' + crypto
    .createHmac('sha256', resolved.secret)
    .update(rawBody)
    .digest('hex');

  // Constant-time comparison to prevent timing attacks
  const sigBuffer      = Buffer.from(signatureHeader);
  const expectedBuffer = Buffer.from(expected);
  if (
    sigBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(sigBuffer, expectedBuffer)
  ) {
    throw new AppError(401, 'Invalid Samsara webhook signature');
  }

  return resolved.tenantId;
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
  const resolved = await getConnectionWebhookSecret(connectionId);
  if (!resolved) throw new AppError(404, 'No connection found for this webhook URL');

  if (!tokenHeader) throw new AppError(401, 'Missing Authorization header');

  const provided = tokenHeader.startsWith('Bearer ') ? tokenHeader.slice(7) : tokenHeader;
  const providedBuf = Buffer.from(provided);
  const secretBuf   = Buffer.from(resolved.secret);

  if (
    providedBuf.length !== secretBuf.length ||
    !crypto.timingSafeEqual(providedBuf, secretBuf)
  ) {
    throw new AppError(401, 'Invalid Geotab webhook token');
  }

  return resolved.tenantId;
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

export async function verifyTrustedPublicRequest(input: TrustedPublicRequest): Promise<TrustedGateIdentity | null> {
  switch (input.edge) {
    case 'samsara': {
      if (!input.connectionId) throw new AppError(400, 'Missing connection id');
      const tenantId = await verifySamsaraConnectionSignature(input.connectionId, input.rawBody, input.signatureHeader);
      return { companyId: tenantId, gate: null };
    }
    case 'geotab': {
      if (!input.connectionId) throw new AppError(400, 'Missing connection id');
      const tenantId = await verifyGeotabConnectionToken(input.connectionId, input.authorizationHeader);
      return { companyId: tenantId, gate: null };
    }
    case 'gate-anpr':
    case 'gate-ocr':
      return decodeTrustedGateToken(input.gateToken);
    default:
      throw new AppError(400, `Unsupported trusted edge: ${input.edge}`);
  }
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
