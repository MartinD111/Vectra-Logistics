import { Request, Response } from 'express';
import { telematicsIngressService } from './telematics-ingress.service';
import { db } from '../../core/db';
import { AuthRequest } from '../../core/auth/middleware';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves companyId from secret token, webhook signature, or company UUID.
 */
async function resolveCompanyFromSecret(secret: string | undefined): Promise<string | null> {
  if (!secret) return null;
  const trimmed = secret.trim();

  // 1. Direct UUID match in companies table
  if (UUID_REGEX.test(trimmed)) {
    try {
      const { rows } = await db.query<{ id: string }>(
        `SELECT id FROM companies WHERE id = $1 LIMIT 1`,
        [trimmed]
      );
      if (rows[0]) return rows[0].id;
    } catch (err) {
      console.warn('[TelematicsIngressController] Error checking company by UUID:', err);
    }
  }

  // 2. Check connections table for stored webhook_secret
  try {
    const { rows } = await db.query<{ tenant_id: string }>(
      `SELECT tenant_id FROM connections
       WHERE connector_id IN ('teltonika', 'ruptela', 'telematics', 'samsara', 'geotab')
         AND credentials_json ILIKE $1
       LIMIT 1`,
      [`%${trimmed}%`]
    );
    if (rows[0]?.tenant_id) return rows[0].tenant_id;
  } catch (err) {
    console.warn('[TelematicsIngressController] Error checking connections secret:', err);
  }

  // 3. Fallback for test/development or environment master token
  const envSecret = process.env.TELEMATICS_WEBHOOK_SECRET;
  if (envSecret && trimmed === envSecret) {
    try {
      const { rows } = await db.query<{ id: string }>(
        `SELECT id FROM companies ORDER BY created_at ASC LIMIT 1`
      );
      return rows[0]?.id ?? null;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Ingress webhook receiver: handles Teltonika, Ruptela, or generic JSON payloads.
 * Validates tenant secret via `x-telematics-secret` header or `?token=` query param.
 */
export async function receiveWebhook(req: Request, res: Response): Promise<void> {
  const secret =
    (req.headers['x-telematics-secret'] as string) ||
    (req.query.token as string) ||
    (req.headers['x-company-id'] as string) ||
    req.body?.companyId ||
    req.body?.company_id;

  const companyId = await resolveCompanyFromSecret(secret);

  if (!companyId) {
    res.status(401).json({
      error: 'Unauthorized: missing or invalid x-telematics-secret authentication token',
    });
    return;
  }

  const provider = req.params.provider || 'generic';
  const fallbackImei =
    (req.query.imei as string) ||
    (req.headers['x-device-imei'] as string) ||
    req.body?.imei ||
    req.body?.device_imei;

  const payload = req.body;

  try {
    const result = await telematicsIngressService.handleIngress(
      companyId,
      provider,
      payload,
      fallbackImei
    );

    res.status(200).json({
      success: result.success,
      provider,
      companyId,
      recordsProcessed: result.recordsProcessed,
      mappedVehicles: result.mappedVehicles,
      unmappedDevices: result.unmappedDevices,
    });
  } catch (err) {
    console.error('[TelematicsIngressController] Ingress processing error:', err);
    res.status(500).json({
      error: 'Internal server error while processing telematics payload',
      details: (err as Error).message,
    });
  }
}

/**
 * Ingress Health check: returns throughput, packet integrity, and device connectivity roster.
 */
export async function healthCheck(req: AuthRequest, res: Response): Promise<void> {
  const companyId = req.user?.company_id;
  if (!companyId) {
    res.status(400).json({ error: 'Company ID required' });
    return;
  }

  try {
    const diagnostics = await telematicsIngressService.getIngressHealth(companyId);
    res.status(200).json(diagnostics);
  } catch (err) {
    console.error('[TelematicsIngressController] Health check error:', err);
    res.status(500).json({
      error: 'Failed to compute ingress health diagnostics',
      details: (err as Error).message,
    });
  }
}

/**
 * Triggers autonomous auto-approval sweeper for stale suggested arrival/departure states.
 */
export async function triggerAutoApprove(req: AuthRequest, res: Response): Promise<void> {
  const companyId = req.user?.company_id;
  const timeoutMs = req.body?.timeoutMs ? Number(req.body.timeoutMs) : undefined;

  try {
    const result = await telematicsIngressService.checkAndAutoApproveStaleStops(companyId ?? undefined, timeoutMs);
    res.status(200).json({
      success: true,
      approvedArrivals: result.approvedArrivals,
      approvedDepartures: result.approvedDepartures,
    });
  } catch (err) {
    console.error('[TelematicsIngressController] triggerAutoApprove error:', err);
    res.status(500).json({
      error: 'Failed to run auto-approve sweeper',
      details: (err as Error).message,
    });
  }
}
