import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  createConnection,
  disconnectConnection,
  getConnectionDetail,
  listCatalog,
  listConnectionLogs,
  oauthCallback,
  testConnection,
  toggleConnection,
} from './connectors.controller';

import webhookRouter from './webhooks';

const router = Router();

// Webhook endpoints from telematics providers (Samsara, Geotab) are unauthenticated via JWT and validated via signatures/tokens
router.use('/webhooks', webhookRouter);

// OAuth callback is unauthenticated (Google redirects the browser here); it is validated by the signed state param. Registered before any authenticated route.
router.get('/callback', oauthCallback);

router.get('/', authenticateToken, listCatalog);
router.get('/connections/:id', authenticateToken, getConnectionDetail);
router.get('/connections/:id/logs', authenticateToken, listConnectionLogs);
router.post('/connections', authenticateToken, requireCapability('integration.admin'), createConnection);
router.post('/connections/:id/disconnect', authenticateToken, requireCapability('integration.admin'), disconnectConnection);
router.post('/connections/:id/toggle', authenticateToken, requireCapability('integration.admin'), toggleConnection);
router.post('/connections/:id/test', authenticateToken, requireCapability('integration.admin'), testConnection);

export default router;
