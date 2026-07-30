import { Router } from 'express';
import { authenticateToken, requireRole } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  getIntegrations,
  saveIntegration,
  getInternalApiKeys,
  generateInternalApiKey,
} from './integrations.controller';
import { handleSamsaraWebhook, handleGeotabWebhook } from './webhook.controller';

const router = Router();

// ── Standard integration routes (JWT protected, admin only) ───────────────
router.get('/settings', authenticateToken, requireRole(['admin']), requireCapability('integration.admin'), getIntegrations);
router.post('/settings', authenticateToken, requireRole(['admin']), requireCapability('integration.admin'), saveIntegration);
router.get('/settings/keys', authenticateToken, requireRole(['admin']), requireCapability('integration.admin'), getInternalApiKeys);
router.post('/settings/keys', authenticateToken, requireRole(['admin']), requireCapability('integration.admin'), generateInternalApiKey);

// ── Webhook routes (NO JWT — provider-specific auth in controller) ─────────
//
// Samsara requires signature verification against the raw request body.
// The raw body is captured globally in server.ts via express.json()'s
// `verify` hook (req.rawBody), before this router ever runs — no route-local
// raw-body middleware needed here.

router.post('/webhooks/samsara/:connectionId', handleSamsaraWebhook);
router.post('/webhooks/geotab/:connectionId',  handleGeotabWebhook);

export default router;
