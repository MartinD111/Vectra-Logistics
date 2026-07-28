import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  createConnection,
  disconnectConnection,
  getConnectionDetail,
  listCatalog,
  listConnectionLogs,
  testConnection,
  toggleConnection,
} from './connectors.controller';

const router = Router();
router.use(authenticateToken);

router.get('/', listCatalog);
router.get('/connections/:id', getConnectionDetail);
router.get('/connections/:id/logs', listConnectionLogs);
router.post('/connections', requireCapability('integration.admin'), createConnection);
router.post('/connections/:id/disconnect', requireCapability('integration.admin'), disconnectConnection);
router.post('/connections/:id/toggle', requireCapability('integration.admin'), toggleConnection);
router.post('/connections/:id/test', requireCapability('integration.admin'), testConnection);

export default router;
