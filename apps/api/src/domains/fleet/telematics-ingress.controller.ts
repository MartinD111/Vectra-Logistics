import { Request, Response } from 'express';
import { telematicsIngressService } from './telematics-ingress.service';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { verifyProviderConnectionSignature } from '../integrations/webhook.service';


/**
 * Verifies a provider connection signature over the captured raw body, then
 * derives tenant identity from that active connection before accepting ingress.
 */
export async function receiveWebhook(req: Request, res: Response): Promise<void> {
  const provider = req.params.provider?.toLowerCase();
  if (provider !== 'teltonika' && provider !== 'ruptela' && provider !== 'generic' && provider !== 'telematics') {
    throw new AppError(400, 'Unsupported telematics provider');
  }

  const connectionId = req.params.connectionId;
  if (!connectionId) throw new AppError(401, 'Invalid webhook authentication');
  const signature = req.get(`x-${provider}-signature`) ?? req.get('x-telematics-signature');
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const identity = await verifyProviderConnectionSignature({
    connectionId,
    provider,
    rawBody,
    signatureHeader: signature,
  });

  const result = await telematicsIngressService.handleVerifiedIngress(
    identity,
    provider,
    req.body,
    rawBody as Buffer,
  );

  res.status(200).json({
    success: result.success,
    provider,
    recordsProcessed: result.recordsProcessed,
    mappedVehicles: result.mappedVehicles,
  });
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
